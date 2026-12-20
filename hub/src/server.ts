import express, { type Express, type Request, type Response } from "express";
import { getAdapter, listAdapters, listSetupGuides, type IncomingWebhook } from "./adapters/index.js";
import {
  createEmaClient,
  ingestOrder,
  verifyBearerOrQueryToken,
  type OrderStore,
  type PlatformId,
  type TenantConfig,
  type TenantStore,
} from "./core/index.js";
import { renderSetupPageHtml } from "./setup-page.js";

export interface HubServerOptions {
  tenantStore: TenantStore;
  orderStore: OrderStore;
  adminToken?: string;
  emaBaseUrl?: string;
  fetchImpl?: typeof fetch;
}

interface RawBodyRequest extends Request {
  rawBody?: string;
}

export function createHubApp(options: HubServerOptions): Express {
  const app = express();
  const fetchImpl = options.fetchImpl ?? fetch;
  const adminToken = options.adminToken ?? "";

  app.use(
    express.json({
      limit: "2mb",
      verify: (req, _res, buf) => {
        (req as RawBodyRequest).rawBody = buf.toString("utf8");
      },
    }),
  );

  function requireAdmin(req: Request, res: Response): boolean {
    const ok = verifyBearerOrQueryToken(
      req.header("authorization"),
      typeof req.query.token === "string" ? req.query.token : undefined,
      adminToken,
    );
    if (!ok) {
      res.status(401).json({
        ok: false,
        error: "Unauthorized",
        message: "Du mangler en gyldig opsætningskode. Tjek din kode fra EMA Kurer og prøv igen.",
      });
      return false;
    }
    return true;
  }

  // Merchant-friendly Danish setup UI
  app.get("/", (_req, res) => {
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.send(renderSetupPageHtml());
  });

  app.get("/setup", (_req, res) => {
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.send(renderSetupPageHtml());
  });

  // Health & supported platforms
  app.get("/health", (_req, res) => {
    res.json({
      ok: true,
      service: "ema-universal-connector-hub",
      version: "1.1.0",
      platforms: listAdapters(),
      tenants: options.tenantStore.list().length,
    });
  });

  // Danish setup guides & field specifications for all platforms
  app.get("/platforms", (_req, res) => {
    res.json({
      ok: true,
      platforms: listSetupGuides(),
    });
  });

  // Pre-save "Test forbindelse" endpoint for setup UI
  app.post("/test-connection", async (req, res) => {
    if (!requireAdmin(req, res)) return;
    const body = (req.body ?? {}) as { platform?: string; credentials?: Record<string, string> };
    const adapter = body.platform ? getAdapter(body.platform) : undefined;
    if (!adapter) {
      res.status(400).json({
        ok: false,
        error: `Unsupported platform: ${body.platform ?? ""}`,
        message: "Vælg venligst et gyldigt webshopsystem fra listen.",
      });
      return;
    }
    const tempTenant: TenantConfig = {
      id: "connection-test",
      name: "Forbindelsestest",
      platform: adapter.id,
      emaApiKey: "",
      credentials: body.credentials ?? {},
      createdAt: "",
      updatedAt: "",
    };
    if (!adapter.testConnection) {
      const hasCreds = Object.values(tempTenant.credentials).some((v) => String(v ?? "").trim().length > 0);
      res.status(hasCreds ? 200 : 400).json({
        ok: hasCreds,
        message: hasCreds
          ? `Oplysningerne til ${adapter.displayName} ser klar ud!`
          : `Indtast venligst dine oplysninger til ${adapter.displayName} først.`,
      });
      return;
    }
    try {
      const result = await adapter.testConnection(tempTenant, fetchImpl);
      res.status(result.ok ? 200 : 400).json(result);
    } catch {
      res.status(502).json({
        ok: false,
        message: `Vi kunne ikke få kontakt til din ${adapter.displayName}-webshop. Tjek adressen og prøv igen.`,
      });
    }
  });

  // Multi-tenant management (admin-authenticated)
  app.get("/tenants", (req, res) => {
    if (!requireAdmin(req, res)) return;
    const redacted = options.tenantStore.list().map((t) => ({
      id: t.id,
      name: t.name,
      platform: t.platform,
      shippingMethodId: t.shippingMethodId,
      shippingMethodName: t.shippingMethodName,
      cutoff: t.cutoff,
      createdAt: t.createdAt,
      updatedAt: t.updatedAt,
    }));
    res.json({ ok: true, tenants: redacted });
  });

  app.post("/tenants", (req, res) => {
    if (!requireAdmin(req, res)) return;
    const body = req.body as Partial<TenantConfig> | undefined;
    if (!body?.id || !body?.name || !body?.platform || !body?.emaApiKey) {
      res.status(400).json({
        ok: false,
        error: "Missing required fields: id, name, platform, emaApiKey",
        message: "Udfyld venligst butiksnavn, webshopsystem og din EMA Kurer-nøgle.",
      });
      return;
    }
    if (!getAdapter(body.platform)) {
      res.status(400).json({
        ok: false,
        error: `Unsupported platform: ${body.platform}`,
        message: "Det valgte webshopsystem er ikke genkendt. Vælg venligst fra listen.",
      });
      return;
    }
    const saved = options.tenantStore.upsert({
      id: body.id,
      name: body.name,
      platform: body.platform as PlatformId,
      emaApiKey: body.emaApiKey,
      emaBaseUrl: body.emaBaseUrl || options.emaBaseUrl,
      shippingMethodId: body.shippingMethodId,
      shippingMethodName: body.shippingMethodName,
      cutoff: body.cutoff,
      shippingPriceDkk: body.shippingPriceDkk,
      freeShippingThresholdDkk: body.freeShippingThresholdDkk,
      goodsBlockKeywords: body.goodsBlockKeywords,
      webhookSecret: body.webhookSecret,
      credentials: body.credentials ?? {},
    });
    res.status(201).json({ ok: true, tenant: { id: saved.id, name: saved.name, platform: saved.platform } });
  });

  app.post("/tenants/:tenantId/test", async (req, res) => {
    if (!requireAdmin(req, res)) return;
    const tenant = options.tenantStore.get(String(req.params.tenantId ?? ""));
    if (!tenant) {
      res.status(404).json({
        ok: false,
        error: "Tenant not found",
        message: "Vi kunne ikke finde den valgte webshop.",
      });
      return;
    }
    const adapter = getAdapter(tenant.platform);
    if (!adapter) {
      res.status(400).json({ ok: false, message: "Webshopsystemet blev ikke fundet." });
      return;
    }
    if (!adapter.testConnection) {
      res.json({ ok: true, message: `Forbindelsen til ${adapter.displayName} er gemt og klar.` });
      return;
    }
    try {
      const result = await adapter.testConnection(tenant, fetchImpl);
      res.status(result.ok ? 200 : 400).json(result);
    } catch {
      res.status(502).json({
        ok: false,
        message: `Vi kunne ikke få kontakt til din ${adapter.displayName}-webshop. Tjek adressen og prøv igen.`,
      });
    }
  });

  app.delete("/tenants/:tenantId", (req, res) => {
    if (!requireAdmin(req, res)) return;
    const deleted = options.tenantStore.delete(String(req.params.tenantId ?? ""));
    res.status(deleted ? 200 : 404).json({ ok: deleted });
  });

  // Shared webhook handler (supports POST and GET — Quickbutik uses GET webhooks)
  async function handleWebhook(req: Request, res: Response) {
    const platform = String(req.params.platform ?? "");
    const tenantId = String(req.params.tenantId ?? "");
    const adapter = getAdapter(platform);
    if (!adapter) {
      res.status(404).json({
        ok: false,
        error: `Unknown platform: ${platform}`,
        message: "Ukendt webshopsystem.",
      });
      return;
    }
    const tenant = options.tenantStore.get(tenantId);
    if (!tenant || tenant.platform !== adapter.id) {
      res.status(404).json({
        ok: false,
        error: "Tenant not found",
        message: "Webshoppen blev ikke fundet.",
      });
      return;
    }

    const incoming: IncomingWebhook = {
      rawBody: (req as RawBodyRequest).rawBody ?? JSON.stringify(req.body ?? {}),
      body: req.body,
      headers: Object.fromEntries(
        Object.entries(req.headers).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]),
      ),
      query: Object.fromEntries(
        Object.entries(req.query).map(([k, v]) => [k, typeof v === "string" ? v : undefined]),
      ),
    };

    if (!adapter.verifyWebhook(incoming, tenant)) {
      res.status(401).json({
        ok: false,
        error: "Invalid webhook signature",
        message: "Sikkerhedstjekket fejlede. Tjek at din hemmelige nøgle stemmer overens.",
      });
      return;
    }

    const orders = await adapter.parseWebhookOrders(incoming, tenant, fetchImpl);
    const results = [];
    for (const order of orders) {
      const outcome = await ingestOrder(tenant, order, {
        orderStore: options.orderStore,
        fetchImpl,
        writeBackTracking: adapter.writeBackTracking
          ? (o, s) => adapter.writeBackTracking!(tenant, o, s, fetchImpl)
          : undefined,
      });
      results.push({ orderId: order.orderId, ...outcome });
    }
    res.json({ ok: true, processed: results.length, results });
  }

  app.post("/webhooks/:platform/:tenantId", handleWebhook);
  app.get("/webhooks/:platform/:tenantId", handleWebhook);

  // Ecwid live checkout shipping rate endpoint (Online Shipping Calculator API)
  app.post("/rates/ecwid/:tenantId", (req, res) => {
    const tenant = options.tenantStore.get(String(req.params.tenantId ?? ""));
    if (!tenant || tenant.platform !== "ecwid") {
      res.status(404).json({ ok: false, error: "Ecwid tenant not found" });
      return;
    }
    const adapter = getAdapter("ecwid")!;
    const cart = (req.body as Record<string, unknown>)?.cart as Record<string, unknown> | undefined;
    const person = (cart?.shippingPerson ?? req.body?.shippingPerson ?? {}) as Record<string, unknown>;
    const items = Array.isArray(cart?.items) ? (cart.items as Array<Record<string, unknown>>) : [];
    const weightKg = items.reduce((sum, i) => sum + Number(i.weight ?? 0) * Number(i.quantity ?? 1), 0) || Number(req.body?.weightKg ?? 0);
    const subtotalDkk = Number(cart?.subtotal ?? req.body?.subtotalDkk ?? 0);
    const titles = items.map((i) => String(i.name ?? "")).filter(Boolean);

    const optionsList = adapter.calculateLiveRates!(
      {
        country: String(person.countryCode ?? req.body?.country ?? "DK"),
        postalCode: String(person.postalCode ?? req.body?.postalCode ?? ""),
        weightKg,
        subtotalDkk,
        titles,
      },
      tenant,
    );

    res.json({
      options: optionsList.map((o) => ({
        id: o.code,
        title: o.title,
        rate: o.priceDkk,
        description: o.description,
        fulfilmentType: "DELIVERY",
      })),
    });
  });

  // Manual/scheduled polling sync endpoint for all polling-capable adapters
  app.post("/sync/:tenantId", async (req, res) => {
    if (!requireAdmin(req, res)) return;
    const tenant = options.tenantStore.get(String(req.params.tenantId ?? ""));
    if (!tenant) {
      res.status(404).json({ ok: false, error: "Tenant not found", message: "Webshoppen blev ikke fundet." });
      return;
    }
    const adapter = getAdapter(tenant.platform);
    if (!adapter?.fetchPendingOrders) {
      res.status(400).json({
        ok: false,
        error: `Platform ${tenant.platform} does not support polling sync`,
        message: "Dette webshopsystem sender ordrer automatisk og behøver ikke manuel synkronisering.",
      });
      return;
    }
    const orders = await adapter.fetchPendingOrders(tenant, fetchImpl);
    const results = [];
    for (const order of orders) {
      const outcome = await ingestOrder(tenant, order, {
        orderStore: options.orderStore,
        fetchImpl,
        writeBackTracking: adapter.writeBackTracking
          ? (o, s) => adapter.writeBackTracking!(tenant, o, s, fetchImpl)
          : undefined,
      });
      results.push({ orderId: order.orderId, ...outcome });
    }
    res.json({ ok: true, fetched: orders.length, results });
  });

  // Label proxy endpoint (PDF / ZPL)
  app.get("/labels/:tenantId/:trackingNumber.:format", async (req, res) => {
    if (!requireAdmin(req, res)) return;
    const tenant = options.tenantStore.get(String(req.params.tenantId ?? ""));
    if (!tenant) {
      res.status(404).json({ ok: false, error: "Tenant not found", message: "Webshoppen blev ikke fundet." });
      return;
    }
    const format = req.params.format === "zpl" ? "zpl" : "pdf";
    const client = createEmaClient({
      baseUrl: tenant.emaBaseUrl || options.emaBaseUrl,
      apiKey: tenant.emaApiKey,
      fetchImpl,
    });
    const label = await client.label(String(req.params.trackingNumber ?? ""), format);
    if (!label.ok) {
      res.status(label.status || 502).json({ ok: false, error: label.error });
      return;
    }
    res.setHeader("Content-Type", label.contentType);
    res.send(Buffer.from(label.body));
  });

  return app;
}

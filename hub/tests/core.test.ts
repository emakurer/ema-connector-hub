import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  createEmaClient,
  createJsonOrderStore,
  createJsonTenantStore,
  deliverySentence,
  ingestOrder,
  isEveningPostcode,
  orderHasBlockedGoods,
  signHmacSha256,
  verifyHmacSha256,
  weightIsAllowed,
  type NormalizedOrder,
  type TenantConfig,
} from "../src/core/index.js";

describe("@ema/connector-core", () => {
  it("validates road-connected Zealand postcodes accurately", () => {
    expect(isEveningPostcode("DK", "2100")).toBe(true); // København Ø
    expect(isEveningPostcode("DK", "4780")).toBe(true); // Møn (brofast)
    expect(isEveningPostcode("DK", "3700")).toBe(false); // Bornholm
    expect(isEveningPostcode("DK", "4244")).toBe(false); // Agersø (færgeø)
    expect(isEveningPostcode("DK", "8000")).toBe(false); // Aarhus
    expect(isEveningPostcode("SE", "2100")).toBe(false); // Non-DK
  });

  it("blocks chilled/frozen goods and weights above 11 kg", () => {
    expect(orderHasBlockedGoods({ titles: ["Økologisk kaffe 500g"] })).toBe(false);
    expect(orderHasBlockedGoods({ titles: ["Frossen kylling 1 kg"] })).toBe(true);
    expect(orderHasBlockedGoods({ comments: ["Skal på køl straks"] })).toBe(true);
    expect(weightIsAllowed(11)).toBe(true);
    expect(weightIsAllowed(11.1)).toBe(false);
  });

  it("computes Copenhagen weekday cutoff sentences", () => {
    // Wednesday 2026-12-16 12:00 UTC = 13:00 CET (before 16:00)
    expect(deliverySentence("16:00", new Date("2026-12-16T12:00:00Z"), "da")).toBe("Levering i aften kl. 18:15–22:30.");
    // Saturday 2026-12-19 10:00 UTC -> rolls to Monday
    expect(deliverySentence("16:00", new Date("2026-12-19T10:00:00Z"), "da")).toContain("mandag");
  });

  it("verifies HMAC-SHA256 signatures in base64 and hex", () => {
    const payload = '{"id":1}';
    const sigB64 = signHmacSha256(payload, "sec", "base64");
    const sigHex = signHmacSha256(payload, "sec", "hex");
    expect(verifyHmacSha256(payload, sigB64, "sec", "base64")).toBe(true);
    expect(verifyHmacSha256(payload, `sha256=${sigHex}`, "sec", "hex")).toBe(true);
    expect(verifyHmacSha256(payload, "wrong", "sec", "base64")).toBe(false);
  });

  it("encrypts TenantStore at rest with AES-256-GCM", () => {
    const dir = mkdtempSync(join(tmpdir(), "ema-hub-test-"));
    try {
      const file = join(dir, "tenants.json");
      const key = randomBytes(32).toString("hex");
      const store = createJsonTenantStore(file, key);
      store.upsert({
        id: "t1",
        name: "Test Shop",
        platform: "shoporama",
        emaApiKey: "ema_secret_12345",
        credentials: { accessToken: "shop_tok_999" },
      });
      const rawDisk = readFileSync(file, "utf8");
      expect(rawDisk).not.toContain("ema_secret_12345");
      expect(rawDisk).toContain("aes-256-gcm");

      const reloaded = createJsonTenantStore(file, key);
      expect(reloaded.get("t1")?.emaApiKey).toBe("ema_secret_12345");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("calls real EMA v1 endpoints via mocked fetch and enforces idempotency in ingestOrder", async () => {
    const calls: Array<{ url: string; method: string; apiKey: string | null }> = [];
    const mockFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      const headers = new Headers(init?.headers);
      calls.push({ url, method: init?.method ?? "GET", apiKey: headers.get("X-EMA-API-Key") });
      if (url.endsWith("/api/v1/health")) {
        return new Response(JSON.stringify({ ok: true, test: true }), { status: 200 });
      }
      if (url.endsWith("/api/v1/parcels") && init?.method === "POST") {
        return new Response(
          JSON.stringify({
            parcel: { id: "pcl_1", trackingNumber: "EMA-TEST-1", status: "CREATED", trackingUrl: "https://emakurer.dk/track?tn=EMA-TEST-1" },
          }),
          { status: 201 },
        );
      }
      if (url.endsWith("/label.pdf")) {
        return new Response("%PDF-1.4 mock", { status: 200, headers: { "content-type": "application/pdf" } });
      }
      return new Response("{}", { status: 200 });
    };

    const client = createEmaClient({ baseUrl: "https://api.emakurer.dk", apiKey: "ema_test_key", fetchImpl: mockFetch });
    const h = await client.health();
    expect(h.ok).toBe(true);
    expect(h.test).toBe(true);

    const lbl = await client.label("EMA-TEST-1", "pdf");
    expect(lbl.ok).toBe(true);
    expect(lbl.body.byteLength).toBeGreaterThan(0);

    const tenant: TenantConfig = {
      id: "shop1",
      name: "Shop 1",
      platform: "shoporama",
      emaApiKey: "ema_test_key",
      shippingMethodName: "EMA Kurer",
      credentials: {},
      createdAt: "",
      updatedAt: "",
    };
    const order: NormalizedOrder = {
      platform: "shoporama",
      orderId: "1001",
      orderReference: "ORD-1001",
      shippingMethodId: "9",
      shippingMethodName: "EMA Kurer – levering i aften",
      recipientName: "Mette Jensen",
      recipientPhone: "12345678",
      recipientEmail: "mette@example.dk",
      recipientCompany: "",
      deliveryAddress: "Nørrebrogade 45",
      deliveryAddress2: "2. tv",
      deliveryCity: "København N",
      deliveryPostal: "2200",
      country: "DK",
      weightKg: 2.5,
      titles: ["Keramik krus"],
      tags: [],
      comments: [],
      cancelled: false,
      incomplete: false,
    };

    const orderStore = createJsonOrderStore(null);
    const first = await ingestOrder(tenant, order, { orderStore, emaClient: client });
    expect(first.status).toBe("created");
    const second = await ingestOrder(tenant, order, { orderStore, emaClient: client });
    expect(second.status).toBe("duplicate");
    expect(calls.filter((c) => c.method === "POST").length).toBe(1);

    // Chilled item is skipped
    const chilled = await ingestOrder(tenant, { ...order, orderId: "1002", titles: ["Frossen is"] }, { orderStore, emaClient: client });
    expect(chilled).toEqual({ status: "skipped", reason: "TEMPERATURE_CONTROLLED_GOODS_BLOCKED" });
  });
});

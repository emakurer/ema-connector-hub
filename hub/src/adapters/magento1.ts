import { joinName, type NormalizedOrder } from "../core/index.js";
import {
  asRecord,
  basicAuthHeader,
  friendlyHttpErrorDa,
  nested,
  normalizeWeightKg,
  pickNumber,
  pickString,
  verifySignatureOrToken,
  type PlatformAdapter,
} from "./types.js";

function findMagento1ShippingAddress(o: Record<string, unknown>): Record<string, unknown> {
  const direct = nested(o, ["shipping_address", "shippingAddress"]);
  if (direct) return direct;
  if (Array.isArray(o.addresses)) {
    const ship = o.addresses.find((a) => pickString(asRecord(a), ["address_type"]).toLowerCase() === "shipping");
    if (asRecord(ship)) return asRecord(ship)!;
    const first = asRecord(o.addresses[0]);
    if (first) return first;
  }
  return o;
}

function mapMagento1Order(raw: unknown): NormalizedOrder | null {
  const o = asRecord(raw);
  if (!o) return null;
  const orderId = pickString(o, ["entity_id", "order_id", "id", "increment_id"]);
  if (!orderId) return null;

  const addr = findMagento1ShippingAddress(o);
  const rawStreet = pickString(addr, ["street", "address1"]);
  const streetLines = rawStreet.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  const items = Array.isArray(o.order_items)
    ? o.order_items
    : Array.isArray(o.items)
      ? o.items
      : [];
  const titles = items.map((i) => pickString(asRecord(i), ["name", "product_name"])).filter(Boolean);
  const weight = normalizeWeightKg(pickNumber(o, ["weight", "total_weight"]));
  const status = pickString(o, ["status", "state"]).toLowerCase();

  return {
    platform: "magento1",
    orderId,
    orderReference: pickString(o, ["increment_id", "order_number", "entity_id", "id"]) || orderId,
    shippingMethodId: pickString(o, ["shipping_method"]),
    shippingMethodName: pickString(o, ["shipping_description", "shipping_method"]),
    recipientName:
      pickString(addr, ["name"]) ||
      joinName(
        pickString(addr, ["firstname"]) || pickString(o, ["customer_firstname"]),
        pickString(addr, ["lastname"]) || pickString(o, ["customer_lastname"]),
      ),
    recipientPhone: pickString(addr, ["telephone", "phone"]),
    recipientEmail: pickString(o, ["customer_email", "email"]) || pickString(addr, ["email"]),
    recipientCompany: pickString(addr, ["company"]),
    deliveryAddress: streetLines[0] || "",
    deliveryAddress2: streetLines[1] || pickString(addr, ["street2", "address2"]),
    deliveryCity: pickString(addr, ["city"]),
    deliveryPostal: pickString(addr, ["postcode", "zip"]),
    country: pickString(addr, ["country_id", "country_code"]) || "DK",
    weightKg: weight,
    titles,
    tags: [],
    comments: [pickString(o, ["customer_note", "comment"])].filter(Boolean),
    cancelled: status === "canceled" || status === "cancelled" || status === "closed",
    incomplete: false,
  };
}

function resolveBase(creds: Record<string, string>): string {
  const custom = (creds.apiBaseUrl || "").replace(/\/$/, "");
  if (custom) return custom;
  const shopUrl = (creds.shopUrl || "").replace(/\/$/, "");
  return shopUrl ? `${shopUrl}/api/rest` : "";
}

function authHeaders(creds: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (creds.accessToken) headers.Authorization = `Bearer ${creds.accessToken}`;
  else if (creds.apiUser && creds.apiKey) headers.Authorization = basicAuthHeader(creds.apiUser, creds.apiKey);
  else if (creds.apiKey) headers.Authorization = `Bearer ${creds.apiKey}`;
  return headers;
}

function extractMagento1List(json: unknown): unknown[] {
  if (Array.isArray(json)) return json;
  const rec = asRecord(json);
  if (!rec) return [];
  if (Array.isArray(rec.orders)) return rec.orders;
  if (Array.isArray(rec.items)) return rec.items;
  // Magento 1 REST /api/rest/orders returns an object keyed by entity_id: { "101": { ... }, "102": { ... } }
  return Object.values(rec).filter((v) => asRecord(v) !== null);
}

export const magento1Adapter: PlatformAdapter = {
  id: "magento1",
  displayName: "Magento 1",
  brands: ["Magento 1", "OpenMage"],

  verifyWebhook(req, tenant) {
    return verifySignatureOrToken(req, tenant.webhookSecret, [
      "x-magento-signature",
      "x-webhook-signature",
    ]);
  },

  async parseWebhookOrders(req) {
    const body = asRecord(req.body);
    const list = Array.isArray(req.body)
      ? req.body
      : Array.isArray(body?.orders)
        ? body.orders
        : [body?.order ?? req.body];
    return list.map(mapMagento1Order).filter((x): x is NormalizedOrder => x !== null);
  },

  async fetchPendingOrders(tenant, fetchImpl) {
    const base = resolveBase(tenant.credentials);
    const hasAuth = Boolean(tenant.credentials.accessToken || tenant.credentials.apiKey);
    if (!base || !hasAuth) return [];
    const res = await fetchImpl(`${base}/orders?limit=50`, {
      headers: authHeaders(tenant.credentials),
    });
    if (!res.ok) return [];
    const json = (await res.json()) as unknown;
    return extractMagento1List(json)
      .map(mapMagento1Order)
      .filter((x): x is NormalizedOrder => x !== null);
  },

  async writeBackTracking(tenant, order, stored, fetchImpl) {
    const base = resolveBase(tenant.credentials);
    const hasAuth = Boolean(tenant.credentials.accessToken || tenant.credentials.apiKey);
    if (!base || !hasAuth) return false;
    const res = await fetchImpl(`${base}/orders/${encodeURIComponent(order.orderId)}/shipments`, {
      method: "POST",
      headers: { ...authHeaders(tenant.credentials), "Content-Type": "application/json" },
      body: JSON.stringify({
        carrier_code: "emakurer",
        title: "EMA Kurer",
        track_number: stored.trackingNumber,
        tracking_url: stored.trackingUrl,
      }),
    });
    return res.ok;
  },

  async testConnection(tenant, fetchImpl) {
    const base = resolveBase(tenant.credentials);
    const hasAuth = Boolean(tenant.credentials.accessToken || tenant.credentials.apiKey);
    if (!base || !hasAuth) {
      return { ok: false, message: "Indtast venligst både webshop-adresse og adgangsnøgle til Magento 1." };
    }
    const res = await fetchImpl(`${base}/orders?limit=1`, {
      headers: authHeaders(tenant.credentials),
    });
    if (!res.ok) {
      return { ok: false, httpStatus: res.status, message: friendlyHttpErrorDa(res.status, "Magento 1") };
    }
    return { ok: true, httpStatus: res.status, message: "Forbindelsen til din Magento 1-webshop virker!" };
  },
};

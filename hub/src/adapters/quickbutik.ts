import { joinName, timingSafeCompare, type NormalizedOrder } from "../core/index.js";
import { asRecord, nested, pickNumber, pickString, type PlatformAdapter } from "./types.js";

function basicAuth(apiKey: string): string {
  return `Basic ${Buffer.from(`${apiKey}:${apiKey}`).toString("base64")}`;
}

function mapQuickbutikOrder(raw: unknown): NormalizedOrder | null {
  const o = asRecord(raw);
  if (!o) return null;
  const orderId = pickString(o, ["order_id", "id"]);
  if (!orderId) return null;

  const customer = nested(o, ["customer_details", "customer"]) ?? o;
  const delivery = nested(o, ["shipping_details", "delivery_address"]) ?? customer;
  const products = Array.isArray(o.products) ? o.products : [];
  const titles = products.map((p) => pickString(asRecord(p), ["title", "name"])).filter(Boolean);
  const weightGrams = pickNumber(o, ["total_weight", "weight_grams"]);
  const status = pickString(o, ["status"]).toLowerCase();

  return {
    platform: "quickbutik",
    orderId,
    orderReference: pickString(o, ["order_number", "order_id", "id"]) || orderId,
    shippingMethodId: pickString(o, ["shipping_method_id", "shipping_id"]),
    shippingMethodName: pickString(o, ["shipping_method", "shipping_title"]),
    recipientName:
      pickString(delivery, ["name", "full_name"]) ||
      joinName(pickString(delivery, ["firstname", "first_name"]), pickString(delivery, ["lastname", "last_name"])),
    recipientPhone: pickString(delivery, ["phone", "telephone"]) || pickString(customer, ["phone", "telephone"]),
    recipientEmail: pickString(customer, ["email"]),
    recipientCompany: pickString(delivery, ["company"]),
    deliveryAddress: pickString(delivery, ["address", "address1"]),
    deliveryAddress2: pickString(delivery, ["address2"]),
    deliveryCity: pickString(delivery, ["city"]),
    deliveryPostal: pickString(delivery, ["zipcode", "postal_code", "zip"]),
    country: pickString(delivery, ["country_code", "country"]) || "DK",
    weightKg: weightGrams !== null ? (weightGrams > 50 ? weightGrams / 1000 : weightGrams) : null,
    titles,
    tags: [],
    comments: [pickString(o, ["comment", "customer_note"])].filter(Boolean),
    cancelled: status === "cancelled" || status === "canceled",
    incomplete: false,
  };
}

export const quickbutikAdapter: PlatformAdapter = {
  id: "quickbutik",
  displayName: "Quickbutik",

  verifyWebhook(req, tenant) {
    if (!tenant.webhookSecret) return true;
    const token = req.query.secret || req.query.token || "";
    return Boolean(token) && timingSafeCompare(token, tenant.webhookSecret);
  },

  async parseWebhookOrders(req, tenant, fetchImpl) {
    // Quickbutik sends HTTP GET webhooks with ?event=order_created&order_id=123
    const orderId = req.query.order_id || pickString(asRecord(req.body), ["order_id", "id"]);
    if (orderId && tenant.credentials.apiKey && !asRecord(req.body)?.customer_details) {
      const base = (tenant.credentials.apiBaseUrl || "https://api.quickbutik.com/v1").replace(/\/$/, "");
      const res = await fetchImpl(`${base}/orders?order_id=${encodeURIComponent(orderId)}`, {
        headers: { Authorization: basicAuth(tenant.credentials.apiKey), Accept: "application/json" },
      });
      if (!res.ok) return [];
      const json = (await res.json()) as unknown;
      const list = Array.isArray(json) ? json : [json];
      return list.map(mapQuickbutikOrder).filter((x): x is NormalizedOrder => x !== null);
    }
    const mapped = mapQuickbutikOrder(req.body);
    return mapped ? [mapped] : [];
  },

  async fetchPendingOrders(tenant, fetchImpl) {
    const apiKey = tenant.credentials.apiKey || "";
    if (!apiKey) return [];
    const base = (tenant.credentials.apiBaseUrl || "https://api.quickbutik.com/v1").replace(/\/$/, "");
    const res = await fetchImpl(`${base}/orders?include_details=true`, {
      headers: { Authorization: basicAuth(apiKey), Accept: "application/json" },
    });
    if (!res.ok) return [];
    const json = (await res.json()) as unknown;
    const list = Array.isArray(json) ? json : [];
    return list.map(mapQuickbutikOrder).filter((x): x is NormalizedOrder => x !== null);
  },

  async writeBackTracking(tenant, order, stored, fetchImpl) {
    const apiKey = tenant.credentials.apiKey || "";
    if (!apiKey) return false;
    const base = (tenant.credentials.apiBaseUrl || "https://api.quickbutik.com/v1").replace(/\/$/, "");
    const res = await fetchImpl(`${base}/orders/${encodeURIComponent(order.orderId)}`, {
      method: "PUT",
      headers: { Authorization: basicAuth(apiKey), "Content-Type": "application/json" },
      body: JSON.stringify({ tracking_number: stored.trackingNumber, tracking_url: stored.trackingUrl }),
    });
    return res.ok;
  },
};

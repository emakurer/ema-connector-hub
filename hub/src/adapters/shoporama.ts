import { verifyHmacSha256, type NormalizedOrder } from "../core/index.js";
import { asRecord, getHeader, pickNumber, pickString, type PlatformAdapter } from "./types.js";

function mapShoporamaOrder(raw: unknown): NormalizedOrder | null {
  const o = asRecord(raw);
  if (!o) return null;
  const orderId = pickString(o, ["order_id", "id"]);
  if (!orderId) return null;

  const products = Array.isArray(o.products) ? o.products : [];
  const titles = products.map((p) => pickString(asRecord(p), ["name", "product_name"])).filter(Boolean);
  const weightGrams = pickNumber(o, ["weight", "total_weight"]);
  const status = pickString(o, ["status"]).toLowerCase();

  return {
    platform: "shoporama",
    orderId,
    orderReference: pickString(o, ["order_id", "order_number"]) || orderId,
    shippingMethodId: pickString(o, ["shipping_id"]),
    shippingMethodName: pickString(o, ["shipping_name", "shipping_method"]),
    recipientName: pickString(o, ["del_name", "name"]),
    recipientPhone: pickString(o, ["phone", "mobile"]),
    recipientEmail: pickString(o, ["email"]),
    recipientCompany: pickString(o, ["del_company_name", "company_name"]),
    deliveryAddress: pickString(o, ["del_address", "address"]),
    deliveryAddress2: pickString(o, ["del_address2", "address2"]),
    deliveryCity: pickString(o, ["del_city", "city"]),
    deliveryPostal: pickString(o, ["del_zipcode", "zipcode"]),
    country: pickString(o, ["del_country_code", "country_code"]) || "DK",
    weightKg: weightGrams !== null ? (weightGrams > 50 ? weightGrams / 1000 : weightGrams) : null,
    titles,
    tags: [],
    comments: [pickString(o, ["comment", "note"])].filter(Boolean),
    cancelled: status === "cancelled" || status === "annulleret",
    incomplete: false,
  };
}

export const shoporamaAdapter: PlatformAdapter = {
  id: "shoporama",
  displayName: "Shoporama",

  verifyWebhook(req, tenant) {
    if (!tenant.webhookSecret) return true;
    const sig = getHeader(req.headers, "x-webhook-signature");
    return verifyHmacSha256(req.rawBody, sig, tenant.webhookSecret, "hex") ||
      verifyHmacSha256(req.rawBody, sig, tenant.webhookSecret, "base64");
  },

  async parseWebhookOrders(req) {
    const body = asRecord(req.body);
    const list = Array.isArray(req.body) ? req.body : [body?.order ?? req.body];
    return list.map(mapShoporamaOrder).filter((x): x is NormalizedOrder => x !== null);
  },

  async fetchPendingOrders(tenant, fetchImpl) {
    const shopUrl = (tenant.credentials.shopUrl || "").replace(/\/$/, "");
    const token = tenant.credentials.accessToken || "";
    if (!shopUrl || !token) return [];
    const res = await fetchImpl(`${shopUrl}/REST/order?limit=50`, {
      headers: { Authorization: token, Accept: "application/json" },
    });
    if (!res.ok) return [];
    const json = (await res.json()) as { orders?: unknown[] };
    return (json.orders ?? []).map(mapShoporamaOrder).filter((x): x is NormalizedOrder => x !== null);
  },

  async writeBackTracking(tenant, order, stored, fetchImpl) {
    const shopUrl = (tenant.credentials.shopUrl || "").replace(/\/$/, "");
    const token = tenant.credentials.accessToken || "";
    if (!shopUrl || !token) return false;
    const res = await fetchImpl(`${shopUrl}/REST/order/${encodeURIComponent(order.orderId)}`, {
      method: "PUT",
      headers: { Authorization: token, "Content-Type": "application/json" },
      body: JSON.stringify({ tracking_number: stored.trackingNumber, tracking_url: stored.trackingUrl }),
    });
    return res.ok;
  },
};

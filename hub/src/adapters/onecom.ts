import { joinName, timingSafeCompare, type NormalizedOrder } from "../core/index.js";
import { asRecord, getHeader, nested, pickNumber, pickString, type PlatformAdapter } from "./types.js";

function mapOneComOrder(raw: unknown): NormalizedOrder | null {
  const o = asRecord(raw);
  if (!o) return null;
  const orderId = pickString(o, ["id", "orderNumber"]);
  if (!orderId) return null;

  const shipping = nested(o, ["shippingAddress", "shipping", "deliveryAddress"]) ?? o;
  const customer = nested(o, ["customer", "billingAddress"]) ?? o;
  const method = nested(o, ["shippingOption", "shippingMethod"]) ?? o;
  const items = Array.isArray(o.items) ? o.items : Array.isArray(o.lineItems) ? o.lineItems : [];
  const titles = items.map((i) => pickString(asRecord(i), ["name", "title"])).filter(Boolean);
  const status = pickString(o, ["status", "fulfillmentStatus"]).toLowerCase();

  return {
    platform: "onecom",
    orderId,
    orderReference: pickString(o, ["orderNumber", "id"]) || orderId,
    shippingMethodId: pickString(method, ["id", "code"]),
    shippingMethodName: pickString(method, ["name", "title", "shippingMethodName"]),
    recipientName:
      pickString(shipping, ["name", "fullName"]) ||
      joinName(pickString(shipping, ["firstName"]), pickString(shipping, ["lastName"])),
    recipientPhone: pickString(shipping, ["phone"]) || pickString(customer, ["phone"]),
    recipientEmail: pickString(customer, ["email"]) || pickString(o, ["email"]),
    recipientCompany: pickString(shipping, ["company"]),
    deliveryAddress: pickString(shipping, ["address1", "street", "address"]),
    deliveryAddress2: pickString(shipping, ["address2"]),
    deliveryCity: pickString(shipping, ["city"]),
    deliveryPostal: pickString(shipping, ["postalCode", "zip", "zipCode"]),
    country: pickString(shipping, ["countryCode", "country"]) || "DK",
    weightKg: pickNumber(o, ["totalWeightKg", "weightKg"]),
    titles,
    tags: [],
    comments: [pickString(o, ["note", "comment"])].filter(Boolean),
    cancelled: status === "cancelled" || status === "canceled",
    incomplete: false,
  };
}

export const onecomAdapter: PlatformAdapter = {
  id: "onecom",
  displayName: "One.com Online Shop",

  verifyWebhook(req, tenant) {
    if (!tenant.webhookSecret) return true;
    const token = getHeader(req.headers, "x-onecom-token") || req.query.token || "";
    return Boolean(token) && timingSafeCompare(token, tenant.webhookSecret);
  },

  async parseWebhookOrders(req) {
    const body = asRecord(req.body);
    const list = Array.isArray(req.body) ? req.body : Array.isArray(body?.orders) ? body.orders : [body?.order ?? req.body];
    return list.map(mapOneComOrder).filter((x): x is NormalizedOrder => x !== null);
  },

  async fetchPendingOrders(tenant, fetchImpl) {
    const token = tenant.credentials.accessToken || tenant.credentials.apiKey || "";
    if (!token) return [];
    const base = (tenant.credentials.apiBaseUrl || "https://webshop.one.com/api/v2").replace(/\/$/, "");
    const res = await fetchImpl(`${base}/orders?status=open`, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    });
    if (!res.ok) return [];
    const json = (await res.json()) as { orders?: unknown[]; data?: unknown[] };
    const list = Array.isArray(json.orders) ? json.orders : Array.isArray(json.data) ? json.data : [];
    return list.map(mapOneComOrder).filter((x): x is NormalizedOrder => x !== null);
  },

  async writeBackTracking(tenant, order, stored, fetchImpl) {
    const token = tenant.credentials.accessToken || tenant.credentials.apiKey || "";
    if (!token) return false;
    const base = (tenant.credentials.apiBaseUrl || "https://webshop.one.com/api/v2").replace(/\/$/, "");
    const res = await fetchImpl(`${base}/orders/${encodeURIComponent(order.orderId)}/fulfillment`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        carrier: "EMA Kurer",
        trackingNumber: stored.trackingNumber,
        trackingUrl: stored.trackingUrl,
      }),
    });
    return res.ok;
  },
};

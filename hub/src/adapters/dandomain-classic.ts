import { joinName, verifyHmacSha256, type NormalizedOrder } from "../core/index.js";
import { asRecord, getHeader, nested, pickNumber, pickString, type PlatformAdapter } from "./types.js";

function mapClassicOrder(raw: unknown): NormalizedOrder | null {
  const o = asRecord(raw);
  if (!o) return null;
  const orderId = pickString(o, ["id", "Id", "orderId", "orderNumber", "OrderNumber"]);
  if (!orderId) return null;

  const delivery = nested(o, ["deliveryInfo", "DeliveryInfo", "altDeliveryInfo", "delivery"]) ?? nested(o, ["customerInfo", "CustomerInfo"]) ?? o;
  const customer = nested(o, ["customerInfo", "CustomerInfo", "customer"]) ?? o;
  const shipping = nested(o, ["shippingInfo", "ShippingInfo", "shipping"]) ?? o;
  const lines = Array.isArray(o.orderLines) ? o.orderLines : Array.isArray(o.OrderLines) ? o.OrderLines : [];
  const titles = lines.map((l) => pickString(asRecord(l), ["productName", "ProductName", "name", "title"])).filter(Boolean);

  return {
    platform: "dandomain-classic",
    orderId,
    orderReference: pickString(o, ["orderNumber", "OrderNumber", "id", "Id"]) || orderId,
    shippingMethodId: pickString(shipping, ["id", "Id", "methodId"]),
    shippingMethodName: pickString(shipping, ["name", "Name", "title"]),
    recipientName:
      pickString(delivery, ["name", "Name"]) ||
      joinName(pickString(delivery, ["firstName", "FirstName"]), pickString(delivery, ["lastName", "LastName"]), pickString(customer, ["name", "Name"])),
    recipientPhone: pickString(delivery, ["phone", "Phone"]) || pickString(customer, ["phone", "Phone"]),
    recipientEmail: pickString(delivery, ["email", "Email"]) || pickString(customer, ["email", "Email"]),
    recipientCompany: pickString(delivery, ["company", "Company"]),
    deliveryAddress: pickString(delivery, ["address", "Address", "address1"]),
    deliveryAddress2: pickString(delivery, ["address2", "Address2"]),
    deliveryCity: pickString(delivery, ["city", "City"]),
    deliveryPostal: pickString(delivery, ["zipCode", "ZipCode", "zip", "postalCode"]),
    country: pickString(delivery, ["country", "Country", "countryCode"]) || "DK",
    weightKg: pickNumber(o, ["totalWeight", "TotalWeight", "weightKg", "weight"]),
    titles,
    tags: [],
    comments: [pickString(o, ["comment", "Comment", "customerComment"])].filter(Boolean),
    cancelled: Boolean(o.cancelled || o.isCancelled),
    incomplete: false,
  };
}

export const dandomainClassicAdapter: PlatformAdapter = {
  id: "dandomain-classic",
  displayName: "DanDomain Classic",

  verifyWebhook(req, tenant) {
    if (!tenant.webhookSecret) return true;
    const sig = getHeader(req.headers, "x-dandomain-signature") ?? getHeader(req.headers, "x-webhook-signature");
    return verifyHmacSha256(req.rawBody, sig, tenant.webhookSecret, "base64");
  },

  async parseWebhookOrders(req) {
    const body = asRecord(req.body);
    const list = Array.isArray(req.body) ? req.body : [body?.order ?? req.body];
    return list.map(mapClassicOrder).filter((x): x is NormalizedOrder => x !== null);
  },

  async fetchPendingOrders(tenant, fetchImpl) {
    const shopUrl = (tenant.credentials.shopUrl || "").replace(/\/$/, "");
    const apiKey = tenant.credentials.apiKey || "";
    const version = tenant.credentials.apiVersion === "v1" ? "v1" : "v2";
    if (!shopUrl || !apiKey) return [];

    const res = await fetchImpl(`${shopUrl}/admin/webapi/orders/${version}?include=orderLines,shippingInfo,deliveryInfo,customerInfo`, {
      headers: { Authorization: `Basic ${Buffer.from(`:${apiKey}`).toString("base64")}`, Accept: "application/json" },
    });
    if (!res.ok) return [];
    const json = (await res.json()) as unknown;
    const list = Array.isArray(json) ? json : Array.isArray((json as Record<string, unknown>)?.items) ? ((json as Record<string, unknown>).items as unknown[]) : [];
    return list.map(mapClassicOrder).filter((x): x is NormalizedOrder => x !== null);
  },

  async writeBackTracking(tenant, order, stored, fetchImpl) {
    const shopUrl = (tenant.credentials.shopUrl || "").replace(/\/$/, "");
    const apiKey = tenant.credentials.apiKey || "";
    if (!shopUrl || !apiKey) return false;
    const res = await fetchImpl(`${shopUrl}/admin/webapi/orders/v2/${encodeURIComponent(order.orderId)}`, {
      method: "PATCH",
      headers: {
        Authorization: `Basic ${Buffer.from(`:${apiKey}`).toString("base64")}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ trackAndTraceNumber: stored.trackingNumber }),
    });
    return res.ok;
  },
};

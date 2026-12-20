import { joinName, verifyHmacSha256, type NormalizedOrder } from "../core/index.js";
import { asRecord, getHeader, nested, pickNumber, pickString, type PlatformAdapter } from "./types.js";

function mapSquarespaceOrder(raw: unknown): NormalizedOrder | null {
  const o = asRecord(raw);
  if (!o) return null;
  const orderId = pickString(o, ["id", "orderNumber"]);
  if (!orderId) return null;

  const addr = nested(o, ["shippingAddress", "billingAddress"]) ?? o;
  const shippingLines = Array.isArray(o.shippingLines) ? o.shippingLines : [];
  const firstShip = asRecord(shippingLines[0]);
  const lineItems = Array.isArray(o.lineItems) ? o.lineItems : [];
  const titles = lineItems.map((i) => pickString(asRecord(i), ["productName", "title"])).filter(Boolean);
  const status = pickString(o, ["fulfillmentStatus"]).toLowerCase();

  return {
    platform: "squarespace",
    orderId,
    orderReference: pickString(o, ["orderNumber", "id"]) || orderId,
    shippingMethodId: pickString(firstShip, ["method"]),
    shippingMethodName: pickString(firstShip, ["method", "title"]),
    recipientName: joinName(pickString(addr, ["firstName"]), pickString(addr, ["lastName"])),
    recipientPhone: pickString(addr, ["phone"]),
    recipientEmail: pickString(o, ["customerEmail"]),
    recipientCompany: "",
    deliveryAddress: pickString(addr, ["address1"]),
    deliveryAddress2: pickString(addr, ["address2"]),
    deliveryCity: pickString(addr, ["city"]),
    deliveryPostal: pickString(addr, ["postalCode"]),
    country: pickString(addr, ["countryCode"]) || "DK",
    weightKg: pickNumber(o, ["weightKg"]),
    titles,
    tags: [],
    comments: [],
    cancelled: status === "canceled" || status === "cancelled",
    incomplete: false,
  };
}

export const squarespaceAdapter: PlatformAdapter = {
  id: "squarespace",
  displayName: "Squarespace",

  verifyWebhook(req, tenant) {
    if (!tenant.webhookSecret) return true;
    const sig = getHeader(req.headers, "squarespace-signature");
    return verifyHmacSha256(req.rawBody, sig, tenant.webhookSecret, "hex");
  },

  async parseWebhookOrders(req, tenant, fetchImpl) {
    const body = asRecord(req.body);
    const data = nested(body, ["data"]);
    const orderId = pickString(data, ["orderId"]);
    if (orderId && tenant.credentials.accessToken && !body?.shippingAddress) {
      const base = (tenant.credentials.apiBaseUrl || "https://api.squarespace.com/1.0/commerce").replace(/\/$/, "");
      const res = await fetchImpl(`${base}/orders/${encodeURIComponent(orderId)}`, {
        headers: { Authorization: `Bearer ${tenant.credentials.accessToken}`, Accept: "application/json" },
      });
      if (!res.ok) return [];
      const orderJson = await res.json();
      const mapped = mapSquarespaceOrder(orderJson);
      return mapped ? [mapped] : [];
    }
    const mapped = mapSquarespaceOrder(req.body);
    return mapped ? [mapped] : [];
  },

  async writeBackTracking(tenant, order, stored, fetchImpl) {
    const token = tenant.credentials.accessToken || "";
    if (!token) return false;
    const base = (tenant.credentials.apiBaseUrl || "https://api.squarespace.com/1.0/commerce").replace(/\/$/, "");
    const res = await fetchImpl(`${base}/orders/${encodeURIComponent(order.orderId)}/fulfillments`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        shouldSendNotification: true,
        shipments: [
          {
            shipDate: new Date().toISOString(),
            carrierName: "EMA Kurer",
            service: "Aftenlevering",
            trackingNumber: stored.trackingNumber,
            trackingUrl: stored.trackingUrl,
          },
        ],
      }),
    });
    return res.ok;
  },
};

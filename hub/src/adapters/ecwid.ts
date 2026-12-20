import {
  blockedGoodsKeywords,
  DEFAULT_CUTOFF,
  deliverySentence,
  isEveningPostcode,
  orderHasBlockedGoods,
  SERVICE_NAME,
  verifyHmacSha256,
  weightIsAllowed,
  type NormalizedOrder,
} from "../core/index.js";
import { asRecord, getHeader, nested, pickNumber, pickString, type PlatformAdapter } from "./types.js";

function mapEcwidOrder(raw: unknown): NormalizedOrder | null {
  const o = asRecord(raw);
  if (!o) return null;
  const orderId = pickString(o, ["id", "orderNumber", "vendorOrderNumber"]);
  if (!orderId) return null;

  const shippingPerson = nested(o, ["shippingPerson", "billingPerson"]) ?? o;
  const shippingOpt = nested(o, ["shippingOption"]) ?? o;
  const items = Array.isArray(o.items) ? o.items : [];
  const titles = items.map((i) => pickString(asRecord(i), ["name"])).filter(Boolean);
  const weightKg = items.reduce<number>((acc, item) => {
    const rec = asRecord(item);
    const w = pickNumber(rec, ["weight"]) ?? 0;
    const qty = pickNumber(rec, ["quantity"]) ?? 1;
    return acc + w * qty;
  }, 0);
  const fulfillment = pickString(o, ["fulfillmentStatus"]).toLowerCase();

  return {
    platform: "ecwid",
    orderId,
    orderReference: pickString(o, ["vendorOrderNumber", "orderNumber", "id"]) || orderId,
    shippingMethodId: pickString(shippingOpt, ["shippingMethodId", "id"]),
    shippingMethodName: pickString(shippingOpt, ["shippingMethodName", "shippingCarrierName"]),
    recipientName: pickString(shippingPerson, ["name"]),
    recipientPhone: pickString(shippingPerson, ["phone"]),
    recipientEmail: pickString(o, ["email"]),
    recipientCompany: pickString(shippingPerson, ["companyName"]),
    deliveryAddress: pickString(shippingPerson, ["street"]),
    deliveryAddress2: "",
    deliveryCity: pickString(shippingPerson, ["city"]),
    deliveryPostal: pickString(shippingPerson, ["postalCode"]),
    country: pickString(shippingPerson, ["countryCode", "countryName"]) || "DK",
    weightKg: weightKg > 0 ? weightKg : pickNumber(o, ["weight"]),
    titles,
    tags: [],
    comments: [pickString(o, ["orderComments"])].filter(Boolean),
    cancelled: fulfillment === "cancelled" || fulfillment === "returned",
    incomplete: false,
  };
}

export const ecwidAdapter: PlatformAdapter = {
  id: "ecwid",
  displayName: "Ecwid",

  verifyWebhook(req, tenant) {
    if (!tenant.webhookSecret) return true;
    const sig = getHeader(req.headers, "x-ecwid-webhook-signature");
    return verifyHmacSha256(req.rawBody, sig, tenant.webhookSecret, "base64");
  },

  async parseWebhookOrders(req, tenant, fetchImpl) {
    const body = asRecord(req.body);
    if (body?.entityId && tenant.credentials.storeId && tenant.credentials.accessToken && !body.shippingPerson) {
      const base = (tenant.credentials.apiBaseUrl || "https://app.ecwid.com/api/v3").replace(/\/$/, "");
      const res = await fetchImpl(`${base}/${encodeURIComponent(tenant.credentials.storeId)}/orders/${encodeURIComponent(String(body.entityId))}`, {
        headers: { Authorization: `Bearer ${tenant.credentials.accessToken}`, Accept: "application/json" },
      });
      if (!res.ok) return [];
      const orderJson = await res.json();
      const mapped = mapEcwidOrder(orderJson);
      return mapped ? [mapped] : [];
    }
    const mapped = mapEcwidOrder(req.body);
    return mapped ? [mapped] : [];
  },

  async writeBackTracking(tenant, order, stored, fetchImpl) {
    const { storeId, accessToken } = tenant.credentials;
    if (!storeId || !accessToken) return false;
    const base = (tenant.credentials.apiBaseUrl || "https://app.ecwid.com/api/v3").replace(/\/$/, "");
    const res = await fetchImpl(`${base}/${encodeURIComponent(storeId)}/orders/${encodeURIComponent(order.orderId)}`, {
      method: "PUT",
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        fulfillmentStatus: "SHIPPED",
        shippingOption: { shippingCarrierName: "EMA Kurer" },
        trackingNumber: stored.trackingNumber,
      }),
    });
    return res.ok;
  },

  calculateLiveRates(req, tenant, now = new Date()) {
    if (!isEveningPostcode(req.country, req.postalCode)) return [];
    if (!weightIsAllowed(req.weightKg)) return [];
    const keywords = blockedGoodsKeywords(tenant.goodsBlockKeywords);
    if (orderHasBlockedGoods({ titles: req.titles, tags: req.tags }, keywords)) return [];

    const basePrice = tenant.shippingPriceDkk ?? 49;
    const threshold = tenant.freeShippingThresholdDkk ?? 499;
    const priceDkk = threshold > 0 && req.subtotalDkk >= threshold ? 0 : basePrice;

    return [
      {
        code: "EMA_EVENING_SJAELLAND",
        title: tenant.shippingMethodName || SERVICE_NAME,
        description: deliverySentence(tenant.cutoff ?? DEFAULT_CUTOFF, now, "da"),
        priceDkk,
        currency: "DKK",
      },
    ];
  },
};

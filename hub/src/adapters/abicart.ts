import { joinName, type NormalizedOrder } from "../core/index.js";
import {
  asRecord,
  friendlyHttpErrorDa,
  nested,
  normalizeWeightKg,
  pickNumber,
  pickString,
  verifySignatureOrToken,
  type PlatformAdapter,
} from "./types.js";

function mapAbicartOrder(raw: unknown): NormalizedOrder | null {
  const o = asRecord(raw);
  if (!o) return null;
  const orderId = pickString(o, ["uid", "id", "orderNumber"]);
  if (!orderId) return null;

  const customer = nested(o, ["customer"]);
  const addr = nested(o, ["deliveryAddress", "shippingAddress"]) ?? nested(customer, ["address"]) ?? o;
  const deliveryMethod = nested(o, ["deliveryMethod", "shippingMethod"]);
  const items = Array.isArray(o.items) ? o.items : [];
  const titles = items
    .map((i) => {
      const rec = asRecord(i);
      const nameObj = nested(rec, ["name"]);
      return pickString(rec, ["name", "articleName", "title"]) || pickString(nameObj, ["da", "sv", "en"]);
    })
    .filter(Boolean);
  const weight = normalizeWeightKg(pickNumber(o, ["weight", "totalWeight"]));
  const deliveryMethodNameObj = nested(deliveryMethod, ["name"]);

  return {
    platform: "abicart",
    orderId,
    orderReference: pickString(o, ["orderNumber", "uid", "id"]) || orderId,
    shippingMethodId: pickString(deliveryMethod, ["uid", "id"]) || pickString(o, ["deliveryMethodId"]),
    shippingMethodName:
      pickString(deliveryMethod, ["name"]) ||
      pickString(deliveryMethodNameObj, ["da", "sv", "en"]) ||
      pickString(o, ["shippingMethodName", "deliveryMethodName"]),
    recipientName:
      pickString(addr, ["name", "fullName"]) ||
      joinName(pickString(addr, ["firstName"]), pickString(addr, ["lastName"])) ||
      pickString(customer, ["name"]),
    recipientPhone:
      pickString(addr, ["phone", "mobile", "telephone"]) || pickString(customer, ["phone", "mobile"]),
    recipientEmail: pickString(customer, ["email"]) || pickString(addr, ["email"]) || pickString(o, ["email"]),
    recipientCompany: pickString(addr, ["company"]) || pickString(customer, ["company"]),
    deliveryAddress: pickString(addr, ["address", "address1", "street"]),
    deliveryAddress2: pickString(addr, ["address2", "co"]),
    deliveryCity: pickString(addr, ["city", "town"]),
    deliveryPostal: pickString(addr, ["zipCode", "postalCode", "zip"]),
    country: pickString(addr, ["country", "countryCode"]) || "DK",
    weightKg: weight,
    titles,
    tags: [],
    comments: [pickString(o, ["comment", "customerComment", "message"])].filter(Boolean),
    cancelled: o.discarded === true || o.cancelled === true,
    incomplete: false,
  };
}

function resolveRpcUrl(creds: Record<string, string>): string {
  const base = (creds.apiBaseUrl || "https://shop.textalk.se/backend/jsonrpc/v1/").replace(/\?.*$/, "");
  const webshop = creds.webshopId || creds.storeId || "";
  const token = creds.accessToken || creds.apiKey || "";
  if (!webshop || !token) return "";
  return `${base}?webshop=${encodeURIComponent(webshop)}&auth=${encodeURIComponent(token)}`;
}

export const abicartAdapter: PlatformAdapter = {
  id: "abicart",
  displayName: "Abicart",
  brands: ["Abicart", "Textalk Webshop"],

  verifyWebhook(req, tenant) {
    return verifySignatureOrToken(req, tenant.webhookSecret, [
      "x-abicart-signature",
      "x-textalk-signature",
      "x-webhook-signature",
    ]);
  },

  async parseWebhookOrders(req) {
    const body = asRecord(req.body);
    const list = Array.isArray(req.body)
      ? req.body
      : Array.isArray(body?.result)
        ? body.result
        : [body?.order ?? body?.result ?? req.body];
    return list.map(mapAbicartOrder).filter((x): x is NormalizedOrder => x !== null);
  },

  async fetchPendingOrders(tenant, fetchImpl) {
    const url = resolveRpcUrl(tenant.credentials);
    if (!url) return [];
    const res = await fetchImpl(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "Order.list",
        params: [{ uid: true, orderNumber: true, deliveryMethod: true, customer: true, deliveryAddress: true, items: true, weight: true, discarded: true }, { limit: 50 }],
      }),
    });
    if (!res.ok) return [];
    const json = (await res.json()) as { result?: unknown[] };
    return (Array.isArray(json.result) ? json.result : [])
      .map(mapAbicartOrder)
      .filter((x): x is NormalizedOrder => x !== null);
  },

  async writeBackTracking(tenant, order, stored, fetchImpl) {
    const url = resolveRpcUrl(tenant.credentials);
    if (!url) return false;
    const res = await fetchImpl(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "Order.set",
        params: [
          order.orderId,
          {
            trackingNumber: stored.trackingNumber,
            trackingUrl: stored.trackingUrl,
            carrier: "EMA Kurer",
          },
        ],
      }),
    });
    return res.ok;
  },

  async testConnection(tenant, fetchImpl) {
    const url = resolveRpcUrl(tenant.credentials);
    if (!url) {
      return { ok: false, message: "Indtast venligst både butiks-ID og adgangsnøgle til Abicart." };
    }
    const res = await fetchImpl(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "Order.list", params: [{ uid: true }, { limit: 1 }] }),
    });
    if (!res.ok) {
      return { ok: false, httpStatus: res.status, message: friendlyHttpErrorDa(res.status, "Abicart") };
    }
    return { ok: true, httpStatus: res.status, message: "Forbindelsen til din Abicart-webshop virker!" };
  },
};

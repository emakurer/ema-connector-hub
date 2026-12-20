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

function mapShopwiredOrder(raw: unknown): NormalizedOrder | null {
  const o = asRecord(raw);
  if (!o) return null;
  const orderId = pickString(o, ["id", "orderId", "reference"]);
  if (!orderId) return null;

  const addr = nested(o, ["shippingAddress", "deliveryAddress", "billingAddress"]) ?? o;
  const products = Array.isArray(o.products)
    ? o.products
    : Array.isArray(o.items)
      ? o.items
      : [];
  const titles = products
    .map((p) => pickString(asRecord(p), ["name", "productName", "title"]))
    .filter(Boolean);
  const weight = normalizeWeightKg(pickNumber(o, ["totalWeight", "weight"]));
  const status = pickString(o, ["status", "orderStatus"]).toLowerCase();

  return {
    platform: "shopwired",
    orderId,
    orderReference: pickString(o, ["reference", "orderReference", "id"]) || orderId,
    shippingMethodId: pickString(o, ["shippingMethodId", "deliveryRateId"]),
    shippingMethodName: pickString(o, ["shippingMethod", "shippingMethodName", "deliveryRateName"]),
    recipientName:
      pickString(addr, ["name", "fullName"]) ||
      joinName(pickString(addr, ["firstName"]), pickString(addr, ["lastName"])),
    recipientPhone: pickString(addr, ["telephone", "phone", "mobile"]) || pickString(o, ["customerPhone"]),
    recipientEmail: pickString(o, ["customerEmail", "email"]) || pickString(addr, ["email"]),
    recipientCompany: pickString(addr, ["company", "companyName"]),
    deliveryAddress: pickString(addr, ["addressLine1", "address1", "street"]),
    deliveryAddress2: pickString(addr, ["addressLine2", "address2"]),
    deliveryCity: pickString(addr, ["city", "town"]),
    deliveryPostal: pickString(addr, ["postcode", "postalCode", "zip"]),
    country: pickString(addr, ["countryCode", "country"]) || "DK",
    weightKg: weight,
    titles,
    tags: [],
    comments: [pickString(o, ["comments", "customerComments", "note"])].filter(Boolean),
    cancelled: status.includes("cancel") || status.includes("refund") || status.includes("annull"),
    incomplete: false,
  };
}

function resolveBase(creds: Record<string, string>): string {
  return (creds.apiBaseUrl || "https://api.ecommerceapi.uk/v1").replace(/\/$/, "");
}

function authHeaders(creds: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (creds.apiKey && creds.apiSecret) {
    headers.Authorization = basicAuthHeader(creds.apiKey, creds.apiSecret);
  } else if (creds.accessToken) {
    headers.Authorization = `Bearer ${creds.accessToken}`;
  } else if (creds.apiKey) {
    headers.Authorization = `Bearer ${creds.apiKey}`;
  }
  return headers;
}

export const shopwiredAdapter: PlatformAdapter = {
  id: "shopwired",
  displayName: "ShopWired",

  verifyWebhook(req, tenant) {
    return verifySignatureOrToken(req, tenant.webhookSecret, [
      "x-shopwired-signature",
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
    return list.map(mapShopwiredOrder).filter((x): x is NormalizedOrder => x !== null);
  },

  async fetchPendingOrders(tenant, fetchImpl) {
    const hasAuth = Boolean(tenant.credentials.apiKey || tenant.credentials.accessToken);
    if (!hasAuth) return [];
    const base = resolveBase(tenant.credentials);
    const res = await fetchImpl(`${base}/orders?limit=50`, {
      headers: authHeaders(tenant.credentials),
    });
    if (!res.ok) return [];
    const json = (await res.json()) as unknown;
    const rec = asRecord(json);
    const list = Array.isArray(json)
      ? json
      : Array.isArray(rec?.orders)
        ? rec.orders
        : Array.isArray(rec?.data)
          ? rec.data
          : [];
    return list.map(mapShopwiredOrder).filter((x): x is NormalizedOrder => x !== null);
  },

  async writeBackTracking(tenant, order, stored, fetchImpl) {
    const hasAuth = Boolean(tenant.credentials.apiKey || tenant.credentials.accessToken);
    if (!hasAuth) return false;
    const base = resolveBase(tenant.credentials);
    const res = await fetchImpl(`${base}/orders/${encodeURIComponent(order.orderId)}/tracking`, {
      method: "POST",
      headers: { ...authHeaders(tenant.credentials), "Content-Type": "application/json" },
      body: JSON.stringify({
        courierName: "EMA Kurer",
        trackingNumber: stored.trackingNumber,
        trackingUrl: stored.trackingUrl,
      }),
    });
    return res.ok;
  },

  async testConnection(tenant, fetchImpl) {
    const hasAuth = Boolean(tenant.credentials.apiKey || tenant.credentials.accessToken);
    if (!hasAuth) {
      return { ok: false, message: "Indtast venligst din ShopWired adgangsnøgle og hemmelige nøgle." };
    }
    const base = resolveBase(tenant.credentials);
    const res = await fetchImpl(`${base}/orders?limit=1`, {
      headers: authHeaders(tenant.credentials),
    });
    if (!res.ok) {
      return { ok: false, httpStatus: res.status, message: friendlyHttpErrorDa(res.status, "ShopWired") };
    }
    return { ok: true, httpStatus: res.status, message: "Forbindelsen til din ShopWired-webshop virker!" };
  },
};

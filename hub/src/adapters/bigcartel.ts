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

function mapBigCartelOrder(raw: unknown): NormalizedOrder | null {
  const outer = asRecord(raw);
  if (!outer) return null;
  const attrs = nested(outer, ["attributes"]) ?? outer;
  const orderId = pickString(outer, ["id"]) || pickString(attrs, ["id", "order_number"]);
  if (!orderId) return null;

  const items = Array.isArray(attrs.items)
    ? attrs.items
    : Array.isArray(attrs.order_line_items)
      ? attrs.order_line_items
      : [];
  const titles = items
    .map((i) => pickString(asRecord(i), ["product_name", "name", "title"]))
    .filter(Boolean);
  const weight = normalizeWeightKg(pickNumber(attrs, ["weight", "total_weight"]));
  const status = pickString(attrs, ["shipping_status", "status"]).toLowerCase();

  return {
    platform: "bigcartel",
    orderId,
    orderReference: pickString(attrs, ["order_number", "id"]) || orderId,
    shippingMethodId: pickString(attrs, ["shipping_method_id"]),
    shippingMethodName: pickString(attrs, ["shipping_method", "shipping_method_name", "shipping_option"]),
    recipientName:
      pickString(attrs, ["customer_name", "shipping_name"]) ||
      joinName(
        pickString(attrs, ["customer_first_name", "shipping_first_name"]),
        pickString(attrs, ["customer_last_name", "shipping_last_name"]),
      ),
    recipientPhone: pickString(attrs, ["customer_phone_number", "customer_phone", "phone"]),
    recipientEmail: pickString(attrs, ["customer_email", "email"]),
    recipientCompany: pickString(attrs, ["shipping_company", "company"]),
    deliveryAddress: pickString(attrs, ["shipping_address_1", "address1", "address"]),
    deliveryAddress2: pickString(attrs, ["shipping_address_2", "address2"]),
    deliveryCity: pickString(attrs, ["shipping_city", "city"]),
    deliveryPostal: pickString(attrs, ["shipping_zip", "postal_code", "zip"]),
    country: pickString(attrs, ["shipping_country_code", "country_code"]) || "DK",
    weightKg: weight,
    titles,
    tags: [],
    comments: [pickString(attrs, ["customer_note", "note"])].filter(Boolean),
    cancelled: status === "canceled" || status === "cancelled" || status === "refunded",
    incomplete: false,
  };
}

function resolveBase(creds: Record<string, string>): string {
  const custom = (creds.apiBaseUrl || "").replace(/\/$/, "");
  if (custom) return custom;
  const accountId = (creds.accountId || creds.storeId || "").trim();
  return accountId ? `https://api.bigcartel.com/v1/accounts/${encodeURIComponent(accountId)}` : "";
}

function authHeaders(creds: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { Accept: "application/vnd.api+json" };
  if (creds.accessToken) headers.Authorization = `Bearer ${creds.accessToken}`;
  else if (creds.subdomain && creds.apiKey) headers.Authorization = basicAuthHeader(creds.subdomain, creds.apiKey);
  else if (creds.apiKey) headers.Authorization = `Bearer ${creds.apiKey}`;
  return headers;
}

export const bigcartelAdapter: PlatformAdapter = {
  id: "bigcartel",
  displayName: "Big Cartel",

  verifyWebhook(req, tenant) {
    return verifySignatureOrToken(req, tenant.webhookSecret, [
      "x-bigcartel-signature",
      "x-webhook-signature",
    ]);
  },

  async parseWebhookOrders(req) {
    const body = asRecord(req.body);
    const list = Array.isArray(req.body)
      ? req.body
      : Array.isArray(body?.data)
        ? body.data
        : [body?.data ?? body?.order ?? req.body];
    return list.map(mapBigCartelOrder).filter((x): x is NormalizedOrder => x !== null);
  },

  async fetchPendingOrders(tenant, fetchImpl) {
    const base = resolveBase(tenant.credentials);
    const hasAuth = Boolean(tenant.credentials.accessToken || tenant.credentials.apiKey);
    if (!base || !hasAuth) return [];
    const res = await fetchImpl(`${base}/orders?page[limit]=50`, {
      headers: authHeaders(tenant.credentials),
    });
    if (!res.ok) return [];
    const json = (await res.json()) as unknown;
    const rec = asRecord(json);
    const list = Array.isArray(json)
      ? json
      : Array.isArray(rec?.data)
        ? rec.data
        : Array.isArray(rec?.orders)
          ? rec.orders
          : [];
    return list.map(mapBigCartelOrder).filter((x): x is NormalizedOrder => x !== null);
  },

  async writeBackTracking(tenant, order, stored, fetchImpl) {
    const base = resolveBase(tenant.credentials);
    const hasAuth = Boolean(tenant.credentials.accessToken || tenant.credentials.apiKey);
    if (!base || !hasAuth) return false;
    const res = await fetchImpl(`${base}/orders/${encodeURIComponent(order.orderId)}`, {
      method: "PATCH",
      headers: { ...authHeaders(tenant.credentials), "Content-Type": "application/vnd.api+json" },
      body: JSON.stringify({
        data: {
          type: "orders",
          id: order.orderId,
          attributes: {
            shipping_status: "shipped",
            tracking_number: stored.trackingNumber,
            tracking_url: stored.trackingUrl,
            shipping_carrier: "EMA Kurer",
          },
        },
      }),
    });
    return res.ok;
  },

  async testConnection(tenant, fetchImpl) {
    const base = resolveBase(tenant.credentials);
    const hasAuth = Boolean(tenant.credentials.accessToken || tenant.credentials.apiKey);
    if (!base || !hasAuth) {
      return { ok: false, message: "Indtast venligst både konto-ID og adgangsnøgle til Big Cartel." };
    }
    const res = await fetchImpl(`${base}/orders?page[limit]=1`, {
      headers: authHeaders(tenant.credentials),
    });
    if (!res.ok) {
      return { ok: false, httpStatus: res.status, message: friendlyHttpErrorDa(res.status, "Big Cartel") };
    }
    return { ok: true, httpStatus: res.status, message: "Forbindelsen til din Big Cartel-webshop virker!" };
  },
};

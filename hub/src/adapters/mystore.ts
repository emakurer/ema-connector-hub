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

function mapMystoreOrder(raw: unknown): NormalizedOrder | null {
  const outer = asRecord(raw);
  if (!outer) return null;
  const attrs = nested(outer, ["attributes"]) ?? outer;
  const orderId = pickString(outer, ["id"]) || pickString(attrs, ["id", "order_id", "order_number"]);
  if (!orderId) return null;

  const products = Array.isArray(attrs.order_products)
    ? attrs.order_products
    : Array.isArray(attrs.items)
      ? attrs.items
      : [];
  const titles = products
    .map((p) => pickString(asRecord(p), ["name", "product_name", "title"]))
    .filter(Boolean);
  const weight = normalizeWeightKg(pickNumber(attrs, ["weight", "total_weight"]));
  const status = pickString(attrs, ["status", "order_status"]).toLowerCase();

  return {
    platform: "mystore",
    orderId,
    orderReference: pickString(attrs, ["order_number", "reference", "id"]) || orderId,
    shippingMethodId: pickString(attrs, ["shipping_method_id", "shipping_module"]),
    shippingMethodName: pickString(attrs, ["shipping_method", "shipping_title", "shipping_name"]),
    recipientName:
      pickString(attrs, ["delivery_name", "customer_name"]) ||
      joinName(
        pickString(attrs, ["delivery_first_name", "customer_first_name"]),
        pickString(attrs, ["delivery_last_name", "customer_last_name"]),
      ),
    recipientPhone: pickString(attrs, ["delivery_telephone", "customer_telephone", "customer_phone", "phone"]),
    recipientEmail: pickString(attrs, ["customer_email", "email"]),
    recipientCompany: pickString(attrs, ["delivery_company", "customer_company"]),
    deliveryAddress: pickString(attrs, ["delivery_street_address", "delivery_address", "address1"]),
    deliveryAddress2: pickString(attrs, ["delivery_suburb", "delivery_address_2", "address2"]),
    deliveryCity: pickString(attrs, ["delivery_city", "city"]),
    deliveryPostal: pickString(attrs, ["delivery_postcode", "delivery_zip", "postal_code"]),
    country: pickString(attrs, ["delivery_country_code", "delivery_country", "country_code"]) || "DK",
    weightKg: weight,
    titles,
    tags: [],
    comments: [pickString(attrs, ["comments", "comment", "note"])].filter(Boolean),
    cancelled: status.includes("cancel") || status.includes("annull"),
    incomplete: false,
  };
}

function resolveBase(creds: Record<string, string>): string {
  const custom = (creds.apiBaseUrl || "").replace(/\/$/, "");
  if (custom) return custom;
  const shopName = (creds.shopName || creds.storeId || "").trim();
  return shopName ? `https://api.mystore.no/shops/${encodeURIComponent(shopName)}` : "";
}

function authHeaders(creds: Record<string, string>): Record<string, string> {
  const token = creds.accessToken || creds.apiKey || "";
  return {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.api+json",
  };
}

export const mystoreAdapter: PlatformAdapter = {
  id: "mystore",
  displayName: "Mystore",
  brands: ["Mystore.no"],

  verifyWebhook(req, tenant) {
    return verifySignatureOrToken(req, tenant.webhookSecret, [
      "x-mystore-signature",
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
    return list.map(mapMystoreOrder).filter((x): x is NormalizedOrder => x !== null);
  },

  async fetchPendingOrders(tenant, fetchImpl) {
    const base = resolveBase(tenant.credentials);
    const token = tenant.credentials.accessToken || tenant.credentials.apiKey || "";
    if (!base || !token) return [];
    const res = await fetchImpl(`${base}/orders?page[size]=50`, {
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
    return list.map(mapMystoreOrder).filter((x): x is NormalizedOrder => x !== null);
  },

  async writeBackTracking(tenant, order, stored, fetchImpl) {
    const base = resolveBase(tenant.credentials);
    const token = tenant.credentials.accessToken || tenant.credentials.apiKey || "";
    if (!base || !token) return false;
    const res = await fetchImpl(`${base}/orders/${encodeURIComponent(order.orderId)}`, {
      method: "PATCH",
      headers: { ...authHeaders(tenant.credentials), "Content-Type": "application/vnd.api+json" },
      body: JSON.stringify({
        data: {
          type: "orders",
          id: order.orderId,
          attributes: {
            shipping_carrier: "EMA Kurer",
            tracking_number: stored.trackingNumber,
            tracking_url: stored.trackingUrl,
          },
        },
      }),
    });
    return res.ok;
  },

  async testConnection(tenant, fetchImpl) {
    const base = resolveBase(tenant.credentials);
    const token = tenant.credentials.accessToken || tenant.credentials.apiKey || "";
    if (!base || !token) {
      return { ok: false, message: "Indtast venligst både butiksnavn og adgangsnøgle til Mystore." };
    }
    const res = await fetchImpl(`${base}/orders?page[size]=1`, {
      headers: authHeaders(tenant.credentials),
    });
    if (!res.ok) {
      return { ok: false, httpStatus: res.status, message: friendlyHttpErrorDa(res.status, "Mystore") };
    }
    return { ok: true, httpStatus: res.status, message: "Forbindelsen til din Mystore-webshop virker!" };
  },
};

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

function mapThirtyBeesOrder(raw: unknown): NormalizedOrder | null {
  const outer = asRecord(raw);
  if (!outer) return null;
  const o = nested(outer, ["order"]) ?? outer;
  const orderId = pickString(o, ["id", "id_order", "reference"]);
  if (!orderId) return null;

  const addr = nested(o, ["address_delivery", "delivery_address", "shipping_address"]) ?? o;
  const assoc = nested(o, ["associations"]);
  const rows = Array.isArray(assoc?.order_rows)
    ? assoc.order_rows
    : Array.isArray(o.order_rows)
      ? o.order_rows
      : Array.isArray(o.products)
        ? o.products
        : [];
  const titles = rows
    .map((r) => pickString(asRecord(r), ["product_name", "name"]))
    .filter(Boolean);
  const weight = normalizeWeightKg(pickNumber(o, ["total_weight", "weight"]));
  const state = pickString(o, ["current_state", "status"]).toLowerCase();

  return {
    platform: "thirtybees",
    orderId,
    orderReference: pickString(o, ["reference", "id"]) || orderId,
    shippingMethodId: pickString(o, ["id_carrier", "carrier_id"]),
    shippingMethodName: pickString(o, ["carrier_name", "shipping_method"]),
    recipientName:
      pickString(addr, ["name", "delivery_name"]) ||
      joinName(
        pickString(addr, ["firstname", "delivery_firstname"]),
        pickString(addr, ["lastname", "delivery_lastname"]),
      ),
    recipientPhone: pickString(addr, ["phone_mobile", "phone", "delivery_phone"]),
    recipientEmail: pickString(o, ["email", "customer_email"]) || pickString(addr, ["email"]),
    recipientCompany: pickString(addr, ["company", "delivery_company"]),
    deliveryAddress: pickString(addr, ["address1", "delivery_address1", "address"]),
    deliveryAddress2: pickString(addr, ["address2", "delivery_address2"]),
    deliveryCity: pickString(addr, ["city", "delivery_city"]),
    deliveryPostal: pickString(addr, ["postcode", "delivery_postcode", "zip"]),
    country: pickString(addr, ["country_iso", "country_code", "country"]) || "DK",
    weightKg: weight,
    titles,
    tags: [],
    comments: [pickString(o, ["note", "message", "comment"])].filter(Boolean),
    cancelled: state === "6" || state.includes("cancel") || state.includes("annull"),
    incomplete: false,
  };
}

function resolveBase(creds: Record<string, string>): string {
  const custom = (creds.apiBaseUrl || "").replace(/\/$/, "");
  if (custom) return custom;
  const shopUrl = (creds.shopUrl || "").replace(/\/$/, "");
  return shopUrl ? `${shopUrl}/api` : "";
}

function authHeaders(creds: Record<string, string>): Record<string, string> {
  const key = creds.apiKey || creds.accessToken || "";
  return {
    Authorization: basicAuthHeader(key, ""),
    Accept: "application/json",
  };
}

export const thirtybeesAdapter: PlatformAdapter = {
  id: "thirtybees",
  displayName: "thirty bees",

  verifyWebhook(req, tenant) {
    return verifySignatureOrToken(req, tenant.webhookSecret, [
      "x-thirtybees-signature",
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
    return list.map(mapThirtyBeesOrder).filter((x): x is NormalizedOrder => x !== null);
  },

  async fetchPendingOrders(tenant, fetchImpl) {
    const base = resolveBase(tenant.credentials);
    const key = tenant.credentials.apiKey || tenant.credentials.accessToken || "";
    if (!base || !key) return [];
    const res = await fetchImpl(`${base}/orders?output_format=JSON&display=full&limit=50`, {
      headers: authHeaders(tenant.credentials),
    });
    if (!res.ok) return [];
    const json = (await res.json()) as unknown;
    const rec = asRecord(json);
    const list = Array.isArray(json)
      ? json
      : Array.isArray(rec?.orders)
        ? rec.orders
        : [];
    return list.map(mapThirtyBeesOrder).filter((x): x is NormalizedOrder => x !== null);
  },

  async writeBackTracking(tenant, order, stored, fetchImpl) {
    const base = resolveBase(tenant.credentials);
    const key = tenant.credentials.apiKey || tenant.credentials.accessToken || "";
    if (!base || !key) return false;
    const res = await fetchImpl(`${base}/orders/${encodeURIComponent(order.orderId)}?output_format=JSON`, {
      method: "PUT",
      headers: { ...authHeaders(tenant.credentials), "Content-Type": "application/json" },
      body: JSON.stringify({
        order: {
          id: order.orderId,
          shipping_number: stored.trackingNumber,
          tracking_url: stored.trackingUrl,
        },
      }),
    });
    return res.ok;
  },

  async testConnection(tenant, fetchImpl) {
    const base = resolveBase(tenant.credentials);
    const key = tenant.credentials.apiKey || tenant.credentials.accessToken || "";
    if (!base || !key) {
      return { ok: false, message: "Indtast venligst både webshop-adresse og webservice-nøgle til thirty bees." };
    }
    const res = await fetchImpl(`${base}/orders?output_format=JSON&limit=1`, {
      headers: authHeaders(tenant.credentials),
    });
    if (!res.ok) {
      return { ok: false, httpStatus: res.status, message: friendlyHttpErrorDa(res.status, "thirty bees") };
    }
    return { ok: true, httpStatus: res.status, message: "Forbindelsen til din thirty bees-webshop virker!" };
  },
};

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

function mapVirtueMartOrder(raw: unknown): NormalizedOrder | null {
  const o = asRecord(raw);
  if (!o) return null;
  const details = nested(o, ["details"]);
  const bt = nested(details, ["BT"]) ?? nested(o, ["BT", "billing"]);
  const st = nested(details, ["ST"]) ?? nested(o, ["ST", "shipping", "shipping_address"]) ?? bt ?? o;
  const orderId =
    pickString(o, ["virtuemart_order_id", "id", "order_id"]) ||
    pickString(bt, ["virtuemart_order_id"]);
  if (!orderId) return null;

  const items = Array.isArray(o.items)
    ? o.items
    : Array.isArray(o.order_items)
      ? o.order_items
      : [];
  const titles = items
    .map((i) => pickString(asRecord(i), ["order_item_name", "product_name", "name"]))
    .filter(Boolean);
  const weight = normalizeWeightKg(
    pickNumber(o, ["order_weight", "weight"]) ?? pickNumber(bt, ["order_weight"]),
  );
  const status = (pickString(o, ["order_status", "status"]) || pickString(bt, ["order_status"])).toUpperCase();

  return {
    platform: "virtuemart",
    orderId,
    orderReference:
      pickString(o, ["order_number", "virtuemart_order_id", "id"]) ||
      pickString(bt, ["order_number"]) ||
      orderId,
    shippingMethodId:
      pickString(o, ["virtuemart_shipmentmethod_id", "shipment_method_id"]) ||
      pickString(bt, ["virtuemart_shipmentmethod_id"]),
    shippingMethodName:
      pickString(o, ["shipment_name", "shipping_method", "shipmentName"]) ||
      pickString(bt, ["shipment_name"]),
    recipientName:
      pickString(st, ["name", "full_name"]) ||
      joinName(pickString(st, ["first_name", "firstname"]), pickString(st, ["last_name", "lastname"])),
    recipientPhone: pickString(st, ["phone_1", "phone_2", "phone"]) || pickString(bt, ["phone_1", "phone"]),
    recipientEmail: pickString(st, ["email"]) || pickString(bt, ["email"]) || pickString(o, ["email"]),
    recipientCompany: pickString(st, ["company"]) || pickString(bt, ["company"]),
    deliveryAddress: pickString(st, ["address_1", "address1", "address"]),
    deliveryAddress2: pickString(st, ["address_2", "address2"]),
    deliveryCity: pickString(st, ["city"]),
    deliveryPostal: pickString(st, ["zip", "postal_code", "postcode"]),
    country: pickString(st, ["country_2_code", "country_code", "country"]) || "DK",
    weightKg: weight,
    titles,
    tags: [],
    comments: [pickString(o, ["customer_note", "comment"]) || pickString(bt, ["customer_note"])].filter(Boolean),
    cancelled: status === "X" || status === "R" || status === "CANCELLED" || status === "CANCELED",
    incomplete: false,
  };
}

function resolveBase(creds: Record<string, string>): string {
  const custom = (creds.apiBaseUrl || "").replace(/\/$/, "");
  if (custom) return custom;
  const shopUrl = (creds.shopUrl || "").replace(/\/$/, "");
  return shopUrl ? `${shopUrl}/api/index.php/v1/virtuemart` : "";
}

function authHeaders(creds: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (creds.accessToken) headers.Authorization = `Bearer ${creds.accessToken}`;
  else if (creds.apiKey) headers["X-Joomla-Token"] = creds.apiKey;
  return headers;
}

export const virtuemartAdapter: PlatformAdapter = {
  id: "virtuemart",
  displayName: "VirtueMart",
  brands: ["Joomla", "VirtueMart"],

  verifyWebhook(req, tenant) {
    return verifySignatureOrToken(req, tenant.webhookSecret, [
      "x-virtuemart-signature",
      "x-joomla-signature",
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
    return list.map(mapVirtueMartOrder).filter((x): x is NormalizedOrder => x !== null);
  },

  async fetchPendingOrders(tenant, fetchImpl) {
    const base = resolveBase(tenant.credentials);
    const token = tenant.credentials.accessToken || tenant.credentials.apiKey || "";
    if (!base || !token) return [];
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
    return list.map(mapVirtueMartOrder).filter((x): x is NormalizedOrder => x !== null);
  },

  async writeBackTracking(tenant, order, stored, fetchImpl) {
    const base = resolveBase(tenant.credentials);
    const token = tenant.credentials.accessToken || tenant.credentials.apiKey || "";
    if (!base || !token) return false;
    const res = await fetchImpl(`${base}/orders/${encodeURIComponent(order.orderId)}/tracking`, {
      method: "POST",
      headers: { ...authHeaders(tenant.credentials), "Content-Type": "application/json" },
      body: JSON.stringify({
        carrier: "EMA Kurer",
        tracking_number: stored.trackingNumber,
        tracking_url: stored.trackingUrl,
        order_status: "S",
      }),
    });
    return res.ok;
  },

  async testConnection(tenant, fetchImpl) {
    const base = resolveBase(tenant.credentials);
    const token = tenant.credentials.accessToken || tenant.credentials.apiKey || "";
    if (!base || !token) {
      return { ok: false, message: "Indtast venligst både webshop-adresse og adgangsnøgle til VirtueMart." };
    }
    const res = await fetchImpl(`${base}/orders?limit=1`, {
      headers: authHeaders(tenant.credentials),
    });
    if (!res.ok) {
      return { ok: false, httpStatus: res.status, message: friendlyHttpErrorDa(res.status, "VirtueMart") };
    }
    return { ok: true, httpStatus: res.status, message: "Forbindelsen til din VirtueMart-webshop virker!" };
  },
};

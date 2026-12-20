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

function mapNopOrder(raw: unknown): NormalizedOrder | null {
  const o = asRecord(raw);
  if (!o) return null;
  const orderId = pickString(o, ["id", "Id", "order_id"]);
  if (!orderId) return null;

  const addr = nested(o, ["shipping_address", "ShippingAddress", "billing_address", "BillingAddress"]) ?? o;
  const items = Array.isArray(o.order_items)
    ? o.order_items
    : Array.isArray(o.OrderItems)
      ? o.OrderItems
      : [];
  const titles = items
    .map((i) => {
      const rec = asRecord(i);
      const prod = nested(rec, ["product", "Product"]);
      return pickString(rec, ["product_name", "ProductName", "name"]) || pickString(prod, ["name", "Name"]);
    })
    .filter(Boolean);
  const weight = normalizeWeightKg(pickNumber(o, ["order_weight", "OrderWeight", "weight", "total_weight"]));
  const status = pickString(o, ["order_status", "OrderStatus", "status"]).toLowerCase();

  return {
    platform: "nopcommerce",
    orderId,
    orderReference: pickString(o, ["custom_order_number", "CustomOrderNumber", "id", "Id"]) || orderId,
    shippingMethodId: pickString(o, ["shipping_rate_computation_method_system_name", "shipping_method_id"]),
    shippingMethodName: pickString(o, ["shipping_method", "ShippingMethod", "shipping_method_name"]),
    recipientName:
      pickString(addr, ["name", "FullName"]) ||
      joinName(
        pickString(addr, ["first_name", "FirstName"]),
        pickString(addr, ["last_name", "LastName"]),
      ),
    recipientPhone: pickString(addr, ["phone_number", "PhoneNumber", "phone"]),
    recipientEmail: pickString(addr, ["email", "Email"]) || pickString(o, ["customer_email", "CustomerEmail"]),
    recipientCompany: pickString(addr, ["company", "Company"]),
    deliveryAddress: pickString(addr, ["address1", "Address1", "address"]),
    deliveryAddress2: pickString(addr, ["address2", "Address2"]),
    deliveryCity: pickString(addr, ["city", "City"]),
    deliveryPostal: pickString(addr, ["zip_postal_code", "ZipPostalCode", "postal_code", "zip"]),
    country: pickString(addr, ["country_code", "CountryTwoLetterIsoCode", "country"]) || "DK",
    weightKg: weight,
    titles,
    tags: [],
    comments: [pickString(o, ["customer_order_comment", "note", "comment"])].filter(Boolean),
    cancelled: status === "cancelled" || status === "canceled" || status === "40",
    incomplete: false,
  };
}

function resolveBase(creds: Record<string, string>): string {
  const custom = (creds.apiBaseUrl || "").replace(/\/$/, "");
  if (custom) return custom;
  const shopUrl = (creds.shopUrl || "").replace(/\/$/, "");
  return shopUrl ? `${shopUrl}/api-backend` : "";
}

function authHeaders(creds: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (creds.accessToken) headers.Authorization = `Bearer ${creds.accessToken}`;
  else if (creds.apiKey) headers["X-Api-Key"] = creds.apiKey;
  return headers;
}

export const nopcommerceAdapter: PlatformAdapter = {
  id: "nopcommerce",
  displayName: "nopCommerce",

  verifyWebhook(req, tenant) {
    return verifySignatureOrToken(req, tenant.webhookSecret, [
      "x-nopcommerce-signature",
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
    return list.map(mapNopOrder).filter((x): x is NormalizedOrder => x !== null);
  },

  async fetchPendingOrders(tenant, fetchImpl) {
    const base = resolveBase(tenant.credentials);
    const token = tenant.credentials.accessToken || tenant.credentials.apiKey || "";
    if (!base || !token) return [];
    const res = await fetchImpl(`${base}/Order/GetAll?pageSize=50`, {
      headers: authHeaders(tenant.credentials),
    });
    if (!res.ok) return [];
    const json = (await res.json()) as unknown;
    const rec = asRecord(json);
    const list = Array.isArray(json)
      ? json
      : Array.isArray(rec?.orders)
        ? rec.orders
        : Array.isArray(rec?.items)
          ? rec.items
          : Array.isArray(rec?.Data)
            ? rec.Data
            : [];
    return list.map(mapNopOrder).filter((x): x is NormalizedOrder => x !== null);
  },

  async writeBackTracking(tenant, order, stored, fetchImpl) {
    const base = resolveBase(tenant.credentials);
    const token = tenant.credentials.accessToken || tenant.credentials.apiKey || "";
    if (!base || !token) return false;
    const res = await fetchImpl(`${base}/Order/AddShipment/${encodeURIComponent(order.orderId)}`, {
      method: "POST",
      headers: { ...authHeaders(tenant.credentials), "Content-Type": "application/json" },
      body: JSON.stringify({
        tracking_number: stored.trackingNumber,
        admin_comment: `EMA Kurer sporing: ${stored.trackingUrl ?? stored.trackingNumber}`,
        tracking_url: stored.trackingUrl,
        carrier: "EMA Kurer",
      }),
    });
    return res.ok;
  },

  async testConnection(tenant, fetchImpl) {
    const base = resolveBase(tenant.credentials);
    const token = tenant.credentials.accessToken || tenant.credentials.apiKey || "";
    if (!base || !token) {
      return { ok: false, message: "Indtast venligst både webshop-adresse og adgangsnøgle til nopCommerce." };
    }
    const res = await fetchImpl(`${base}/Order/GetAll?pageSize=1`, {
      headers: authHeaders(tenant.credentials),
    });
    if (!res.ok) {
      return { ok: false, httpStatus: res.status, message: friendlyHttpErrorDa(res.status, "nopCommerce") };
    }
    return { ok: true, httpStatus: res.status, message: "Forbindelsen til din nopCommerce-webshop virker!" };
  },
};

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

function mapDynamicWebOrder(raw: unknown): NormalizedOrder | null {
  const o = asRecord(raw);
  if (!o) return null;
  const orderId = pickString(o, ["Id", "id", "OrderId", "orderId"]);
  if (!orderId) return null;

  const shipping = nested(o, ["ShippingMethod", "shippingMethod", "Shipping"]);
  const delivery = nested(o, ["Delivery", "delivery", "DeliveryAddress", "ShippingAddress"]) ?? o;
  const lines = Array.isArray(o.OrderLines)
    ? o.OrderLines
    : Array.isArray(o.orderLines)
      ? o.orderLines
      : [];
  const titles = lines
    .map((l) => pickString(asRecord(l), ["ProductName", "productName", "Name", "name"]))
    .filter(Boolean);
  const weight = normalizeWeightKg(pickNumber(o, ["Weight", "weight", "TotalWeight", "totalWeight"]));
  const state = pickString(o, ["StateId", "StateName", "Status", "status"]).toLowerCase();
  const cancelled = o.Cancelled === true || o.cancelled === true || state.includes("cancel") || state.includes("annull");

  return {
    platform: "dynamicweb",
    orderId,
    orderReference: pickString(o, ["OrderNumber", "orderNumber", "Id", "id"]) || orderId,
    shippingMethodId: pickString(shipping, ["Id", "id"]) || pickString(o, ["ShippingMethodId", "shippingMethodId"]),
    shippingMethodName:
      pickString(shipping, ["Name", "name"]) || pickString(o, ["ShippingMethod", "shippingMethod", "ShippingMethodName"]),
    recipientName:
      pickString(delivery, ["DeliveryName", "Name", "name"]) ||
      joinName(
        pickString(delivery, ["DeliveryFirstName", "FirstName", "firstName"]),
        pickString(delivery, ["DeliverySurname", "LastName", "lastName"]),
      ) ||
      pickString(o, ["CustomerName", "customerName"]),
    recipientPhone:
      pickString(delivery, ["DeliveryPhone", "DeliveryCell", "Phone", "phone"]) ||
      pickString(o, ["CustomerPhone", "CustomerCell", "customerPhone"]),
    recipientEmail:
      pickString(delivery, ["DeliveryEmail", "Email", "email"]) ||
      pickString(o, ["CustomerEmail", "customerEmail"]),
    recipientCompany:
      pickString(delivery, ["DeliveryCompany", "Company", "company"]) ||
      pickString(o, ["CustomerCompany", "customerCompany"]),
    deliveryAddress: pickString(delivery, ["DeliveryAddress", "Address", "address", "Address1"]),
    deliveryAddress2: pickString(delivery, ["DeliveryAddress2", "Address2", "address2"]),
    deliveryCity: pickString(delivery, ["DeliveryCity", "City", "city"]),
    deliveryPostal: pickString(delivery, ["DeliveryZip", "Zip", "zip", "PostalCode", "postalCode"]),
    country: pickString(delivery, ["DeliveryCountryCode", "CountryCode", "countryCode"]) || "DK",
    weightKg: weight,
    titles,
    tags: [],
    comments: [pickString(o, ["CustomerComment", "Comment", "comment", "Note"])].filter(Boolean),
    cancelled,
    incomplete: o.Completed === false,
  };
}

function resolveBase(creds: Record<string, string>): string {
  const custom = (creds.apiBaseUrl || "").replace(/\/$/, "");
  if (custom) return custom;
  const shopUrl = (creds.shopUrl || "").replace(/\/$/, "");
  return shopUrl ? `${shopUrl}/dwapi/ecommerce` : "";
}

function authHeaders(creds: Record<string, string>): Record<string, string> {
  const token = creds.accessToken || creds.apiKey || "";
  const headers: Record<string, string> = { Accept: "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

export const dynamicwebAdapter: PlatformAdapter = {
  id: "dynamicweb",
  displayName: "DynamicWeb",
  brands: ["DynamicWeb 9", "DynamicWeb 10"],

  verifyWebhook(req, tenant) {
    return verifySignatureOrToken(req, tenant.webhookSecret, [
      "x-dynamicweb-signature",
      "x-webhook-signature",
    ]);
  },

  async parseWebhookOrders(req) {
    const body = asRecord(req.body);
    const list = Array.isArray(req.body)
      ? req.body
      : Array.isArray(body?.Orders)
        ? body.Orders
        : Array.isArray(body?.orders)
          ? body.orders
          : [body?.Order ?? body?.order ?? req.body];
    return list.map(mapDynamicWebOrder).filter((x): x is NormalizedOrder => x !== null);
  },

  async fetchPendingOrders(tenant, fetchImpl) {
    const base = resolveBase(tenant.credentials);
    const token = tenant.credentials.accessToken || tenant.credentials.apiKey || "";
    if (!base || !token) return [];
    const res = await fetchImpl(`${base}/orders?pageSize=50`, {
      headers: authHeaders(tenant.credentials),
    });
    if (!res.ok) return [];
    const json = (await res.json()) as unknown;
    const rec = asRecord(json);
    const list = Array.isArray(json)
      ? json
      : Array.isArray(rec?.Orders)
        ? rec.Orders
        : Array.isArray(rec?.Data)
          ? rec.Data
          : Array.isArray(rec?.items)
            ? rec.items
            : [];
    return list.map(mapDynamicWebOrder).filter((x): x is NormalizedOrder => x !== null);
  },

  async writeBackTracking(tenant, order, stored, fetchImpl) {
    const base = resolveBase(tenant.credentials);
    const token = tenant.credentials.accessToken || tenant.credentials.apiKey || "";
    if (!base || !token) return false;
    const res = await fetchImpl(`${base}/orders/${encodeURIComponent(order.orderId)}`, {
      method: "PATCH",
      headers: { ...authHeaders(tenant.credentials), "Content-Type": "application/json" },
      body: JSON.stringify({
        TrackAndTraceName: "EMA Kurer",
        TrackAndTraceNumber: stored.trackingNumber,
        TrackAndTraceURL: stored.trackingUrl,
      }),
    });
    return res.ok;
  },

  async testConnection(tenant, fetchImpl) {
    const base = resolveBase(tenant.credentials);
    const token = tenant.credentials.accessToken || tenant.credentials.apiKey || "";
    if (!base || !token) {
      return { ok: false, message: "Indtast venligst både webshop-adresse og adgangsnøgle til DynamicWeb." };
    }
    const res = await fetchImpl(`${base}/orders?pageSize=1`, {
      headers: authHeaders(tenant.credentials),
    });
    if (!res.ok) {
      return { ok: false, httpStatus: res.status, message: friendlyHttpErrorDa(res.status, "DynamicWeb") };
    }
    return { ok: true, httpStatus: res.status, message: "Forbindelsen til din DynamicWeb-webshop virker!" };
  },
};

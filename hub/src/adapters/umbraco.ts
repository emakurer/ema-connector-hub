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

function mapUmbracoOrder(raw: unknown): NormalizedOrder | null {
  const o = asRecord(raw);
  if (!o) return null;
  const orderId = pickString(o, ["id", "Id", "orderId", "orderNumber"]);
  if (!orderId) return null;

  const props = nested(o, ["properties", "Properties"]);
  const shipAddr = nested(o, ["shippingAddress", "ShippingAddress"]) ?? props ?? o;
  const shipInfo = nested(o, ["shippingInfo", "ShippingInfo"]);
  const custInfo = nested(o, ["customerInfo", "CustomerInfo"]);
  const statusObj = nested(o, ["orderStatus", "OrderStatus"]);
  const lines = Array.isArray(o.orderLines)
    ? o.orderLines
    : Array.isArray(o.OrderLines)
      ? o.OrderLines
      : [];
  const titles = lines.map((l) => pickString(asRecord(l), ["name", "Name", "productName"])).filter(Boolean);
  const weight = normalizeWeightKg(pickNumber(o, ["totalWeight", "weight", "weightKg"]));
  const status = (pickString(statusObj, ["alias", "name"]) || pickString(o, ["status"])).toLowerCase();
  const cancelled = o.isCancelled === true || status.includes("cancel") || status.includes("annull");

  return {
    platform: "umbraco",
    orderId,
    orderReference: pickString(o, ["orderNumber", "OrderNumber", "id"]) || orderId,
    shippingMethodId: pickString(shipInfo, ["shippingMethodId", "id"]) || pickString(o, ["shippingMethodId"]),
    shippingMethodName:
      pickString(shipInfo, ["shippingMethodName", "name"]) ||
      pickString(o, ["shippingMethodName", "shippingMethod"]),
    recipientName:
      pickString(shipAddr, ["name", "fullName"]) ||
      joinName(
        pickString(shipAddr, ["shippingFirstName", "firstName", "FirstName"]) || pickString(custInfo, ["firstName"]),
        pickString(shipAddr, ["shippingLastName", "lastName", "LastName"]) || pickString(custInfo, ["lastName"]),
      ),
    recipientPhone:
      pickString(shipAddr, ["shippingPhone", "phone", "telephone"]) || pickString(custInfo, ["phone"]),
    recipientEmail:
      pickString(custInfo, ["email", "Email"]) || pickString(shipAddr, ["shippingEmail", "email"]) || pickString(o, ["email"]),
    recipientCompany: pickString(shipAddr, ["shippingCompany", "company", "Company"]),
    deliveryAddress: pickString(shipAddr, ["shippingAddressLine1", "addressLine1", "address1", "street"]),
    deliveryAddress2: pickString(shipAddr, ["shippingAddressLine2", "addressLine2", "address2"]),
    deliveryCity: pickString(shipAddr, ["shippingCity", "city", "City"]),
    deliveryPostal: pickString(shipAddr, ["shippingZipCode", "zipCode", "postalCode", "zip"]),
    country: pickString(shipAddr, ["shippingCountryIsoCode", "countryIsoCode", "countryCode"]) || "DK",
    weightKg: weight,
    titles,
    tags: [],
    comments: [pickString(props, ["comments", "orderNote", "note"]) || pickString(o, ["comment", "note"])].filter(Boolean),
    cancelled,
    incomplete: o.isFinalized === false,
  };
}

function resolveBase(creds: Record<string, string>): string {
  const custom = (creds.apiBaseUrl || "").replace(/\/$/, "");
  if (custom) return custom;
  const shopUrl = (creds.shopUrl || "").replace(/\/$/, "");
  const storeId = creds.storeId || "default";
  return shopUrl ? `${shopUrl}/umbraco/commerce/api/v1/stores/${encodeURIComponent(storeId)}` : "";
}

function authHeaders(creds: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (creds.accessToken) headers.Authorization = `Bearer ${creds.accessToken}`;
  else if (creds.apiKey) headers["Api-Key"] = creds.apiKey;
  return headers;
}

export const umbracoAdapter: PlatformAdapter = {
  id: "umbraco",
  displayName: "Umbraco Commerce",
  brands: ["Umbraco Commerce", "Vendr"],

  verifyWebhook(req, tenant) {
    return verifySignatureOrToken(req, tenant.webhookSecret, [
      "x-umbraco-commerce-signature",
      "x-vendr-signature",
      "x-webhook-signature",
    ]);
  },

  async parseWebhookOrders(req) {
    const body = asRecord(req.body);
    const list = Array.isArray(req.body)
      ? req.body
      : Array.isArray(body?.items)
        ? body.items
        : [body?.order ?? body?.data ?? req.body];
    return list.map(mapUmbracoOrder).filter((x): x is NormalizedOrder => x !== null);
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
      : Array.isArray(rec?.items)
        ? rec.items
        : Array.isArray(rec?.orders)
          ? rec.orders
          : [];
    return list.map(mapUmbracoOrder).filter((x): x is NormalizedOrder => x !== null);
  },

  async writeBackTracking(tenant, order, stored, fetchImpl) {
    const base = resolveBase(tenant.credentials);
    const token = tenant.credentials.accessToken || tenant.credentials.apiKey || "";
    if (!base || !token) return false;
    const res = await fetchImpl(`${base}/orders/${encodeURIComponent(order.orderId)}/shipments`, {
      method: "POST",
      headers: { ...authHeaders(tenant.credentials), "Content-Type": "application/json" },
      body: JSON.stringify({
        carrier: "EMA Kurer",
        trackingNumber: stored.trackingNumber,
        trackingUrl: stored.trackingUrl,
      }),
    });
    return res.ok;
  },

  async testConnection(tenant, fetchImpl) {
    const base = resolveBase(tenant.credentials);
    const token = tenant.credentials.accessToken || tenant.credentials.apiKey || "";
    if (!base || !token) {
      return { ok: false, message: "Indtast venligst både webshop-adresse og adgangsnøgle til Umbraco Commerce." };
    }
    const res = await fetchImpl(`${base}/orders?pageSize=1`, {
      headers: authHeaders(tenant.credentials),
    });
    if (!res.ok) {
      return { ok: false, httpStatus: res.status, message: friendlyHttpErrorDa(res.status, "Umbraco Commerce") };
    }
    return { ok: true, httpStatus: res.status, message: "Forbindelsen til din Umbraco Commerce-webshop virker!" };
  },
};

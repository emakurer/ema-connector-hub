import { joinName, verifyHmacSha256, type NormalizedOrder } from "../core/index.js";
import { asRecord, getHeader, nested, pickNumber, pickString, type PlatformAdapter } from "./types.js";

function mapHostedShopOrder(raw: unknown): NormalizedOrder | null {
  const o = asRecord(raw);
  if (!o) return null;
  const orderId = pickString(o, ["id", "Id", "orderId", "orderNumber"]);
  if (!orderId) return null;

  const delivery = nested(o, ["delivery", "Delivery", "shippingAddress", "deliveryInfo"]) ?? o;
  const customer = nested(o, ["customer", "Customer", "billingAddress"]) ?? o;
  const shipping = nested(o, ["shipping", "Shipping", "deliveryMethod", "shippingMethod"]) ?? o;
  const lines = Array.isArray(o.orderLines) ? o.orderLines : Array.isArray(o.items) ? o.items : [];
  const titles = lines.map((l) => pickString(asRecord(l), ["title", "name", "productTitle", "ProductTitle"])).filter(Boolean);

  const weightGrams = pickNumber(o, ["weightGrams", "totalWeightGrams"]);
  const weightKg = pickNumber(o, ["weightKg", "weight", "Weight"]) ?? (weightGrams ? weightGrams / 1000 : null);
  const status = pickString(o, ["status", "Status", "orderStatus"]).toLowerCase();

  return {
    platform: "hostedshop",
    orderId,
    orderReference: pickString(o, ["orderNumber", "OrderNumber", "id", "Id"]) || orderId,
    shippingMethodId: pickString(shipping, ["id", "Id", "methodId", "deliveryId"]),
    shippingMethodName: pickString(shipping, ["name", "Name", "title", "Title", "shippingMethodName"]),
    recipientName:
      pickString(delivery, ["name", "Name", "fullName"]) ||
      joinName(pickString(delivery, ["firstName", "FirstName"]), pickString(delivery, ["lastName", "LastName"]), pickString(customer, ["name", "Name"])),
    recipientPhone: pickString(delivery, ["phone", "Phone", "mobile"]) || pickString(customer, ["phone", "Phone", "mobile"]),
    recipientEmail: pickString(delivery, ["email", "Email"]) || pickString(customer, ["email", "Email"]),
    recipientCompany: pickString(delivery, ["company", "Company"]),
    deliveryAddress: pickString(delivery, ["address", "Address", "address1", "street"]),
    deliveryAddress2: pickString(delivery, ["address2", "Address2", "floor"]),
    deliveryCity: pickString(delivery, ["city", "City"]),
    deliveryPostal: pickString(delivery, ["zip", "Zip", "zipCode", "postalCode", "postCode"]),
    country: pickString(delivery, ["country", "Country", "countryCode"]) || "DK",
    weightKg,
    titles,
    tags: [],
    comments: [pickString(o, ["customerComment", "comment", "note"])].filter(Boolean),
    cancelled: status.includes("cancel") || status.includes("annuller"),
    incomplete: false,
  };
}

export const hostedshopAdapter: PlatformAdapter = {
  id: "hostedshop",
  displayName: "HostedShop (Team.blue)",
  brands: ["SmartWeb", "ScanNet Webshop", "Wannafind", "DanDomain Webshop"],

  verifyWebhook(req, tenant) {
    if (!tenant.webhookSecret) return true;
    const sig = getHeader(req.headers, "x-hostedshop-signature") ?? getHeader(req.headers, "x-webhook-signature");
    return verifyHmacSha256(req.rawBody, sig, tenant.webhookSecret, "base64");
  },

  async parseWebhookOrders(req) {
    const body = asRecord(req.body);
    const list = Array.isArray(req.body)
      ? req.body
      : Array.isArray(body?.orders)
        ? body.orders
        : [body?.order ?? req.body];
    return list.map(mapHostedShopOrder).filter((x): x is NormalizedOrder => x !== null);
  },

  async fetchPendingOrders(tenant, fetchImpl) {
    const endpoint = tenant.credentials.graphqlEndpoint || "https://api.hostedshop.io/graphql";
    const token = tenant.credentials.accessToken || "";
    if (!token) return [];

    const res = await fetchImpl(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        query: `query PendingOrders { orders(first: 50) { edges { node { id orderNumber status weight customerComment shipping { id name } delivery { name firstName lastName company address address2 zip city country phone email } orderLines { productTitle } } } } }`,
      }),
    });
    if (!res.ok) return [];
    const json = (await res.json()) as { data?: { orders?: { edges?: Array<{ node?: unknown }> } } };
    const edges = json?.data?.orders?.edges ?? [];
    return edges.map((e) => mapHostedShopOrder(e.node)).filter((x): x is NormalizedOrder => x !== null);
  },

  async writeBackTracking(tenant, order, stored, fetchImpl) {
    const endpoint = tenant.credentials.graphqlEndpoint || "https://api.hostedshop.io/graphql";
    const token = tenant.credentials.accessToken || "";
    if (!token) return false;
    const res = await fetchImpl(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        query: `mutation SetTracking($id: ID!, $tracking: String!) { updateOrderTracking(id: $id, trackingNumber: $tracking) { id } }`,
        variables: { id: order.orderId, tracking: stored.trackingNumber },
      }),
    });
    return res.ok;
  },
};

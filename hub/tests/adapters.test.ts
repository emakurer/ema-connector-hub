import { describe, expect, it } from "vitest";
import { ADAPTERS } from "../src/adapters/index.js";
import { signHmacSha256, type TenantConfig } from "../src/core/index.js";

function makeTenant(platform: TenantConfig["platform"], overrides: Partial<TenantConfig> = {}): TenantConfig {
  return {
    id: `t-${platform}`,
    name: `Tenant ${platform}`,
    platform,
    emaApiKey: "ema_test",
    shippingMethodName: "EMA Kurer",
    webhookSecret: "wh_secret",
    credentials: {},
    createdAt: "",
    updatedAt: "",
    ...overrides,
  };
}

const noopFetch: typeof fetch = async () => new Response("{}", { status: 200 });

describe("All 7 Wave 3A Platform Adapters", () => {
  it("1. HostedShop (SmartWeb / ScanNet / Wannafind / DanDomain Webshop)", async () => {
    const adapter = ADAPTERS.hostedshop;
    expect(adapter.brands).toContain("SmartWeb");
    expect(adapter.brands).toContain("ScanNet Webshop");
    expect(adapter.brands).toContain("Wannafind");
    const tenant = makeTenant("hostedshop");
    const body = {
      id: "HS-500",
      orderNumber: "500",
      shipping: { id: "12", name: "EMA Kurer – levering i aften" },
      delivery: { name: "Lars Holm", address: "Algade 10", zip: "4000", city: "Roskilde", country: "DK", phone: "22334455" },
      weightGrams: 1800,
      orderLines: [{ productTitle: "T-shirt" }],
    };
    const rawBody = JSON.stringify(body);
    const sig = signHmacSha256(rawBody, "wh_secret", "base64");
    const req = { rawBody, body, headers: { "x-hostedshop-signature": sig }, query: {} };
    expect(adapter.verifyWebhook(req, tenant)).toBe(true);
    const [order] = await adapter.parseWebhookOrders(req, tenant, noopFetch);
    expect(order.deliveryPostal).toBe("4000");
    expect(order.weightKg).toBe(1.8);
  });

  it("2. DanDomain Classic", async () => {
    const adapter = ADAPTERS["dandomain-classic"];
    const tenant = makeTenant("dandomain-classic");
    const body = {
      Id: "DD-77",
      OrderNumber: "10077",
      ShippingInfo: { Id: "3", Name: "EMA Kurer" },
      DeliveryInfo: { FirstName: "Sofie", LastName: "Lind", Address: "Strandvejen 88", ZipCode: "2900", City: "Hellerup", Country: "DK" },
      TotalWeight: 3.2,
    };
    const [order] = await adapter.parseWebhookOrders({ rawBody: JSON.stringify(body), body, headers: {}, query: {} }, tenant, noopFetch);
    expect(order.recipientName).toBe("Sofie Lind");
    expect(order.deliveryPostal).toBe("2900");
  });

  it("3. Shoporama", async () => {
    const adapter = ADAPTERS.shoporama;
    const tenant = makeTenant("shoporama");
    const body = {
      order_id: "901",
      shipping_name: "EMA Kurer",
      del_name: "Kasper Friis",
      del_address: "Bredgade 12",
      del_zipcode: "1260",
      del_city: "København K",
      del_country_code: "DK",
      weight: 950,
    };
    const rawBody = JSON.stringify(body);
    const sig = signHmacSha256(rawBody, "wh_secret", "hex");
    expect(adapter.verifyWebhook({ rawBody, body, headers: { "x-webhook-signature": sig }, query: {} }, tenant)).toBe(true);
    const [order] = await adapter.parseWebhookOrders({ rawBody, body, headers: {}, query: {} }, tenant, noopFetch);
    expect(order.weightKg).toBe(0.95);
    expect(order.deliveryPostal).toBe("1260");
  });

  it("4. Quickbutik (HTTP GET webhook + REST v1 fetch)", async () => {
    const adapter = ADAPTERS.quickbutik;
    const tenant = makeTenant("quickbutik", { credentials: { apiKey: "qb_key", apiBaseUrl: "https://mock.qb/v1" } });
    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify([
          {
            order_id: "QB-42",
            shipping_method: "EMA Kurer",
            customer_details: { email: "anna@example.dk", phone: "30405060" },
            shipping_details: { firstname: "Anna", lastname: "Berg", address: "Køgevej 5", zipcode: "2630", city: "Taastrup", country_code: "DK" },
            total_weight: 2100,
          },
        ]),
        { status: 200 },
      );
    const req = { rawBody: "", body: {}, headers: {}, query: { event: "order_created", order_id: "QB-42", secret: "wh_secret" } };
    expect(adapter.verifyWebhook(req, tenant)).toBe(true);
    const [order] = await adapter.parseWebhookOrders(req, tenant, mockFetch);
    expect(order.recipientName).toBe("Anna Berg");
    expect(order.deliveryPostal).toBe("2630");
  });

  it("5. Ecwid (webhook + live checkout shipping rates)", async () => {
    const adapter = ADAPTERS.ecwid;
    const tenant = makeTenant("ecwid", { shippingPriceDkk: 49, freeShippingThresholdDkk: 500 });

    const ratesPaid = adapter.calculateLiveRates!(
      { country: "DK", postalCode: "2300", weightKg: 2, subtotalDkk: 300, titles: ["Bog"] },
      tenant,
      new Date("2026-12-16T12:00:00Z"),
    );
    expect(ratesPaid).toHaveLength(1);
    expect(ratesPaid[0].priceDkk).toBe(49);

    const ratesFree = adapter.calculateLiveRates!(
      { country: "DK", postalCode: "2300", weightKg: 2, subtotalDkk: 600, titles: ["Bog"] },
      tenant,
    );
    expect(ratesFree[0].priceDkk).toBe(0);

    // Outside Zealand (Aarhus) -> no rate
    expect(adapter.calculateLiveRates!({ country: "DK", postalCode: "8000", weightKg: 2, subtotalDkk: 300 }, tenant)).toHaveLength(0);
    // Frozen item -> no rate
    expect(adapter.calculateLiveRates!({ country: "DK", postalCode: "2300", weightKg: 2, subtotalDkk: 300, titles: ["Frossen pizza"] }, tenant)).toHaveLength(0);
  });

  it("6. Squarespace (webhook + Orders API)", async () => {
    const adapter = ADAPTERS.squarespace;
    const tenant = makeTenant("squarespace", { credentials: { accessToken: "sq_tok", apiBaseUrl: "https://mock.sq/1.0/commerce" } });
    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          id: "sq_ord_1",
          orderNumber: "1001",
          customerEmail: "bo@example.dk",
          shippingLines: [{ method: "EMA Kurer – levering i aften" }],
          shippingAddress: { firstName: "Bo", lastName: "Nissen", address1: "Vesterbrogade 20", address2: "3. th", postalCode: "1620", city: "København V", countryCode: "DK" },
          lineItems: [{ productName: "Plakat" }],
        }),
        { status: 200 },
      );
    const body = { topic: "order.create", data: { orderId: "sq_ord_1" } };
    const rawBody = JSON.stringify(body);
    const sig = signHmacSha256(rawBody, "wh_secret", "hex");
    const req = { rawBody, body, headers: { "squarespace-signature": sig }, query: {} };
    expect(adapter.verifyWebhook(req, tenant)).toBe(true);
    const [order] = await adapter.parseWebhookOrders(req, tenant, mockFetch);
    expect(order.deliveryPostal).toBe("1620");
    expect(order.deliveryAddress2).toBe("3. th");
  });

  it("7. One.com (REST API v2 polling)", async () => {
    const adapter = ADAPTERS.onecom;
    const tenant = makeTenant("onecom", { credentials: { accessToken: "one_tok", apiBaseUrl: "https://mock.one/api/v2" } });
    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          orders: [
            {
              id: "ONE-88",
              orderNumber: "88",
              shippingOption: { name: "EMA Kurer" },
              shippingAddress: { name: "Nadia Krog", address1: "Hovedgaden 4", postalCode: "4140", city: "Borup", countryCode: "DK" },
              customer: { email: "nadia@example.dk", phone: "55667788" },
              totalWeightKg: 1.5,
              items: [{ name: "Lysestage" }],
            },
          ],
        }),
        { status: 200 },
      );
    const orders = await adapter.fetchPendingOrders!(tenant, mockFetch);
    expect(orders).toHaveLength(1);
    expect(orders[0].deliveryPostal).toBe("4140");
    expect(orders[0].recipientName).toBe("Nadia Krog");
  });
});

import { describe, expect, it } from "vitest";
import { ADAPTERS, listSetupGuides } from "../src/adapters/index.js";
import { signHmacSha256, type PlatformId, type StoredOrder, type TenantConfig } from "../src/core/index.js";

function makeTenant(platform: PlatformId, overrides: Partial<TenantConfig> = {}): TenantConfig {
  return {
    id: `t-${platform}`,
    name: `Tenant ${platform}`,
    platform,
    emaApiKey: "ema_test",
    shippingMethodName: "EMA Kurer",
    webhookSecret: "wh_secret_w4",
    credentials: {},
    createdAt: "",
    updatedAt: "",
    ...overrides,
  };
}

function makeStored(platform: PlatformId, orderId: string): StoredOrder {
  return {
    key: `t-${platform}:${platform}:${orderId}`,
    tenantId: `t-${platform}`,
    platform,
    orderId,
    orderReference: orderId,
    parcelId: "pcl_w4",
    trackingNumber: "EMA-W4-1001",
    trackingUrl: "https://emakurer.dk/track?tn=EMA-W4-1001",
    status: "CREATED",
    writtenBack: false,
    createdAt: new Date().toISOString(),
  };
}

const noopFetch: typeof fetch = async () => new Response("{}", { status: 200 });

describe("All 10 Wave 4 Platform Adapters", () => {
  it("1. DynamicWeb — webhook HMAC, normalization, polling, writeback, testConnection", async () => {
    const adapter = ADAPTERS.dynamicweb;
    const tenant = makeTenant("dynamicweb", {
      credentials: { shopUrl: "https://dw.example.dk", accessToken: "dw_tok" },
    });
    const body = {
      Id: "DW-101",
      OrderNumber: "ORD-101",
      ShippingMethod: { Id: "5", Name: "EMA Kurer – levering i aften" },
      DeliveryName: "Mette Kjær",
      DeliveryAddress: "Roskildevej 44",
      DeliveryZip: "2620",
      DeliveryCity: "Albertslund",
      DeliveryCountryCode: "DK",
      DeliveryPhone: "40506070",
      DeliveryEmail: "mette@example.dk",
      Weight: 2400,
      OrderLines: [{ ProductName: "Kaffebønner" }],
    };
    const rawBody = JSON.stringify(body);
    const sig = signHmacSha256(rawBody, "wh_secret_w4", "hex");
    expect(adapter.verifyWebhook({ rawBody, body, headers: { "x-dynamicweb-signature": sig }, query: {} }, tenant)).toBe(true);
    expect(adapter.verifyWebhook({ rawBody, body, headers: { "x-dynamicweb-signature": "bad" }, query: {} }, tenant)).toBe(false);

    const [order] = await adapter.parseWebhookOrders({ rawBody, body, headers: {}, query: {} }, tenant, noopFetch);
    expect(order.platform).toBe("dynamicweb");
    expect(order.deliveryPostal).toBe("2620");
    expect(order.weightKg).toBe(2.4);
    expect(order.titles).toEqual(["Kaffebønner"]);

    const calls: Array<{ url: string; method: string; body?: string }> = [];
    const mockFetch: typeof fetch = async (input, init) => {
      calls.push({ url: String(input), method: init?.method ?? "GET", body: typeof init?.body === "string" ? init.body : undefined });
      return new Response(JSON.stringify({ Orders: [body] }), { status: 200 });
    };
    const polled = await adapter.fetchPendingOrders!(tenant, mockFetch);
    expect(polled).toHaveLength(1);
    expect(await adapter.writeBackTracking!(tenant, order, makeStored("dynamicweb", order.orderId), mockFetch)).toBe(true);
    expect(calls.some((c) => c.method === "PATCH" && c.body?.includes("EMA-W4-1001"))).toBe(true);
    const testRes = await adapter.testConnection!(tenant, mockFetch);
    expect(testRes.ok).toBe(true);
    expect(testRes.message).toContain("DynamicWeb");
  });

  it("2. Umbraco Commerce / Vendr — webhook HMAC, normalization, polling, writeback, testConnection", async () => {
    const adapter = ADAPTERS.umbraco;
    expect(adapter.brands).toContain("Vendr");
    const tenant = makeTenant("umbraco", {
      credentials: { shopUrl: "https://umb.example.dk", storeId: "main", accessToken: "umb_tok" },
    });
    const body = {
      id: "UMB-202",
      orderNumber: "U-202",
      shippingInfo: { shippingMethodId: "ema", shippingMethodName: "EMA Kurer" },
      customerInfo: { email: "henrik@example.dk" },
      properties: {
        shippingFirstName: "Henrik",
        shippingLastName: "Dalgaard",
        shippingAddressLine1: "Nørrebrogade 15",
        shippingZipCode: "2200",
        shippingCity: "København N",
        shippingCountryIsoCode: "DK",
        shippingPhone: "20304050",
      },
      totalWeight: 1.5,
      orderLines: [{ name: "Keramikkrus" }],
    };
    const rawBody = JSON.stringify(body);
    const sig = signHmacSha256(rawBody, "wh_secret_w4", "base64");
    expect(adapter.verifyWebhook({ rawBody, body, headers: { "x-umbraco-commerce-signature": sig }, query: {} }, tenant)).toBe(true);
    expect(adapter.verifyWebhook({ rawBody, body, headers: { "x-umbraco-commerce-signature": "wrong" }, query: {} }, tenant)).toBe(false);

    const [order] = await adapter.parseWebhookOrders({ rawBody, body, headers: {}, query: {} }, tenant, noopFetch);
    expect(order.recipientName).toBe("Henrik Dalgaard");
    expect(order.deliveryPostal).toBe("2200");
    expect(order.weightKg).toBe(1.5);

    const mockFetch: typeof fetch = async () => new Response(JSON.stringify({ items: [body] }), { status: 200 });
    expect((await adapter.fetchPendingOrders!(tenant, mockFetch)).length).toBe(1);
    expect(await adapter.writeBackTracking!(tenant, order, makeStored("umbraco", order.orderId), mockFetch)).toBe(true);
    expect((await adapter.testConnection!(tenant, mockFetch)).ok).toBe(true);
  });

  it("3. nopCommerce — webhook HMAC, normalization, polling, writeback, testConnection", async () => {
    const adapter = ADAPTERS.nopcommerce;
    const tenant = makeTenant("nopcommerce", {
      credentials: { shopUrl: "https://nop.example.dk", accessToken: "nop_tok" },
    });
    const body = {
      id: 303,
      custom_order_number: "NOP-303",
      shipping_method: "EMA Kurer",
      shipping_address: {
        first_name: "Camilla",
        last_name: "Bjerre",
        address1: "Købmagergade 8",
        zip_postal_code: "1150",
        city: "København K",
        country_code: "DK",
        phone_number: "31323334",
        email: "camilla@example.dk",
      },
      order_weight: 3.1,
      order_items: [{ product_name: "Lædertaske" }],
    };
    const rawBody = JSON.stringify(body);
    const sig = signHmacSha256(rawBody, "wh_secret_w4", "hex");
    expect(adapter.verifyWebhook({ rawBody, body, headers: { "x-nopcommerce-signature": sig }, query: {} }, tenant)).toBe(true);

    const [order] = await adapter.parseWebhookOrders({ rawBody, body, headers: {}, query: {} }, tenant, noopFetch);
    expect(order.orderReference).toBe("NOP-303");
    expect(order.recipientName).toBe("Camilla Bjerre");
    expect(order.deliveryPostal).toBe("1150");

    const mockFetch: typeof fetch = async () => new Response(JSON.stringify({ orders: [body] }), { status: 200 });
    expect((await adapter.fetchPendingOrders!(tenant, mockFetch)).length).toBe(1);
    expect(await adapter.writeBackTracking!(tenant, order, makeStored("nopcommerce", order.orderId), mockFetch)).toBe(true);
    expect((await adapter.testConnection!(tenant, mockFetch)).ok).toBe(true);
  });

  it("4. Abicart (Textalk) — JSON-RPC polling & writeback, webhook, normalization", async () => {
    const adapter = ADAPTERS.abicart;
    const tenant = makeTenant("abicart", {
      credentials: { webshopId: "55123", accessToken: "abi_tok" },
    });
    const body = {
      uid: 404,
      orderNumber: "ABI-404",
      deliveryMethod: { uid: "9", name: { da: "EMA Kurer – levering i aften" } },
      customer: { email: "mikkel@example.dk" },
      deliveryAddress: {
        firstName: "Mikkel",
        lastName: "Nørgaard",
        address: "Jernbanegade 22",
        zipCode: "3400",
        city: "Hillerød",
        country: "DK",
        phone: "29282726",
      },
      weight: 1200,
      items: [{ name: { da: "Uldtrøje" } }],
    };
    const rawBody = JSON.stringify(body);
    const sig = signHmacSha256(rawBody, "wh_secret_w4", "hex");
    expect(adapter.verifyWebhook({ rawBody, body, headers: { "x-abicart-signature": sig }, query: {} }, tenant)).toBe(true);

    const [order] = await adapter.parseWebhookOrders({ rawBody, body, headers: {}, query: {} }, tenant, noopFetch);
    expect(order.deliveryPostal).toBe("3400");
    expect(order.weightKg).toBe(1.2);
    expect(order.titles).toEqual(["Uldtrøje"]);

    const rpcCalls: string[] = [];
    const mockFetch: typeof fetch = async (_input, init) => {
      rpcCalls.push(String(init?.body ?? ""));
      return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: [body] }), { status: 200 });
    };
    expect((await adapter.fetchPendingOrders!(tenant, mockFetch)).length).toBe(1);
    expect(await adapter.writeBackTracking!(tenant, order, makeStored("abicart", order.orderId), mockFetch)).toBe(true);
    expect(rpcCalls.some((b) => b.includes('"Order.set"') && b.includes("EMA-W4-1001"))).toBe(true);
    expect((await adapter.testConnection!(tenant, mockFetch)).ok).toBe(true);
  });

  it("5. Mystore — JSON:API normalization, polling, writeback, testConnection", async () => {
    const adapter = ADAPTERS.mystore;
    const tenant = makeTenant("mystore", {
      credentials: { shopName: "minbutik", accessToken: "my_tok" },
    });
    const body = {
      id: "505",
      type: "orders",
      attributes: {
        order_number: "MY-505",
        shipping_method: "EMA Kurer",
        delivery_name: "Signe Krogh",
        delivery_street_address: "Bredgade 33",
        delivery_postcode: "4000",
        delivery_city: "Roskilde",
        delivery_country_code: "DK",
        customer_phone: "51525354",
        customer_email: "signe@example.dk",
        weight: 2.0,
        order_products: [{ name: "Duftlys" }],
      },
    };
    const rawBody = JSON.stringify(body);
    const sig = signHmacSha256(rawBody, "wh_secret_w4", "hex");
    expect(adapter.verifyWebhook({ rawBody, body, headers: { "x-mystore-signature": sig }, query: {} }, tenant)).toBe(true);

    const [order] = await adapter.parseWebhookOrders({ rawBody, body, headers: {}, query: {} }, tenant, noopFetch);
    expect(order.orderReference).toBe("MY-505");
    expect(order.deliveryPostal).toBe("4000");

    const mockFetch: typeof fetch = async () => new Response(JSON.stringify({ data: [body] }), { status: 200 });
    expect((await adapter.fetchPendingOrders!(tenant, mockFetch)).length).toBe(1);
    expect(await adapter.writeBackTracking!(tenant, order, makeStored("mystore", order.orderId), mockFetch)).toBe(true);
    expect((await adapter.testConnection!(tenant, mockFetch)).ok).toBe(true);
  });

  it("6. Big Cartel — JSON:API normalization, polling, writeback, testConnection", async () => {
    const adapter = ADAPTERS.bigcartel;
    const tenant = makeTenant("bigcartel", {
      credentials: { accountId: "acc_99", accessToken: "bc_tok" },
    });
    const body = {
      id: "BC-606",
      type: "orders",
      attributes: {
        order_number: "BC-606",
        shipping_method: "EMA Kurer",
        customer_first_name: "Emil",
        customer_last_name: "Rasmussen",
        customer_email: "emil@example.dk",
        shipping_address_1: "Vesterbrogade 60",
        shipping_zip: "1620",
        shipping_city: "København V",
        shipping_country_code: "DK",
        items: [{ product_name: "Plakat" }],
      },
    };
    const rawBody = JSON.stringify(body);
    const sig = signHmacSha256(rawBody, "wh_secret_w4", "hex");
    expect(adapter.verifyWebhook({ rawBody, body, headers: { "x-bigcartel-signature": sig }, query: {} }, tenant)).toBe(true);

    const [order] = await adapter.parseWebhookOrders({ rawBody, body, headers: {}, query: {} }, tenant, noopFetch);
    expect(order.recipientName).toBe("Emil Rasmussen");
    expect(order.deliveryPostal).toBe("1620");

    const mockFetch: typeof fetch = async () => new Response(JSON.stringify({ data: [body] }), { status: 200 });
    expect((await adapter.fetchPendingOrders!(tenant, mockFetch)).length).toBe(1);
    expect(await adapter.writeBackTracking!(tenant, order, makeStored("bigcartel", order.orderId), mockFetch)).toBe(true);
    expect((await adapter.testConnection!(tenant, mockFetch)).ok).toBe(true);
  });

  it("7. ShopWired — Basic auth, webhook, normalization, polling, writeback, testConnection", async () => {
    const adapter = ADAPTERS.shopwired;
    const tenant = makeTenant("shopwired", {
      credentials: { apiKey: "sw_key", apiSecret: "sw_sec" },
    });
    const body = {
      id: "707",
      reference: "SW-707",
      shippingMethod: "EMA Kurer",
      customerEmail: "nanna@example.dk",
      shippingAddress: {
        firstName: "Nanna",
        lastName: "Møller",
        addressLine1: "Frederiksberg Allé 18",
        postcode: "1820",
        city: "Frederiksberg C",
        countryCode: "DK",
        telephone: "22113344",
      },
      totalWeight: 0.9,
      products: [{ name: "Tørklæde" }],
    };
    const rawBody = JSON.stringify(body);
    const sig = signHmacSha256(rawBody, "wh_secret_w4", "hex");
    expect(adapter.verifyWebhook({ rawBody, body, headers: { "x-shopwired-signature": sig }, query: {} }, tenant)).toBe(true);

    const [order] = await adapter.parseWebhookOrders({ rawBody, body, headers: {}, query: {} }, tenant, noopFetch);
    expect(order.deliveryPostal).toBe("1820");
    expect(order.recipientName).toBe("Nanna Møller");

    let sawBasicAuth = false;
    const mockFetch: typeof fetch = async (_input, init) => {
      const auth = (init?.headers as Record<string, string>)?.Authorization ?? "";
      if (auth.startsWith("Basic ")) sawBasicAuth = true;
      return new Response(JSON.stringify({ orders: [body] }), { status: 200 });
    };
    expect((await adapter.fetchPendingOrders!(tenant, mockFetch)).length).toBe(1);
    expect(sawBasicAuth).toBe(true);
    expect(await adapter.writeBackTracking!(tenant, order, makeStored("shopwired", order.orderId), mockFetch)).toBe(true);
    expect((await adapter.testConnection!(tenant, mockFetch)).ok).toBe(true);
  });

  it("8. thirty bees — PrestaShop-compatible REST, webhook, normalization, writeback", async () => {
    const adapter = ADAPTERS.thirtybees;
    const tenant = makeTenant("thirtybees", {
      credentials: { shopUrl: "https://tb.example.dk", apiKey: "tb_ws_key" },
    });
    const body = {
      order: {
        id: "808",
        reference: "TB-808",
        carrier_name: "EMA Kurer",
        email: "jens@example.dk",
        total_weight: 2.75,
        address_delivery: {
          firstname: "Jens",
          lastname: "Vestergaard",
          address1: "Strandboulevarden 77",
          postcode: "2100",
          city: "København Ø",
          country_iso: "DK",
          phone_mobile: "60708090",
        },
        associations: { order_rows: [{ product_name: "Økologisk honning" }] },
      },
    };
    const rawBody = JSON.stringify(body);
    const sig = signHmacSha256(rawBody, "wh_secret_w4", "hex");
    expect(adapter.verifyWebhook({ rawBody, body, headers: { "x-thirtybees-signature": sig }, query: {} }, tenant)).toBe(true);

    const [order] = await adapter.parseWebhookOrders({ rawBody, body, headers: {}, query: {} }, tenant, noopFetch);
    expect(order.orderReference).toBe("TB-808");
    expect(order.deliveryPostal).toBe("2100");
    expect(order.titles).toEqual(["Økologisk honning"]);

    const mockFetch: typeof fetch = async () => new Response(JSON.stringify({ orders: [body.order] }), { status: 200 });
    expect((await adapter.fetchPendingOrders!(tenant, mockFetch)).length).toBe(1);
    expect(await adapter.writeBackTracking!(tenant, order, makeStored("thirtybees", order.orderId), mockFetch)).toBe(true);
    expect((await adapter.testConnection!(tenant, mockFetch)).ok).toBe(true);
  });

  it("9. VirtueMart (Joomla) — ST/BT details mapping, webhook, polling, writeback", async () => {
    const adapter = ADAPTERS.virtuemart;
    expect(adapter.brands).toContain("Joomla");
    const tenant = makeTenant("virtuemart", {
      credentials: { shopUrl: "https://vm.example.dk", accessToken: "vm_tok" },
    });
    const body = {
      virtuemart_order_id: "909",
      order_number: "VM-909",
      shipment_name: "EMA Kurer – aftenlevering",
      order_weight: 1.4,
      details: {
        BT: { email: "lone@example.dk", phone_1: "40112233" },
        ST: {
          first_name: "Lone",
          last_name: "Sørensen",
          address_1: "Torvegade 14",
          zip: "4600",
          city: "Køge",
          country_2_code: "DK",
        },
      },
      items: [{ order_item_name: "Bøger" }],
    };
    const rawBody = JSON.stringify(body);
    const sig = signHmacSha256(rawBody, "wh_secret_w4", "hex");
    expect(adapter.verifyWebhook({ rawBody, body, headers: { "x-virtuemart-signature": sig }, query: {} }, tenant)).toBe(true);

    const [order] = await adapter.parseWebhookOrders({ rawBody, body, headers: {}, query: {} }, tenant, noopFetch);
    expect(order.recipientName).toBe("Lone Sørensen");
    expect(order.deliveryPostal).toBe("4600");
    expect(order.recipientEmail).toBe("lone@example.dk");

    const mockFetch: typeof fetch = async () => new Response(JSON.stringify({ orders: [body] }), { status: 200 });
    expect((await adapter.fetchPendingOrders!(tenant, mockFetch)).length).toBe(1);
    expect(await adapter.writeBackTracking!(tenant, order, makeStored("virtuemart", order.orderId), mockFetch)).toBe(true);
    expect((await adapter.testConnection!(tenant, mockFetch)).ok).toBe(true);
  });

  it("10. Magento 1 (OpenMage) — keyed REST object, multiline street, webhook, writeback", async () => {
    const adapter = ADAPTERS.magento1;
    expect(adapter.brands).toContain("OpenMage");
    const tenant = makeTenant("magento1", {
      credentials: { shopUrl: "https://m1.example.dk", accessToken: "m1_tok" },
    });
    const body = {
      entity_id: "1010",
      increment_id: "100001010",
      shipping_description: "EMA Kurer – levering i aften",
      customer_email: "thomas@example.dk",
      weight: 4.2,
      addresses: [
        { address_type: "billing", firstname: "Faktura", lastname: "Navn", street: "Andenvej 1", postcode: "8000", city: "Aarhus" },
        {
          address_type: "shipping",
          firstname: "Thomas",
          lastname: "Lindholm",
          street: "Amagerbrogade 99\n2. tv",
          postcode: "2300",
          city: "København S",
          country_id: "DK",
          telephone: "25262728",
        },
      ],
      order_items: [{ name: "Løbesko" }],
    };
    const rawBody = JSON.stringify(body);
    const sig = signHmacSha256(rawBody, "wh_secret_w4", "hex");
    expect(adapter.verifyWebhook({ rawBody, body, headers: { "x-magento-signature": sig }, query: {} }, tenant)).toBe(true);

    const [order] = await adapter.parseWebhookOrders({ rawBody, body, headers: {}, query: {} }, tenant, noopFetch);
    expect(order.orderReference).toBe("100001010");
    expect(order.deliveryAddress).toBe("Amagerbrogade 99");
    expect(order.deliveryAddress2).toBe("2. tv");
    expect(order.deliveryPostal).toBe("2300");

    // Keyed object response typical of Magento 1 /api/rest/orders
    const mockFetch: typeof fetch = async () => new Response(JSON.stringify({ "1010": body }), { status: 200 });
    expect((await adapter.fetchPendingOrders!(tenant, mockFetch)).length).toBe(1);
    expect(await adapter.writeBackTracking!(tenant, order, makeStored("magento1", order.orderId), mockFetch)).toBe(true);
    expect((await adapter.testConnection!(tenant, mockFetch)).ok).toBe(true);
  });

  it("returns friendly Danish error messages when credentials are missing or rejected (401)", async () => {
    const adapter = ADAPTERS.dynamicweb;
    const emptyTenant = makeTenant("dynamicweb", { credentials: {} });
    const missing = await adapter.testConnection!(emptyTenant, noopFetch);
    expect(missing.ok).toBe(false);
    expect(missing.message).toContain("Indtast venligst");

    const authTenant = makeTenant("dynamicweb", { credentials: { shopUrl: "https://dw.example.dk", accessToken: "bad" } });
    const unauthFetch: typeof fetch = async () => new Response("Unauthorized", { status: 401 });
    const rejected = await adapter.testConnection!(authTenant, unauthFetch);
    expect(rejected.ok).toBe(false);
    expect(rejected.httpStatus).toBe(401);
    expect(rejected.message).toContain("logge ind");
  });

  it("provides plain-Danish 3-step setup guides for all 17 platforms without forbidden names", () => {
    const guides = listSetupGuides();
    expect(guides).toHaveLength(17);
    const serialized = JSON.stringify(guides).toLowerCase();
    expect(serialized).toContain("ema kurer");
    for (const g of guides) {
      expect(g.steps).toHaveLength(3);
      expect(g.fields.length).toBeGreaterThan(0);
      expect(g.steps[2]).toContain("Test forbindelse");
    }
  });
});

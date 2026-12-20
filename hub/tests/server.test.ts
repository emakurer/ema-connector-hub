import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { createJsonOrderStore, createJsonTenantStore, signHmacSha256 } from "../src/core/index.js";
import { createHubApp } from "../src/server.js";

let server: Server;
let baseUrl: string;
const emaCalls: Array<{ url: string; method: string }> = [];

beforeAll(async () => {
  const mockFetch: typeof fetch = async (input, init) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    emaCalls.push({ url, method });
    if (url.includes("/api/v1/parcels") && method === "POST") {
      return new Response(
        JSON.stringify({
          parcel: { id: "pcl_99", trackingNumber: "EMA-HUB-99", status: "CREATED", trackingUrl: "https://emakurer.dk/track?tn=EMA-HUB-99" },
        }),
        { status: 201 },
      );
    }
    if (url.includes("/label.pdf")) {
      return new Response("%PDF-1.4 hub-label", { status: 200, headers: { "content-type": "application/pdf" } });
    }
    if (url.includes("mock.one/api/v2/orders")) {
      return new Response(
        JSON.stringify({
          orders: [
            {
              id: "ONE-1",
              orderNumber: "1",
              shippingOption: { name: "EMA Kurer" },
              shippingAddress: { name: "Per Bak", address1: "Gammel Kongevej 1", postalCode: "1610", city: "København V", countryCode: "DK" },
            },
          ],
        }),
        { status: 200 },
      );
    }
    if (url.includes("dw.mock.dk/dwapi/ecommerce/orders") && method === "GET") {
      return new Response(
        JSON.stringify({
          Orders: [
            {
              Id: "DW-SYNC-1",
              OrderNumber: "DW-1001",
              ShippingMethod: { Name: "EMA Kurer" },
              DeliveryName: "Hanne Bruun",
              DeliveryAddress: "Hovedgaden 12",
              DeliveryZip: "2630",
              DeliveryCity: "Taastrup",
              DeliveryCountryCode: "DK",
              Weight: 1.5,
            },
          ],
        }),
        { status: 200 },
      );
    }
    if (url.includes("dw.mock.dk/dwapi/ecommerce/orders/") && method === "PATCH") {
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }
    return new Response("{}", { status: 200 });
  };

  const app = createHubApp({
    tenantStore: createJsonTenantStore(null),
    orderStore: createJsonOrderStore(null),
    adminToken: "admin_tok",
    emaBaseUrl: "https://api.emakurer.dk",
    fetchImpl: mockFetch,
  });

  await new Promise<void>((resolve) => {
    server = app.listen(0, "127.0.0.1", () => {
      const addr = server.address() as AddressInfo;
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

describe("EMA Universal Connector Hub HTTP Server", () => {
  it("exposes /health with all 17 platforms (Wave 3A + Wave 4)", async () => {
    const res = await fetch(`${baseUrl}/health`);
    expect(res.status).toBe(200);
    const json = (await res.json()) as { ok: boolean; platforms: Array<{ id: string }> };
    expect(json.ok).toBe(true);
    expect(json.platforms.map((p) => p.id)).toEqual([
      "hostedshop",
      "dandomain-classic",
      "shoporama",
      "quickbutik",
      "ecwid",
      "squarespace",
      "onecom",
      "dynamicweb",
      "umbraco",
      "nopcommerce",
      "abicart",
      "mystore",
      "bigcartel",
      "shopwired",
      "thirtybees",
      "virtuemart",
      "magento1",
    ]);
  });

  it("serves Danish setup UI (/setup) and /platforms setup guides", async () => {
    const uiRes = await fetch(`${baseUrl}/setup`);
    expect(uiRes.status).toBe(200);
    const html = await uiRes.text();
    expect(html).toContain("Tilslut din webshop på 3 enkle trin");
    expect(html).toContain("Test forbindelse");
    expect(html).toContain("kontakt@emakurer.dk");
    expect(html).toContain("emakurer.dk");

    const platRes = await fetch(`${baseUrl}/platforms`);
    expect(platRes.status).toBe(200);
    const platJson = (await platRes.json()) as { ok: boolean; platforms: Array<{ id: string; steps: string[] }> };
    expect(platJson.ok).toBe(true);
    expect(platJson.platforms).toHaveLength(17);
  });

  it("manages multi-tenant configs, processes signed webhooks, serves Ecwid live rates, polling sync, connection tests, and PDF labels", async () => {
    // Unauthorized tenant create rejected with friendly Danish message
    const unauth = await fetch(`${baseUrl}/tenants`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    expect(unauth.status).toBe(401);
    const unauthJson = (await unauth.json()) as { message: string };
    expect(unauthJson.message).toContain("opsætningskode");

    // Create Shoporama, Ecwid, One.com and DynamicWeb tenants
    for (const t of [
      { id: "sh1", name: "Min Shoporama", platform: "shoporama", emaApiKey: "ema_k1", webhookSecret: "sec1", shippingMethodName: "EMA Kurer" },
      { id: "ec1", name: "Min Ecwid", platform: "ecwid", emaApiKey: "ema_k2", shippingPriceDkk: 45, freeShippingThresholdDkk: 400 },
      { id: "one1", name: "Min One.com", platform: "onecom", emaApiKey: "ema_k3", shippingMethodName: "EMA Kurer", credentials: { accessToken: "t", apiBaseUrl: "https://mock.one/api/v2" } },
      { id: "dw1", name: "Min DynamicWeb", platform: "dynamicweb", emaApiKey: "ema_k4", webhookSecret: "dw_sec", shippingMethodName: "EMA Kurer", credentials: { shopUrl: "https://dw.mock.dk", accessToken: "dw_t" } },
    ]) {
      const r = await fetch(`${baseUrl}/tenants`, {
        method: "POST",
        headers: { Authorization: "Bearer admin_tok", "Content-Type": "application/json" },
        body: JSON.stringify(t),
      });
      expect(r.status).toBe(201);
    }

    // Signed Shoporama webhook creates parcel + duplicate is idempotent
    const whBody = JSON.stringify({
      order_id: "SH-55",
      shipping_name: "EMA Kurer",
      del_name: "Ida Holm",
      del_address: "Østerbrogade 100",
      del_zipcode: "2100",
      del_city: "København Ø",
      del_country_code: "DK",
    });
    const sig = signHmacSha256(whBody, "sec1", "hex");
    const wh1 = await fetch(`${baseUrl}/webhooks/shoporama/sh1`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-webhook-signature": sig },
      body: whBody,
    });
    expect(wh1.status).toBe(200);
    const wh1Json = (await wh1.json()) as { results: Array<{ status: string }> };
    expect(wh1Json.results[0].status).toBe("created");

    const wh2 = await fetch(`${baseUrl}/webhooks/shoporama/sh1`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-webhook-signature": sig },
      body: whBody,
    });
    const wh2Json = (await wh2.json()) as { results: Array<{ status: string }> };
    expect(wh2Json.results[0].status).toBe("duplicate");

    // Wave 4 DynamicWeb polling sync + tracking writeback + connection test
    const dwTestRes = await fetch(`${baseUrl}/tenants/dw1/test`, {
      method: "POST",
      headers: { Authorization: "Bearer admin_tok" },
    });
    expect(dwTestRes.status).toBe(200);
    const dwTestJson = (await dwTestRes.json()) as { ok: boolean; message: string };
    expect(dwTestJson.ok).toBe(true);
    expect(dwTestJson.message).toContain("DynamicWeb");

    const preSaveTest = await fetch(`${baseUrl}/test-connection`, {
      method: "POST",
      headers: { Authorization: "Bearer admin_tok", "Content-Type": "application/json" },
      body: JSON.stringify({ platform: "dynamicweb", credentials: { shopUrl: "https://dw.mock.dk", accessToken: "dw_t" } }),
    });
    expect(preSaveTest.status).toBe(200);

    const dwSyncRes = await fetch(`${baseUrl}/sync/dw1`, {
      method: "POST",
      headers: { Authorization: "Bearer admin_tok" },
    });
    expect(dwSyncRes.status).toBe(200);
    const dwSyncJson = (await dwSyncRes.json()) as { fetched: number; results: Array<{ status: string; order?: { writtenBack: boolean } }> };
    expect(dwSyncJson.fetched).toBe(1);
    expect(dwSyncJson.results[0].status).toBe("created");
    expect(dwSyncJson.results[0].order?.writtenBack).toBe(true);

    // Ecwid live checkout rate
    const rateRes = await fetch(`${baseUrl}/rates/ecwid/ec1`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cart: { subtotal: 250, shippingPerson: { countryCode: "DK", postalCode: "2100" }, items: [{ name: "Vase", weight: 1.2, quantity: 1 }] } }),
    });
    expect(rateRes.status).toBe(200);
    const rateJson = (await rateRes.json()) as { options: Array<{ rate: number }> };
    expect(rateJson.options[0].rate).toBe(45);

    // One.com polling sync
    const syncRes = await fetch(`${baseUrl}/sync/one1`, {
      method: "POST",
      headers: { Authorization: "Bearer admin_tok" },
    });
    expect(syncRes.status).toBe(200);
    const syncJson = (await syncRes.json()) as { fetched: number; results: Array<{ status: string }> };
    expect(syncJson.fetched).toBe(1);
    expect(syncJson.results[0].status).toBe("created");

    // PDF label proxy
    const lblRes = await fetch(`${baseUrl}/labels/sh1/EMA-HUB-99.pdf`, {
      headers: { Authorization: "Bearer admin_tok" },
    });
    expect(lblRes.status).toBe(200);
    expect(await lblRes.text()).toContain("%PDF-1.4");
  });
});

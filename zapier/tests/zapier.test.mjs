import { describe, expect, it } from "vitest";
import app from "../index.js";

describe("EMA Kurer Zapier App", () => {
  it("exports valid Zapier app schema with auth, triggers, searches and creates", () => {
    expect(app.authentication.type).toBe("custom");
    expect(app.creates.create_shipment).toBeDefined();
    expect(app.creates.cancel_shipment).toBeDefined();
    expect(app.searches.track_shipment).toBeDefined();
    expect(app.searches.get_label).toBeDefined();
    expect(app.triggers.parcel_status).toBeDefined();
  });

  it("tests auth against GET /api/v1/health with X-EMA-API-Key", async () => {
    let seen = null;
    const z = {
      request: async (req) => {
        seen = req;
        return { status: 200, json: { ok: true, test: true } };
      },
    };
    const res = await app.authentication.test(z, { authData: { apiKey: "ema_zap_key" } });
    expect(seen.url).toBe("https://api.emakurer.dk/api/v1/health");
    expect(seen.headers["X-EMA-API-Key"]).toBe("ema_zap_key");
    expect(res.ok).toBe(true);
  });

  it("runs create_shipment, get_label, track_shipment, cancel_shipment and parcel_status trigger", async () => {
    const mockZ = (reply) => ({
      request: async (req) => {
        if (typeof reply === "function") return reply(req);
        return reply;
      },
    });
    const authData = { apiKey: "ema_zap_key" };

    // Create shipment
    const created = await app.creates.create_shipment.operation.perform(
      mockZ((req) => {
        expect(req.url).toBe("https://api.emakurer.dk/api/v1/parcels");
        expect(req.method).toBe("POST");
        expect(req.body.serviceType).toBe("SAME_DAY_EVENING");
        return {
          status: 201,
          json: { parcel: { id: "pcl_z1", trackingNumber: "EMA-ZAP-1", status: "CREATED", trackingUrl: "https://emakurer.dk/track?tn=EMA-ZAP-1" } },
        };
      }),
      {
        authData,
        inputData: {
          orderReference: "ZAP-100",
          recipientName: "Mads Krogh",
          deliveryAddress: "Amagerbrogade 15",
          deliveryAddress2: "1. sal",
          deliveryPostal: "2300",
          deliveryCity: "København S",
          weightKg: 2,
        },
      },
    );
    expect(created.trackingNumber).toBe("EMA-ZAP-1");
    expect(created.labelPdfUrl).toBe("https://api.emakurer.dk/api/v1/parcels/EMA-ZAP-1/label.pdf");

    // Get label PDF
    const labels = await app.searches.get_label.operation.perform(
      mockZ((req) => {
        expect(req.url).toBe("https://api.emakurer.dk/api/v1/parcels/EMA-ZAP-1/label.pdf");
        return { status: 200, buffer: async () => Buffer.from("%PDF-1.4 zap") };
      }),
      { authData, inputData: { trackingNumber: "EMA-ZAP-1", format: "pdf" } },
    );
    expect(labels).toHaveLength(1);
    expect(Buffer.from(labels[0].contentBase64, "base64").toString("utf8")).toBe("%PDF-1.4 zap");

    // Track shipment
    const tracked = await app.searches.track_shipment.operation.perform(
      mockZ({ status: 200, json: { id: "pcl_z1", trackingNumber: "EMA-ZAP-1", status: "OUT_FOR_DELIVERY", events: [{ code: "PICKED_UP" }] } }),
      { authData, inputData: { trackingNumber: "EMA-ZAP-1" } },
    );
    expect(tracked[0].status).toBe("OUT_FOR_DELIVERY");

    // Cancel shipment
    const cancelled = await app.creates.cancel_shipment.operation.perform(
      mockZ({ status: 200, json: { ok: true } }),
      { authData, inputData: { trackingNumber: "EMA-ZAP-1" } },
    );
    expect(cancelled.cancelled).toBe(true);

    // Parcel status trigger
    const events = await app.triggers.parcel_status.operation.perform(
      mockZ({ status: 200, json: { parcels: [{ id: "pcl_z1", trackingNumber: "EMA-ZAP-1", status: "DELIVERED" }] } }),
      { authData, inputData: { orderReference: "ZAP-100" } },
    );
    expect(events[0].id).toBe("pcl_z1:DELIVERED");
  });
});

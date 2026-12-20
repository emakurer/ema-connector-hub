const { baseUrl } = require("../authentication");

const perform = async (z, bundle) => {
  const orderReference = String(bundle.inputData.orderReference || "").trim();
  const qs = orderReference ? `?orderReference=${encodeURIComponent(orderReference)}` : "";
  const response = await z.request({
    url: `${baseUrl(bundle)}/api/v1/parcels${qs}`,
    method: "GET",
    headers: { Accept: "application/json" },
  });
  const data = response.json || response.data || {};
  const list = Array.isArray(data.parcels) ? data.parcels : [];
  return list.map((p) => ({
    id: `${p.id || p.trackingNumber}:${p.status}`,
    parcelId: p.id,
    trackingNumber: p.trackingNumber,
    status: p.status,
    trackingUrl: p.trackingUrl || null,
  }));
};

module.exports = {
  key: "parcel_status",
  noun: "Parcel Status",
  display: {
    label: "Parcel Status Updated",
    description: "Triggers when an EMA Kurer parcel is created or changes status for an order number.",,
  },
  operation: {
    inputFields: [{ key: "orderReference", label: "Ordrenummer", type: "string", required: true }],
    perform,
    sample: {
      id: "pcl_123:DELIVERED",
      parcelId: "pcl_123",
      trackingNumber: "EMA-2026-000123",
      status: "DELIVERED",
      trackingUrl: "https://emakurer.dk/track?tn=EMA-2026-000123",
    },
  },
};

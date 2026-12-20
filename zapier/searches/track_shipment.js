const { baseUrl } = require("../authentication");

const perform = async (z, bundle) => {
  const tn = String(bundle.inputData.trackingNumber || "").trim();
  const response = await z.request({
    url: `${baseUrl(bundle)}/api/v1/parcels/${encodeURIComponent(tn)}`,
    method: "GET",
    headers: { Accept: "application/json" },
  });
  const data = response.json || response.data;
  if (!data) return [];
  return [
    {
      id: data.id || tn,
      trackingNumber: data.trackingNumber || tn,
      status: data.status || "UNKNOWN",
      events: Array.isArray(data.events) ? data.events : [],
    },
  ];
};

module.exports = {
  key: "track_shipment",
  noun: "Shipment",
  display: {
    label: "Track Shipment",
    description: "Henter aktuel status og event-tidslinje for en EMA Kurer-pakke.",
  },
  operation: {
    inputFields: [{ key: "trackingNumber", label: "Trackingnummer", type: "string", required: true }],
    perform,
    sample: { id: "pcl_123", trackingNumber: "EMA-2026-000123", status: "OUT_FOR_DELIVERY", events: [] },
  },
};

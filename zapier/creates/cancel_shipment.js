const { baseUrl } = require("../authentication");

const perform = async (z, bundle) => {
  const tn = String(bundle.inputData.trackingNumber || "").trim();
  const response = await z.request({
    url: `${baseUrl(bundle)}/api/v1/parcels/${encodeURIComponent(tn)}/cancel`,
    method: "POST",
    headers: { Accept: "application/json" },
  });
  return {
    id: tn,
    trackingNumber: tn,
    cancelled: response.status >= 200 && response.status < 300,
    status: response.status,
  };
};

module.exports = {
  key: "cancel_shipment",
  noun: "Shipment",
  display: {
    label: "Cancel Shipment",
    description: "Annullerer en EMA Kurer-forsendelse før afhentning.",
  },
  operation: {
    inputFields: [{ key: "trackingNumber", label: "Trackingnummer", type: "string", required: true }],
    perform,
    sample: { id: "EMA-2026-000123", trackingNumber: "EMA-2026-000123", cancelled: true, status: 200 },
  },
};

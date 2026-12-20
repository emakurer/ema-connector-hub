const { baseUrl } = require("../authentication");

const perform = async (z, bundle) => {
  const d = bundle.inputData;
  const payload = {
    orderReference: String(d.orderReference || "").trim(),
    recipientName: String(d.recipientName || "").trim(),
    deliveryAddress: String(d.deliveryAddress || "").trim(),
    deliveryCity: String(d.deliveryCity || "").trim(),
    deliveryPostal: String(d.deliveryPostal || "").trim(),
    serviceType: d.serviceType || "SAME_DAY_EVENING",
    source: "api_v1",
  };
  if (d.deliveryAddress2) payload.deliveryAddress2 = String(d.deliveryAddress2).trim();
  if (d.careOf) payload.careOf = String(d.careOf).trim();
  if (d.recipientCompany) payload.recipientCompany = String(d.recipientCompany).trim();
  if (d.recipientPhone) payload.recipientPhone = String(d.recipientPhone).trim();
  if (d.recipientEmail) payload.recipientEmail = String(d.recipientEmail).trim();
  if (d.weightKg !== undefined && d.weightKg !== "" && Number(d.weightKg) > 0) {
    payload.weightKg = Number(d.weightKg);
  }

  const response = await z.request({
    url: `${baseUrl(bundle)}/api/v1/parcels`,
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: payload,
  });

  const data = response.json || response.data || {};
  const parcel = data.parcel || data;
  return {
    id: parcel.id,
    trackingNumber: parcel.trackingNumber,
    status: parcel.status,
    trackingUrl: parcel.trackingUrl || `https://emakurer.dk/track?tn=${encodeURIComponent(parcel.trackingNumber || "")}`,
    labelPdfUrl: `${baseUrl(bundle)}/api/v1/parcels/${encodeURIComponent(parcel.trackingNumber || "")}/label.pdf`,
    labelZplUrl: `${baseUrl(bundle)}/api/v1/parcels/${encodeURIComponent(parcel.trackingNumber || "")}/label.zpl`,
    duplicate: Boolean(data.duplicate),
  };
};

module.exports = {
  key: "create_shipment",
  noun: "Shipment",
  display: {
    label: "Create Shipment",
    description: "Opretter en EMA Kurer aftenlevering-pakke på Sjælland (tørre pakker, maks. 11 kg).",
  },
  operation: {
    inputFields: [
      { key: "orderReference", label: "Ordrenummer", type: "string", required: true },
      { key: "recipientName", label: "Modtagernavn", type: "string", required: true },
      { key: "deliveryAddress", label: "Leveringsadresse", type: "string", required: true },
      { key: "deliveryAddress2", label: "Etage / dør (valgfri)", type: "string", required: false },
      { key: "careOf", label: "c/o (valgfri)", type: "string", required: false },
      { key: "recipientCompany", label: "Firma (valgfri)", type: "string", required: false },
      { key: "deliveryPostal", label: "Postnummer (Sjælland)", type: "string", required: true },
      { key: "deliveryCity", label: "By", type: "string", required: true },
      { key: "recipientPhone", label: "Telefon", type: "string", required: false },
      { key: "recipientEmail", label: "E-mail", type: "string", required: false },
      { key: "weightKg", label: "Vægt i kg (maks. 11)", type: "number", required: false },
      {
        key: "serviceType",
        label: "Servicetype",
        type: "string",
        required: false,
        default: "SAME_DAY_EVENING",
        choices: { SAME_DAY_EVENING: "Aftenlevering (18:15–22:30)", NEXT_DAY: "Næste hverdag", EXPRESS: "Express" },
      },
    ],
    perform,
    sample: {
      id: "pcl_123",
      trackingNumber: "EMA-2026-000123",
      status: "CREATED",
      trackingUrl: "https://emakurer.dk/track?tn=EMA-2026-000123",
      labelPdfUrl: "https://api.emakurer.dk/api/v1/parcels/EMA-2026-000123/label.pdf",
      labelZplUrl: "https://api.emakurer.dk/api/v1/parcels/EMA-2026-000123/label.zpl",
      duplicate: false,
    },
  },
};

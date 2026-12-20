const { baseUrl } = require("../authentication");

const perform = async (z, bundle) => {
  const tn = String(bundle.inputData.trackingNumber || "").trim();
  const format = bundle.inputData.format === "zpl" ? "zpl" : "pdf";
  const url = `${baseUrl(bundle)}/api/v1/parcels/${encodeURIComponent(tn)}/label.${format}`;
  const response = await z.request({
    url,
    method: "GET",
    raw: true,
    headers: { Accept: format === "pdf" ? "application/pdf" : "text/plain" },
  });
  const buf = typeof response.buffer === "function" ? await response.buffer() : Buffer.from(response.content || "");
  return [
    {
      id: `${tn}-${format}`,
      trackingNumber: tn,
      format,
      labelUrl: url,
      contentBase64: buf.toString("base64"),
      bytes: buf.length,
    },
  ];
};

module.exports = {
  key: "get_label",
  noun: "Label",
  display: {
    label: "Get Label URL / PDF",
    description: "Henter 10×15 cm fragtlabel (PDF eller ZPL) for en EMA Kurer-pakke.",
  },
  operation: {
    inputFields: [
      { key: "trackingNumber", label: "Trackingnummer", type: "string", required: true },
      {
        key: "format",
        label: "Format",
        type: "string",
        required: false,
        default: "pdf",
        choices: { pdf: "PDF (10×15 cm)", zpl: "ZPL (termoprinter)" },
      },
    ],
    perform,
    sample: {
      id: "EMA-2026-000123-pdf",
      trackingNumber: "EMA-2026-000123",
      format: "pdf",
      labelUrl: "https://api.emakurer.dk/api/v1/parcels/EMA-2026-000123/label.pdf",
      contentBase64: "JVBERi0xLjQ=",
      bytes: 8,
    },
  },
};

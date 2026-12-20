const DEFAULT_BASE_URL = "https://api.emakurer.dk";

function baseUrl(bundle) {
  const raw = (bundle.authData && bundle.authData.baseUrl) || DEFAULT_BASE_URL;
  return String(raw).trim().replace(/\/$/, "").replace(/\/api\/v1$/, "");
}

const testAuth = async (z, bundle) => {
  const response = await z.request({
    url: `${baseUrl(bundle)}/api/v1/health`,
    method: "GET",
    headers: {
      "X-EMA-API-Key": bundle.authData.apiKey,
      Accept: "application/json",
    },
  });
  if (response.status !== 200) {
    throw new Error(`EMA Kurer API-nøgle afvist (HTTP ${response.status})`);
  }
  return response.json || response.data || { ok: true };
};

const addApiKeyHeader = (request, _z, bundle) => {
  if (bundle.authData && bundle.authData.apiKey) {
    request.headers = request.headers || {};
    request.headers["X-EMA-API-Key"] = bundle.authData.apiKey;
  }
  return request;
};

module.exports = {
  baseUrl,
  addApiKeyHeader,
  authentication: {
    type: "custom",
    test: testAuth,
    connectionLabel: (z, bundle) =>
      bundle.inputData && bundle.inputData.test ? "EMA Kurer (Test)" : "EMA Kurer",
    fields: [
      {
        key: "apiKey",
        label: "EMA Kurer API-nøgle (X-EMA-API-Key)",
        type: "password",
        required: true,
        helpText: "Hent din API-nøgle i kundeportalen på https://portal.emakurer.dk.",
      },
      {
        key: "baseUrl",
        label: "API Base URL (valgfri)",
        type: "string",
        required: false,
        default: DEFAULT_BASE_URL,
      },
    ],
  },
};

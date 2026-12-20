import { verifyBearerOrQueryToken, verifyHmacSha256, type NormalizedOrder, type PlatformId, type StoredOrder, type TenantConfig } from "../core/index.js";

export interface IncomingWebhook {
  rawBody: string;
  body: unknown;
  headers: Record<string, string | undefined>;
  query: Record<string, string | undefined>;
}

export interface LiveRateRequest {
  country: string;
  postalCode: string;
  weightKg: number;
  subtotalDkk: number;
  titles?: string[];
  tags?: string[];
}

export interface LiveRateOption {
  code: string;
  title: string;
  description: string;
  priceDkk: number;
  currency: "DKK";
}

export interface ConnectionTestResult {
  ok: boolean;
  message: string;
  httpStatus?: number;
}

export interface PlatformFieldSpec {
  key: string;
  label: string;
  placeholder: string;
  required: boolean;
  secret?: boolean;
  helpText?: string;
}

export interface PlatformSetupGuide {
  id: PlatformId;
  displayName: string;
  shortDescription: string;
  steps: [string, string, string];
  fields: PlatformFieldSpec[];
  supportsWebhook: boolean;
  supportsPolling: boolean;
  supportsTrackingWriteback: boolean;
}

export interface PlatformAdapter {
  readonly id: PlatformId;
  readonly displayName: string;
  readonly brands?: readonly string[];
  verifyWebhook(req: IncomingWebhook, tenant: TenantConfig): boolean;
  parseWebhookOrders(req: IncomingWebhook, tenant: TenantConfig, fetchImpl: typeof fetch): Promise<NormalizedOrder[]>;
  fetchPendingOrders?(tenant: TenantConfig, fetchImpl: typeof fetch): Promise<NormalizedOrder[]>;
  writeBackTracking?(tenant: TenantConfig, order: NormalizedOrder, stored: StoredOrder, fetchImpl: typeof fetch): Promise<boolean>;
  calculateLiveRates?(req: LiveRateRequest, tenant: TenantConfig, now?: Date): LiveRateOption[];
  testConnection?(tenant: TenantConfig, fetchImpl: typeof fetch): Promise<ConnectionTestResult>;
}

export function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export function nested(obj: Record<string, unknown> | null, keys: string[]): Record<string, unknown> | null {
  if (!obj) return null;
  for (const key of keys) {
    const found = asRecord(obj[key]);
    if (found) return found;
  }
  return null;
}

export function pickString(obj: Record<string, unknown> | null, keys: string[]): string {
  if (!obj) return "";
  for (const key of keys) {
    const v = obj[key];
    if (typeof v === "string" && v.trim()) return v.trim();
    if (typeof v === "number" && Number.isFinite(v)) return String(v);
  }
  return "";
}

export function pickNumber(obj: Record<string, unknown> | null, keys: string[]): number | null {
  if (!obj) return null;
  for (const key of keys) {
    const v = obj[key];
    if (typeof v === "number" && Number.isFinite(v)) return v;
    if (typeof v === "string" && v.trim() !== "") {
      const n = Number(v);
      if (Number.isFinite(n)) return n;
    }
  }
  return null;
}

export function getHeader(headers: Record<string, string | undefined>, name: string): string | undefined {
  const lower = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === lower) return v;
  }
  return undefined;
}

export function verifySignatureOrToken(
  req: IncomingWebhook,
  secret: string | undefined,
  signatureHeaders: string[],
): boolean {
  if (!secret) return true;
  for (const headerName of signatureHeaders) {
    const sig = getHeader(req.headers, headerName);
    if (sig) {
      if (verifyHmacSha256(req.rawBody, sig, secret, "hex") || verifyHmacSha256(req.rawBody, sig, secret, "base64")) {
        return true;
      }
      return false;
    }
  }
  return verifyBearerOrQueryToken(getHeader(req.headers, "authorization"), req.query.token, secret);
}

export function normalizeWeightKg(rawWeight: number | null, assumeGramsAbove = 50): number | null {
  if (rawWeight === null || rawWeight <= 0) return null;
  return rawWeight > assumeGramsAbove ? Math.round((rawWeight / 1000) * 1000) / 1000 : rawWeight;
}

export function friendlyHttpErrorDa(status: number, platformName: string): string {
  if (status === 401 || status === 403) {
    return `Vi kunne ikke logge ind på din ${platformName}-webshop. Tjek at adgangsnøglen er kopieret helt og har adgang til ordrer.`;
  }
  if (status === 404) {
    return `Vi kunne ikke finde din ${platformName}-webshop på den indtastede adresse. Tjek at webshop-adressen er rigtig.`;
  }
  if (status >= 500) {
    return `Din ${platformName}-webshop svarede ikke lige nu. Prøv igen om et øjeblik.`;
  }
  return `Forbindelsen til ${platformName} mislykkedes (kode ${status}). Tjek dine oplysninger og prøv igen.`;
}

export function basicAuthHeader(user: string, pass = ""): string {
  return `Basic ${Buffer.from(`${user}:${pass}`, "utf8").toString("base64")}`;
}

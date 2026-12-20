import type { NormalizedOrder, PlatformId, StoredOrder, TenantConfig } from "../core/index.js";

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

export interface PlatformAdapter {
  readonly id: PlatformId;
  readonly displayName: string;
  readonly brands?: readonly string[];
  verifyWebhook(req: IncomingWebhook, tenant: TenantConfig): boolean;
  parseWebhookOrders(req: IncomingWebhook, tenant: TenantConfig, fetchImpl: typeof fetch): Promise<NormalizedOrder[]>;
  fetchPendingOrders?(tenant: TenantConfig, fetchImpl: typeof fetch): Promise<NormalizedOrder[]>;
  writeBackTracking?(tenant: TenantConfig, order: NormalizedOrder, stored: StoredOrder, fetchImpl: typeof fetch): Promise<boolean>;
  calculateLiveRates?(req: LiveRateRequest, tenant: TenantConfig, now?: Date): LiveRateOption[];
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

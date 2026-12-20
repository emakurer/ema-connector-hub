import type { PlatformId } from "../core/index.js";
import { dandomainClassicAdapter } from "./dandomain-classic.js";
import { ecwidAdapter } from "./ecwid.js";
import { hostedshopAdapter } from "./hostedshop.js";
import { onecomAdapter } from "./onecom.js";
import { quickbutikAdapter } from "./quickbutik.js";
import { shoporamaAdapter } from "./shoporama.js";
import { squarespaceAdapter } from "./squarespace.js";
import type { PlatformAdapter } from "./types.js";

export const ADAPTERS: Record<PlatformId, PlatformAdapter> = {
  hostedshop: hostedshopAdapter,
  "dandomain-classic": dandomainClassicAdapter,
  shoporama: shoporamaAdapter,
  quickbutik: quickbutikAdapter,
  ecwid: ecwidAdapter,
  squarespace: squarespaceAdapter,
  onecom: onecomAdapter,
};

export function getAdapter(platform: string): PlatformAdapter | undefined {
  return ADAPTERS[platform as PlatformId];
}

export function listAdapters(): Array<{ id: PlatformId; displayName: string; brands?: readonly string[] }> {
  return Object.values(ADAPTERS).map((a) => ({
    id: a.id,
    displayName: a.displayName,
    ...(a.brands ? { brands: a.brands } : {}),
  }));
}

export * from "./types.js";

import type { PlatformId } from "../core/index.js";
import { abicartAdapter } from "./abicart.js";
import { bigcartelAdapter } from "./bigcartel.js";
import { dandomainClassicAdapter } from "./dandomain-classic.js";
import { dynamicwebAdapter } from "./dynamicweb.js";
import { ecwidAdapter } from "./ecwid.js";
import { hostedshopAdapter } from "./hostedshop.js";
import { magento1Adapter } from "./magento1.js";
import { mystoreAdapter } from "./mystore.js";
import { nopcommerceAdapter } from "./nopcommerce.js";
import { onecomAdapter } from "./onecom.js";
import { quickbutikAdapter } from "./quickbutik.js";
import { shoporamaAdapter } from "./shoporama.js";
import { shopwiredAdapter } from "./shopwired.js";
import { squarespaceAdapter } from "./squarespace.js";
import { thirtybeesAdapter } from "./thirtybees.js";
import { umbracoAdapter } from "./umbraco.js";
import { virtuemartAdapter } from "./virtuemart.js";
import type { PlatformAdapter } from "./types.js";

export const ADAPTERS: Record<PlatformId, PlatformAdapter> = {
  hostedshop: hostedshopAdapter,
  "dandomain-classic": dandomainClassicAdapter,
  shoporama: shoporamaAdapter,
  quickbutik: quickbutikAdapter,
  ecwid: ecwidAdapter,
  squarespace: squarespaceAdapter,
  onecom: onecomAdapter,
  dynamicweb: dynamicwebAdapter,
  umbraco: umbracoAdapter,
  nopcommerce: nopcommerceAdapter,
  abicart: abicartAdapter,
  mystore: mystoreAdapter,
  bigcartel: bigcartelAdapter,
  shopwired: shopwiredAdapter,
  thirtybees: thirtybeesAdapter,
  virtuemart: virtuemartAdapter,
  magento1: magento1Adapter,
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

export * from "./setup-guides.js";
export * from "./types.js";

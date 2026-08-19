/**
 * Region configuration
 *
 * The app serves one core-banking region at a time. The active region
 * (persisted as the `region` system setting) selects which core-banking
 * host the shared ESB client targets by default:
 *   malawi     — T24 / ESB stack   (ESB_BASE_URL)
 *   mozambique — IRIS / T24 stack   (MOZ_IRIS_BASE_URL)
 *
 * Note: the two regions use different API paths and response envelopes.
 * This module only maps a region to its base URL; per-region request/response
 * handling lives in the respective service stacks (lib/services/mwi, lib/services/moz).
 */

import { ESB_BASE_URL } from "@/lib/config/esb-config";
import { MOZ_IRIS_BASE_URL } from "@/lib/config/moz-config";

export type Region = "malawi" | "mozambique";

export const DEFAULT_REGION: Region = "malawi";

export const REGIONS: Record<
  Region,
  { value: Region; label: string; currency: string; baseUrl: string }
> = {
  malawi: {
    value: "malawi",
    label: "Malawi",
    currency: "MWK",
    baseUrl: ESB_BASE_URL,
  },
  mozambique: {
    value: "mozambique",
    label: "Mozambique",
    currency: "MZN",
    baseUrl: MOZ_IRIS_BASE_URL,
  },
};

export function isRegion(value: unknown): value is Region {
  return value === "malawi" || value === "mozambique";
}

/** Resolve the core-banking base URL for a region. */
export function getCoreBankingBaseUrl(region: Region): string {
  return (REGIONS[region] ?? REGIONS[DEFAULT_REGION]).baseUrl;
}

/** Resolve the default currency for a region. */
export function getRegionCurrency(region: Region): string {
  return REGIONS[region]?.currency ?? REGIONS[DEFAULT_REGION].currency;
}

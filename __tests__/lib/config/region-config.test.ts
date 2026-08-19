import { describe, it, expect } from "vitest";
import {
  REGIONS,
  DEFAULT_REGION,
  isRegion,
  getCoreBankingBaseUrl,
} from "@/lib/config/region-config";
import { ESB_BASE_URL } from "@/lib/config/esb-config";
import { MOZ_IRIS_BASE_URL } from "@/lib/config/moz-config";

describe("region-config", () => {
  it("recognizes only the two supported regions", () => {
    expect(isRegion("malawi")).toBe(true);
    expect(isRegion("mozambique")).toBe(true);
    expect(isRegion("zambia")).toBe(false);
    expect(isRegion("")).toBe(false);
    expect(isRegion(undefined)).toBe(false);
    expect(isRegion(null)).toBe(false);
  });

  it("maps each region to its core-banking base URL", () => {
    expect(getCoreBankingBaseUrl("malawi")).toBe(ESB_BASE_URL);
    expect(getCoreBankingBaseUrl("mozambique")).toBe(MOZ_IRIS_BASE_URL);
  });

  it("defaults to malawi", () => {
    expect(DEFAULT_REGION).toBe("malawi");
    expect(getCoreBankingBaseUrl(DEFAULT_REGION)).toBe(ESB_BASE_URL);
  });

  it("exposes label + currency metadata per region", () => {
    expect(REGIONS.malawi.currency).toBe("MWK");
    expect(REGIONS.mozambique.currency).toBe("MZN");
    expect(REGIONS.malawi.label).toBe("Malawi");
    expect(REGIONS.mozambique.label).toBe("Mozambique");
  });
});

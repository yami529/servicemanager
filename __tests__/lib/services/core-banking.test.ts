// @vitest-environment node

import { describe, it, expect, vi, beforeEach } from "vitest";

const getRegion = vi.fn();
vi.mock("@/lib/services/configuration-service", () => ({
  ConfigurationService: {
    getRegion: () => getRegion(),
  },
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    mobileUserAccount: {
      updateMany: vi.fn(),
    },
  },
}));

vi.mock("@/lib/db/redis", () => ({
  redis: {
    get: vi.fn(),
    set: vi.fn(),
    del: vi.fn(),
  },
}));

import { getActiveCoreService } from "@/lib/services/core-banking";
import { getActiveServiceUrls, getActiveCoreClient } from "@/lib/config/service-urls";
import { MalawiCoreBankingService } from "@/lib/services/mwi/core-banking";
import { MozCoreBankingService } from "@/lib/services/moz/core-banking";
import { ESBClient } from "@/lib/services/shared/esb-client";
import { IrisClient } from "@/lib/services/moz/client";
import { ESB_BASE_URL } from "@/lib/config/esb-config";
import { MOZ_IRIS_BASE_URL } from "@/lib/config/moz-config";

beforeEach(() => {
  vi.clearAllMocks();
  getRegion.mockReset();
});

describe("getActiveCoreService", () => {
  it("returns MalawiCoreBankingService when region is malawi", async () => {
    getRegion.mockResolvedValue("malawi");
    const service = await getActiveCoreService();
    expect(service).toBeInstanceOf(MalawiCoreBankingService);
  });

  it("returns MozCoreBankingService when region is mozambique", async () => {
    getRegion.mockResolvedValue("mozambique");
    const service = await getActiveCoreService();
    expect(service).toBeInstanceOf(MozCoreBankingService);
  });

  it("falls back to MalawiCoreBankingService for unknown regions", async () => {
    getRegion.mockResolvedValue("zambia");
    const service = await getActiveCoreService();
    expect(service).toBeInstanceOf(MalawiCoreBankingService);
  });
});

describe("getActiveServiceUrls", () => {
  it("returns Malawi URLs when region is malawi", async () => {
    getRegion.mockResolvedValue("malawi");
    const urls = await getActiveServiceUrls();

    expect(urls.accountBalance("123")).toBe(
      `${ESB_BASE_URL}/api/esb/accounts/account/v1/balances/123`
    );
    expect(urls.accountDetails("123")).toBe(
      `${ESB_BASE_URL}/api/esb/accounts/1.0/account/123`
    );
  });

  it("returns Mozambique IRIS URLs when region is mozambique", async () => {
    getRegion.mockResolvedValue("mozambique");
    const urls = await getActiveServiceUrls();

    expect(urls.accountBalance("123")).toBe(
      `${MOZ_IRIS_BASE_URL}/fdh-reference-container/api/v1.0.0/reference/accounts/account/balance/123`
    );
    expect(urls.accountDetails("123")).toBe(
      `${MOZ_IRIS_BASE_URL}/fdh-reference-container/api/v1.0.0/reference/accounts/accountDetails/123`
    );
  });
});

describe("getActiveCoreClient", () => {
  it("returns ESBClient when region is malawi", async () => {
    getRegion.mockResolvedValue("malawi");
    const client = await getActiveCoreClient();
    expect(client).toBeInstanceOf(ESBClient);
  });

  it("returns IrisClient when region is mozambique", async () => {
    getRegion.mockResolvedValue("mozambique");
    const client = await getActiveCoreClient();
    expect(client).toBeInstanceOf(IrisClient);
  });

  it("falls back to ESBClient for unknown regions", async () => {
    getRegion.mockResolvedValue("zambia");
    const client = await getActiveCoreClient();
    expect(client).toBeInstanceOf(ESBClient);
  });
});

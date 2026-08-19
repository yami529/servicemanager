// @vitest-environment node

import { describe, it, expect, vi } from "vitest";
import { MalawiCoreBankingService } from "@/lib/services/mwi/core-banking";

vi.mock("@/lib/db/redis", () => ({
  redis: {
    get: vi.fn(),
    set: vi.fn(),
    setex: vi.fn(),
    del: vi.fn(),
  },
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {},
}));

describe("MalawiCoreBankingService.getTransactionByReference", () => {
  it("returns the not-available message without throwing", async () => {
    const service = new MalawiCoreBankingService();
    const result = await service.getTransactionByReference("any-account", "any-reference");

    expect(result.ok).toBe(false);
    expect(result.error).toBe(
      "Transaction details are not available for mini-statements. Please request a full statement for more details."
    );
  });
});

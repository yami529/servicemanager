// @vitest-environment node

import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    accountCategory: {
      findMany: vi.fn(),
    },
    transactionTypeLimit: {
      findMany: vi.fn(),
      upsert: vi.fn(),
    },
  },
}));

vi.mock("@/lib/approval/server-guard", () => ({
  checkApprovalRequired: vi.fn().mockResolvedValue({ approvalRequired: false }),
}));

import { prisma } from "@/lib/db/prisma";
import { checkApprovalRequired } from "@/lib/approval/server-guard";
import { transactionTypeLimitResolvers } from "@/lib/graphql/schema/resolvers/transactionTypeLimit";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("transactionTypeLimits query", () => {
  it("returns the full matrix, filling zeros for categories/types with no configured row", async () => {
    (prisma.accountCategory.findMany as any).mockResolvedValue([{ category: "1001" }]);
    (prisma.transactionTypeLimit.findMany as any).mockResolvedValue([]);

    const result = await transactionTypeLimitResolvers.Query.transactionTypeLimits();

    expect(result).toHaveLength(6); // 1 category x 6 LimitTransactionType values
    expect(result.every((r: any) => r.dailyLimit === 0)).toBe(true);
  });

  it("fills in a configured row where one exists", async () => {
    (prisma.accountCategory.findMany as any).mockResolvedValue([{ category: "1001" }]);
    (prisma.transactionTypeLimit.findMany as any).mockResolvedValue([
      { id: "row-1", categoryId: "1001", transactionType: "FDH_BANK", maxTransactionAmount: 5000, dailyLimit: 1000, weeklyLimit: 0, monthlyLimit: 0 },
    ]);

    const result = await transactionTypeLimitResolvers.Query.transactionTypeLimits();
    const fdhBankRow = result.find((r: any) => r.transactionType === "FDH_BANK");

    expect(fdhBankRow.dailyLimit).toBe(1000);
  });
});

describe("updateTransactionTypeLimits mutation", () => {
  it("throws APPROVAL_REQUIRED and does not upsert when approval is required", async () => {
    (checkApprovalRequired as any).mockResolvedValueOnce({
      approvalRequired: true,
      message: "Approval required",
      approvalRequest: { _id: "req-1" },
    });

    await expect(
      transactionTypeLimitResolvers.Mutation.updateTransactionTypeLimits(
        undefined,
        { input: { entries: [{ categoryId: "1001", transactionType: "FDH_BANK", dailyLimit: 1000 }] } },
        { adminUserId: 1, adminUser: { name: "Admin", email: "admin@test.com" } } as any
      )
    ).rejects.toThrow("Approval required");

    expect(prisma.transactionTypeLimit.upsert).not.toHaveBeenCalled();
  });

  it("upserts every entry when approval is not required", async () => {
    (prisma.transactionTypeLimit.upsert as any).mockResolvedValue({
      id: "row-1",
      categoryId: "1001",
      transactionType: "FDH_BANK",
      maxTransactionAmount: 0,
      dailyLimit: 1000,
      weeklyLimit: 0,
      monthlyLimit: 0,
    });

    const result = await transactionTypeLimitResolvers.Mutation.updateTransactionTypeLimits(
      undefined,
      { input: { entries: [{ categoryId: "1001", transactionType: "FDH_BANK", dailyLimit: 1000 }] } },
      { adminUserId: 1, adminUser: { name: "Admin", email: "admin@test.com" } } as any
    );

    expect(result.success).toBe(true);
    expect(prisma.transactionTypeLimit.upsert).toHaveBeenCalledTimes(1);
  });
});

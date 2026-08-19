// @vitest-environment node

import { describe, it, expect, vi, beforeEach } from "vitest";
import { Prisma } from "@prisma/client";

const { Decimal } = Prisma;

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    accountCategory: {
      findUnique: vi.fn(),
    },
    fdhTransaction: {
      aggregate: vi.fn(),
    },
  },
}));

import { prisma } from "@/lib/db/prisma";
import { checkAccountCategoryLimits } from "@/lib/services/transactions/account-category-limits";

function mockAggregate(total: string, count = 1) {
  (prisma.fdhTransaction.aggregate as any).mockResolvedValue({
    _sum: { amount: new Decimal(total) },
    _count: count,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("checkAccountCategoryLimits", () => {
  it("is valid (unlimited) when the account has no categoryId", async () => {
    const result = await checkAccountCategoryLimits("10000448", null, new Decimal(500));
    expect(result.valid).toBe(true);
    expect(prisma.accountCategory.findUnique).not.toHaveBeenCalled();
  });

  it("is valid (unlimited) when no AccountCategory row exists for the categoryId", async () => {
    (prisma.accountCategory.findUnique as any).mockResolvedValue(null);
    const result = await checkAccountCategoryLimits("10000448", "9999", new Decimal(500));
    expect(result.valid).toBe(true);
  });

  it("treats a dailyLimit of 0 as unlimited and does not reject", async () => {
    (prisma.accountCategory.findUnique as any).mockResolvedValue({
      category: "1001",
      dailyLimit: new Decimal(0),
      weeklyLimit: new Decimal(0),
      monthlyLimit: new Decimal(0),
    });
    mockAggregate("50000");

    const result = await checkAccountCategoryLimits("10000448", "1001", new Decimal(500));
    expect(result.valid).toBe(true);
  });

  it("rejects when today's spend plus this transaction would exceed a configured (non-zero) dailyLimit", async () => {
    (prisma.accountCategory.findUnique as any).mockResolvedValue({
      category: "1001",
      dailyLimit: new Decimal(1000),
      weeklyLimit: new Decimal(0),
      monthlyLimit: new Decimal(0),
    });
    mockAggregate("800");

    const result = await checkAccountCategoryLimits("10000448", "1001", new Decimal(500));
    expect(result.valid).toBe(false);
    expect(result.reason).toMatch(/daily/i);
    expect(result.limit).toBe("1000");
  });

  it("allows the transaction when today's spend plus this transaction stays within a configured dailyLimit", async () => {
    (prisma.accountCategory.findUnique as any).mockResolvedValue({
      category: "1001",
      dailyLimit: new Decimal(1000),
      weeklyLimit: new Decimal(0),
      monthlyLimit: new Decimal(0),
    });
    mockAggregate("400");

    const result = await checkAccountCategoryLimits("10000448", "1001", new Decimal(500));
    expect(result.valid).toBe(true);
  });

  it("rejects when this week's spend plus this transaction would exceed a configured weeklyLimit", async () => {
    (prisma.accountCategory.findUnique as any).mockResolvedValue({
      category: "1001",
      dailyLimit: new Decimal(0),
      weeklyLimit: new Decimal(2000),
      monthlyLimit: new Decimal(0),
    });
    mockAggregate("1800");

    const result = await checkAccountCategoryLimits("10000448", "1001", new Decimal(500));
    expect(result.valid).toBe(false);
    expect(result.reason).toMatch(/weekly/i);
    expect(result.limit).toBe("2000");
  });

  it("rejects when this month's spend plus this transaction would exceed a configured monthlyLimit", async () => {
    (prisma.accountCategory.findUnique as any).mockResolvedValue({
      category: "1001",
      dailyLimit: new Decimal(0),
      weeklyLimit: new Decimal(0),
      monthlyLimit: new Decimal(5000),
    });
    mockAggregate("4800");

    const result = await checkAccountCategoryLimits("10000448", "1001", new Decimal(500));
    expect(result.valid).toBe(false);
    expect(result.reason).toMatch(/monthly/i);
    expect(result.limit).toBe("5000");
  });

  it("only counts outgoing transactions from the given account number", async () => {
    (prisma.accountCategory.findUnique as any).mockResolvedValue({
      category: "1001",
      dailyLimit: new Decimal(1000),
      weeklyLimit: new Decimal(0),
      monthlyLimit: new Decimal(0),
    });
    mockAggregate("400");

    await checkAccountCategoryLimits("10000448", "1001", new Decimal(500));

    const call = vi.mocked(prisma.fdhTransaction.aggregate).mock.calls[0][0] as any;
    expect(call.where.fromAccountNumber).toBe("10000448");
  });
});

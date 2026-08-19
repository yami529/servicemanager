// @vitest-environment node

import { describe, it, expect, vi, beforeEach } from "vitest";
import { MobileUserContext, Prisma } from "@prisma/client";

const { Decimal } = Prisma;

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    mobileUserAccount: {
      findMany: vi.fn(),
    },
    fdhTransaction: {
      aggregate: vi.fn(),
    },
  },
}));

import { prisma } from "@/lib/db/prisma";
import { getTransactionTotals } from "@/lib/services/wallet-tiers/transactions";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("getTransactionTotals", () => {
  it("returns zero without querying transactions when the user has no wallet account", async () => {
    (prisma.mobileUserAccount.findMany as any).mockResolvedValue([]);

    const result = await getTransactionTotals(
      42,
      new Date("2026-07-13T00:00:00Z"),
      new Date("2026-07-14T00:00:00Z")
    );

    expect(result.total.toString()).toBe("0");
    expect(result.count).toBe(0);
    expect(prisma.fdhTransaction.aggregate).not.toHaveBeenCalled();
  });

  it("sums outgoing (fromAccountNumber) transactions for the user's wallet account within the date range", async () => {
    (prisma.mobileUserAccount.findMany as any).mockResolvedValue([
      { accountNumber: "265888000000" },
    ]);
    (prisma.fdhTransaction.aggregate as any).mockResolvedValue({
      _sum: { amount: new Decimal("1500") },
      _count: 3,
    });

    const startDate = new Date("2026-07-13T00:00:00Z");
    const endDate = new Date("2026-07-14T00:00:00Z");

    const result = await getTransactionTotals(42, startDate, endDate);

    expect(result.total.toString()).toBe("1500");
    expect(result.count).toBe(3);

    const aggregateArgs = vi.mocked(prisma.fdhTransaction.aggregate).mock.calls[0][0] as any;
    expect(aggregateArgs.where.fromAccountNumber).toEqual({ in: ["265888000000"] });
    expect(aggregateArgs.where.createdAt).toEqual({ gte: startDate, lt: endDate });
  });

  it("excludes failed and reversed transactions from the total", async () => {
    (prisma.mobileUserAccount.findMany as any).mockResolvedValue([
      { accountNumber: "265888000000" },
    ]);
    (prisma.fdhTransaction.aggregate as any).mockResolvedValue({
      _sum: { amount: new Decimal("0") },
      _count: 0,
    });

    await getTransactionTotals(42, new Date(), new Date());

    const aggregateArgs = vi.mocked(prisma.fdhTransaction.aggregate).mock.calls[0][0] as any;
    expect(aggregateArgs.where.status.notIn).toEqual(
      expect.arrayContaining(["FAILED", "FAILED_PERMANENT", "REVERSED"])
    );
    expect(aggregateArgs.where.isReversal).toBe(false);
  });

  it("only looks up WALLET-context accounts, not bank accounts", async () => {
    (prisma.mobileUserAccount.findMany as any).mockResolvedValue([]);

    await getTransactionTotals(42, new Date(), new Date());

    const findManyArgs = vi.mocked(prisma.mobileUserAccount.findMany).mock.calls[0][0] as any;
    expect(findManyArgs.where.context).toBe(MobileUserContext.WALLET);
  });

  it("returns zero (not null) when the aggregate sum is null (no matching transactions)", async () => {
    (prisma.mobileUserAccount.findMany as any).mockResolvedValue([
      { accountNumber: "265888000000" },
    ]);
    (prisma.fdhTransaction.aggregate as any).mockResolvedValue({
      _sum: { amount: null },
      _count: 0,
    });

    const result = await getTransactionTotals(42, new Date(), new Date());

    expect(result.total.toString()).toBe("0");
  });
});

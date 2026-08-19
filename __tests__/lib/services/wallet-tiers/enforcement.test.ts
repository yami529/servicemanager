// @vitest-environment node

import { describe, it, expect, vi, beforeEach } from "vitest";
import { Prisma } from "@prisma/client";

const { Decimal } = Prisma;

vi.mock("@/lib/services/wallet-tiers", () => ({
  WalletTierService: {
    checkTransactionLimits: vi.fn(),
    checkBalanceLimits: vi.fn(),
  },
}));

vi.mock("@/lib/services/wallet-tiers/transactions", () => ({
  getDailyTransactionSummary: vi.fn(),
  getMonthlyTransactionSummary: vi.fn(),
}));

import { WalletTierService } from "@/lib/services/wallet-tiers";
import {
  getDailyTransactionSummary,
  getMonthlyTransactionSummary,
} from "@/lib/services/wallet-tiers/transactions";
import {
  assertWalletDebitAllowed,
  assertWalletCreditAllowed,
} from "@/lib/services/wallet-tiers/enforcement";

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getDailyTransactionSummary).mockResolvedValue({
    total: new Decimal(0),
    count: 0,
  });
  vi.mocked(getMonthlyTransactionSummary).mockResolvedValue({
    total: new Decimal(0),
    count: 0,
  });
  vi.mocked(WalletTierService.checkTransactionLimits).mockResolvedValue({ valid: true });
  vi.mocked(WalletTierService.checkBalanceLimits).mockResolvedValue({ valid: true });
});

describe("assertWalletDebitAllowed", () => {
  it("does not throw when both the transaction and resulting balance are within tier limits", async () => {
    await expect(
      assertWalletDebitAllowed(42, new Decimal(500), new Decimal(1000))
    ).resolves.toBeUndefined();
  });

  it("passes today's and this month's real spend totals into checkTransactionLimits", async () => {
    vi.mocked(getDailyTransactionSummary).mockResolvedValue({
      total: new Decimal(300),
      count: 2,
    });
    vi.mocked(getMonthlyTransactionSummary).mockResolvedValue({
      total: new Decimal(900),
      count: 5,
    });

    await assertWalletDebitAllowed(42, new Decimal(500), new Decimal(1000));

    expect(WalletTierService.checkTransactionLimits).toHaveBeenCalledWith(
      42,
      expect.objectContaining({ toString: expect.any(Function) }),
      expect.objectContaining({ toString: expect.any(Function) }),
      expect.objectContaining({ toString: expect.any(Function) })
    );
    const call = vi.mocked(WalletTierService.checkTransactionLimits).mock.calls[0];
    expect((call[1] as any).toString()).toBe("500");
    expect((call[2] as any).toString()).toBe("300");
    expect((call[3] as any).toString()).toBe("900");
  });

  it("throws with the tier's reason and limit when the transaction check fails", async () => {
    vi.mocked(WalletTierService.checkTransactionLimits).mockResolvedValue({
      valid: false,
      reason: "Daily limit exceeded",
      limit: "1000",
      field: "dailyTransactionLimit",
    });

    await expect(
      assertWalletDebitAllowed(42, new Decimal(500), new Decimal(2000))
    ).rejects.toThrow(/Daily limit exceeded.*1000/);
  });

  it("checks the resulting balance (available minus amount) against the tier's balance floor/ceiling", async () => {
    await assertWalletDebitAllowed(42, new Decimal(500), new Decimal(1000));

    const call = vi.mocked(WalletTierService.checkBalanceLimits).mock.calls[0];
    expect(call[0]).toBe(42);
    expect((call[1] as any).toString()).toBe("500");
  });

  it("throws with the tier's reason when the resulting balance would breach the tier's minimum", async () => {
    vi.mocked(WalletTierService.checkBalanceLimits).mockResolvedValue({
      valid: false,
      reason: "Balance below minimum",
      limit: "100",
      field: "minimumBalance",
    });

    await expect(
      assertWalletDebitAllowed(42, new Decimal(950), new Decimal(1000))
    ).rejects.toThrow(/Balance below minimum.*100/);
  });

  it("checks the transaction limit before the balance limit, and does not check balance if the transaction limit already failed", async () => {
    vi.mocked(WalletTierService.checkTransactionLimits).mockResolvedValue({
      valid: false,
      reason: "Amount exceeds maximum",
      limit: "200",
    });

    await expect(
      assertWalletDebitAllowed(42, new Decimal(500), new Decimal(2000))
    ).rejects.toThrow(/Amount exceeds maximum/);

    expect(WalletTierService.checkBalanceLimits).not.toHaveBeenCalled();
  });
});

describe("assertWalletCreditAllowed", () => {
  it("does not throw when the resulting balance stays within the tier's maximum", async () => {
    await expect(
      assertWalletCreditAllowed(42, new Decimal(500), new Decimal(1000))
    ).resolves.toBeUndefined();
  });

  it("checks the resulting balance (available plus amount), not the transaction spend limit", async () => {
    await assertWalletCreditAllowed(42, new Decimal(500), new Decimal(1000));

    expect(WalletTierService.checkTransactionLimits).not.toHaveBeenCalled();
    const call = vi.mocked(WalletTierService.checkBalanceLimits).mock.calls[0];
    expect(call[0]).toBe(42);
    expect((call[1] as any).toString()).toBe("1500");
  });

  it("throws with the tier's reason when the resulting balance would exceed the tier's maximum", async () => {
    vi.mocked(WalletTierService.checkBalanceLimits).mockResolvedValue({
      valid: false,
      reason: "Balance exceeds maximum",
      limit: "5000",
      field: "maximumBalance",
    });

    await expect(
      assertWalletCreditAllowed(42, new Decimal(4000), new Decimal(3000))
    ).rejects.toThrow(/Balance exceeds maximum.*5000/);
  });
});

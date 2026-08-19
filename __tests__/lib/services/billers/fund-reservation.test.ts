// @vitest-environment node

import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    mobileUserAccount: {
      findFirst: vi.fn(),
    },
  },
}));

vi.mock("@/lib/services/fund-reservation-service", () => ({
  FundReservationService: {
    holdFunds: vi.fn(),
  },
}));

vi.mock("@/lib/services/wallet-transaction-service", () => ({
  walletTransactionService: {
    prepareWalletToBillerTransfer: vi.fn().mockResolvedValue({ success: true, t24Reference: "WALLET-HOLD-1" }),
  },
}));

vi.mock("@/lib/services/configuration-service", () => ({
  ConfigurationService: {
    getRegion: vi.fn().mockResolvedValue("malawi"),
    getOutboundSuspenseAccount: vi.fn().mockResolvedValue("OUTBOUND-SUSPENSE"),
  },
}));

vi.mock("@/lib/services/transactions/transaction-type-limit-gate", () => ({
  checkTransactionTypeLimit: vi.fn().mockResolvedValue({ valid: true }),
}));

import { prisma } from "@/lib/db/prisma";
import { FundReservationService } from "@/lib/services/fund-reservation-service";
import { checkTransactionTypeLimit } from "@/lib/services/transactions/transaction-type-limit-gate";
import { reserveBillerFunds } from "@/lib/services/billers/fund-reservation";

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(checkTransactionTypeLimit).mockResolvedValue({ valid: true });
});

describe("reserveBillerFunds", () => {
  it("blocks the reservation and never calls holdFunds when checkTransactionTypeLimit rejects it (mobile-banking source)", async () => {
    (prisma.mobileUserAccount.findFirst as any).mockResolvedValue({
      id: 1,
      accountNumber: "10000448",
      mobileUserId: 42,
      context: "MOBILE_BANKING",
      categoryId: "1001",
    });
    vi.mocked(checkTransactionTypeLimit).mockResolvedValueOnce({
      valid: false,
      reason: "Transaction would exceed the BILLERS daily limit",
      limit: "1000",
    });

    const result = await reserveBillerFunds({
      sourceAccountNumber: "10000448",
      amount: 500,
      suspenseAccount: "BILLER-SUSPENSE",
    });

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/BILLERS daily limit/);
    expect(FundReservationService.holdFunds).not.toHaveBeenCalled();
  });

  it("proceeds to holdFunds when checkTransactionTypeLimit allows it (mobile-banking source)", async () => {
    (prisma.mobileUserAccount.findFirst as any).mockResolvedValue({
      id: 1,
      accountNumber: "10000448",
      mobileUserId: 42,
      context: "MOBILE_BANKING",
      categoryId: "1001",
    });
    vi.mocked(FundReservationService.holdFunds).mockResolvedValue({
      success: true,
      transactionReference: "HOLD-1",
    } as any);

    const result = await reserveBillerFunds({
      sourceAccountNumber: "10000448",
      amount: 500,
      suspenseAccount: "BILLER-SUSPENSE",
    });

    expect(result.success).toBe(true);
    expect(FundReservationService.holdFunds).toHaveBeenCalledTimes(1);
  });

  it("does not run the transaction-type limit check for a wallet source (out of scope)", async () => {
    (prisma.mobileUserAccount.findFirst as any).mockResolvedValue({
      id: 2,
      accountNumber: "265888000000",
      mobileUserId: 42,
      context: "WALLET",
    });

    await reserveBillerFunds({
      sourceAccountNumber: "265888000000",
      amount: 500,
      suspenseAccount: "BILLER-SUSPENSE",
    });

    expect(checkTransactionTypeLimit).not.toHaveBeenCalled();
  });
});

// @vitest-environment node

import { describe, it, expect, vi, beforeEach } from "vitest";
import { MobileUserContext, Prisma } from "@prisma/client";

const { Decimal } = Prisma;

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    mobileUserAccount: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
      create: vi.fn(),
    },
    mobileUser: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
    },
    fdhTransaction: {
      create: vi.fn(),
      update: vi.fn(),
      findUnique: vi.fn(),
    },
    fdhTransactionStatusHistory: {
      create: vi.fn(),
    },
    $executeRaw: vi.fn(),
  },
}));

vi.mock("@/lib/services/configuration-service", () => ({
  ConfigurationService: {
    getWalletSuspenseAccount: vi.fn().mockResolvedValue("SUSPENSE-001"),
    getRegion: vi.fn().mockResolvedValue("malawi"),
  },
}));

vi.mock("@/lib/services/core-banking", () => ({
  getActiveCoreService: vi.fn(),
}));

vi.mock("@/lib/utils/reference-generator", () => ({
  generateTransactionReference: vi.fn().mockReturnValue("REF-TEST-001"),
}));

vi.mock("@/lib/events/account-events", () => ({
  accountEvents: { emit: vi.fn() },
  AccountEvent: { TRANSACTION_COMPLETED: "TRANSACTION_COMPLETED", TRANSACTION_FAILED: "TRANSACTION_FAILED" },
}));

vi.mock("@/lib/services/background/enqueue-balance-sync", () => ({
  enqueueBalanceSync: vi.fn(),
  enqueueBalanceSyncByAccount: vi.fn(),
}));

vi.mock("@/lib/services/wallet-tiers/enforcement", () => ({
  assertWalletDebitAllowed: vi.fn().mockResolvedValue(undefined),
  assertWalletCreditAllowed: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/services/transactions/transaction-type-limit-gate", () => ({
  checkTransactionTypeLimit: vi.fn().mockResolvedValue({ valid: true }),
}));

import { prisma } from "@/lib/db/prisma";
import { getActiveCoreService } from "@/lib/services/core-banking";
import {
  assertWalletDebitAllowed,
  assertWalletCreditAllowed,
} from "@/lib/services/wallet-tiers/enforcement";
import { checkTransactionTypeLimit } from "@/lib/services/transactions/transaction-type-limit-gate";
import { walletTransactionService } from "@/lib/services/wallet-transaction-service";

const walletAccount = {
  id: 7,
  mobileUserId: 42,
  accountNumber: "265888000000",
  accountName: "Wallet Account",
  context: MobileUserContext.WALLET,
  balance: new Decimal(1000),
  availableBalance: new Decimal(1000),
  isActive: true,
};

function mockCoreService(transferFunds: ReturnType<typeof vi.fn>) {
  vi.mocked(getActiveCoreService).mockResolvedValue({
    getCustomerAccounts: vi.fn(),
    getFormattedDetails: vi.fn(),
    getBalance: vi.fn(),
    invalidateBalance: vi.fn(),
    getStatement: vi.fn(),
    getTransactions: vi.fn(),
    transferFunds,
  } as any);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(assertWalletDebitAllowed).mockResolvedValue(undefined);
  vi.mocked(assertWalletCreditAllowed).mockResolvedValue(undefined);
  (prisma.mobileUserAccount.findUnique as any).mockResolvedValue(walletAccount);
  (prisma.mobileUserAccount.update as any).mockResolvedValue(walletAccount);
  (prisma.fdhTransaction.create as any).mockImplementation(async (args: any) => ({
    id: "txn-1",
    ...args.data,
  }));
  (prisma.fdhTransaction.update as any).mockImplementation(async (args: any) => ({
    id: "txn-1",
    ...args.data,
  }));
  (prisma.fdhTransactionStatusHistory.create as any).mockResolvedValue({});
});

describe("WalletTransactionService.processWalletToAccountTransfer - tier enforcement", () => {
  it("checks the wallet tier debit limit with the account's mobileUserId, amount, and available balance before debiting", async () => {
    const transferFunds = vi.fn().mockResolvedValue({ success: true, coreReference: "T24-1" });
    mockCoreService(transferFunds);

    await walletTransactionService.processWalletToAccountTransfer(
      42,
      walletAccount.id,
      "300",
      "10000629"
    );

    expect(assertWalletDebitAllowed).toHaveBeenCalledTimes(1);
    const call = vi.mocked(assertWalletDebitAllowed).mock.calls[0];
    expect(call[0]).toBe(42);
    expect((call[1] as any).toString()).toBe("300");
    expect((call[2] as any).toString()).toBe("1000");
  });

  it("does not debit the wallet or move any funds when the tier limit check rejects the transaction", async () => {
    vi.mocked(assertWalletDebitAllowed).mockRejectedValue(
      new Error("Wallet transaction limit exceeded: Daily limit exceeded (limit: 500)")
    );
    const transferFunds = vi.fn();
    mockCoreService(transferFunds);

    const result = await walletTransactionService.processWalletToAccountTransfer(
      42,
      walletAccount.id,
      "300",
      "10000629"
    );

    expect(result.success).toBe(false);
    expect(result.error).toContain("Daily limit exceeded");
    expect(prisma.mobileUserAccount.update).not.toHaveBeenCalled();
    expect(transferFunds).not.toHaveBeenCalled();
    expect(prisma.fdhTransaction.create).not.toHaveBeenCalled();
  });

  it("still succeeds normally when the tier check passes", async () => {
    const transferFunds = vi.fn().mockResolvedValue({ success: true, coreReference: "T24-1" });
    mockCoreService(transferFunds);

    const result = await walletTransactionService.processWalletToAccountTransfer(
      42,
      walletAccount.id,
      "300",
      "10000629"
    );

    expect(result.success).toBe(true);
    expect(prisma.mobileUserAccount.update).toHaveBeenCalled();
  });
});

describe("WalletTransactionService.processAccountToWalletTransfer - tier enforcement", () => {
  it("checks the wallet tier credit (balance ceiling) limit for the target wallet user before crediting", async () => {
    (prisma.mobileUserAccount.findUnique as any).mockResolvedValue({
      ...walletAccount,
      id: 3,
      mobileUserId: 99,
      context: MobileUserContext.MOBILE_BANKING,
      accountNumber: "10000448",
    });
    const targetWalletUser = {
      id: 99,
      phoneNumber: "265888000000",
      accounts: [walletAccount],
      profile: { firstName: "Jane", lastName: "Doe" },
    };
    (prisma.mobileUserAccount.findFirst as any).mockResolvedValue(null);
    (prisma.mobileUser.findUnique as any).mockResolvedValue(targetWalletUser);

    const transferFunds = vi.fn().mockResolvedValue({ success: true, coreReference: "T24-2" });
    mockCoreService(transferFunds);

    await walletTransactionService.processAccountToWalletTransfer(99, 3, "200");

    expect(assertWalletCreditAllowed).toHaveBeenCalledTimes(1);
    const call = vi.mocked(assertWalletCreditAllowed).mock.calls[0];
    expect(call[0]).toBe(99);
    expect((call[1] as any).toString()).toBe("200");
    expect((call[2] as any).toString()).toBe("1000");
  });

  it("does not credit the wallet or move any funds when the tier limit check rejects the top-up", async () => {
    (prisma.mobileUserAccount.findUnique as any).mockResolvedValue({
      ...walletAccount,
      id: 3,
      mobileUserId: 99,
      context: MobileUserContext.MOBILE_BANKING,
      accountNumber: "10000448",
    });
    const targetWalletUser = {
      id: 99,
      phoneNumber: "265888000000",
      accounts: [walletAccount],
      profile: { firstName: "Jane", lastName: "Doe" },
    };
    const prismaAny = prisma as any;
    prismaAny.mobileUser = { findFirst: vi.fn(), findUnique: vi.fn().mockResolvedValue(targetWalletUser) };

    vi.mocked(assertWalletCreditAllowed).mockRejectedValue(
      new Error("Wallet balance limit exceeded: Balance exceeds maximum (limit: 1100)")
    );
    const transferFunds = vi.fn();
    mockCoreService(transferFunds);

    const result: any = await walletTransactionService.processAccountToWalletTransfer(99, 3, "200");

    expect(result.success).toBe(false);
    expect(result.error).toContain("Balance exceeds maximum");
    expect(transferFunds).not.toHaveBeenCalled();
    expect(prisma.mobileUserAccount.update).not.toHaveBeenCalled();
  });
});

describe("WalletTransactionService.processAccountToWalletTransfer - transaction-type limit enforcement", () => {
  it("blocks the top-up and does not move funds when checkTransactionTypeLimit rejects it", async () => {
    (prisma.mobileUserAccount.findUnique as any).mockResolvedValue({
      ...walletAccount,
      id: 3,
      mobileUserId: 99,
      context: MobileUserContext.MOBILE_BANKING,
      accountNumber: "10000448",
      categoryId: "1001",
    });
    (prisma.mobileUser.findUnique as any).mockResolvedValue({
      id: 99,
      phoneNumber: "265888000000",
      accounts: [walletAccount],
      profile: { firstName: "Jane", lastName: "Doe" },
    });
    vi.mocked(checkTransactionTypeLimit).mockResolvedValueOnce({
      valid: false,
      reason: "Transaction would exceed the FDH_WALLET daily limit",
      limit: "1000",
    });
    const transferFunds = vi.fn();
    mockCoreService(transferFunds);

    const result = await walletTransactionService.processAccountToWalletTransfer(99, 3, "200");

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/FDH_WALLET daily limit/);
    expect(transferFunds).not.toHaveBeenCalled();
  });
});

describe("WalletTransactionService.processWalletToWalletTransfer - tier enforcement", () => {
  it("checks the sender's wallet tier debit limit and does not call the transfer procedure when it rejects", async () => {
    vi.mocked(assertWalletDebitAllowed).mockRejectedValue(
      new Error("Wallet transaction limit exceeded: Amount exceeds maximum (limit: 100)")
    );

    const result: any = await walletTransactionService.processWalletToWalletTransfer(
      42,
      walletAccount.id,
      "300",
      "265888111111"
    );

    expect(result.success).toBe(false);
    expect(result.error).toContain("Amount exceeds maximum");
    expect(prisma.$executeRaw).not.toHaveBeenCalled();
  });

  it("proceeds to call the transfer procedure when the sender's tier check passes", async () => {
    (prisma.fdhTransaction.findUnique as any).mockResolvedValue({
      id: "txn-sp-1",
      fromAccountNumber: walletAccount.accountNumber,
    });
    (prisma.mobileUserAccount.findFirst as any).mockResolvedValue(null);

    const result: any = await walletTransactionService.processWalletToWalletTransfer(
      42,
      walletAccount.id,
      "300",
      "265888111111"
    );

    expect(assertWalletDebitAllowed).toHaveBeenCalledTimes(1);
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(1);
    expect(result.success).toBe(true);
  });
});

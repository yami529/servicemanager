// @vitest-environment node

import { describe, it, expect, vi, beforeEach } from "vitest";
import { MobileUserContext, TransferType, TransactionStatus } from "@prisma/client";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    mobileUserAccount: {
      findFirst: vi.fn(),
    },
    fdhTransaction: {
      create: vi.fn(),
      upsert: vi.fn(),
    },
    fdhTransactionStatusHistory: {
      create: vi.fn(),
    },
  },
}));

vi.mock("@/lib/services/core-banking", () => ({
  getActiveCoreService: vi.fn(),
}));

vi.mock("@/lib/services/configuration-service", () => ({
  ConfigurationService: {
    getRegion: vi.fn(),
  },
}));

vi.mock("@/lib/services/wallet-transaction-service", () => ({
  walletTransactionService: {
    processAccountToWalletTransfer: vi.fn(),
    processWalletToWalletTransfer: vi.fn(),
    processWalletToAccountTransfer: vi.fn(),
  },
}));

vi.mock("@/lib/events/account-events", () => ({
  accountEvents: { emit: vi.fn() },
  AccountEvent: { TRANSACTION_COMPLETED: "TRANSACTION_COMPLETED", TRANSACTION_FAILED: "TRANSACTION_FAILED" },
}));

vi.mock("@/lib/services/background/enqueue-balance-sync", () => ({
  enqueueBalanceSync: vi.fn(),
  enqueueBalanceSyncByAccount: vi.fn(),
}));

vi.mock("@/lib/services/transactions/account-category-limits", () => ({
  checkAccountCategoryLimits: vi.fn().mockResolvedValue({ valid: true }),
}));

vi.mock("@/lib/services/transactions/transaction-type-limit-gate", () => ({
  checkTransactionTypeLimit: vi.fn().mockResolvedValue({ valid: true }),
}));

import { prisma } from "@/lib/db/prisma";
import { getActiveCoreService } from "@/lib/services/core-banking";
import { ConfigurationService } from "@/lib/services/configuration-service";
import { checkAccountCategoryLimits } from "@/lib/services/transactions/account-category-limits";
import { checkTransactionTypeLimit } from "@/lib/services/transactions/transaction-type-limit-gate";
import { TransactionService } from "@/lib/services/transactions/transaction-service";

const fromAccount = {
  id: 1,
  accountNumber: "10000448",
  mobileUserId: 42,
  context: MobileUserContext.MOBILE_BANKING,
  categoryId: "1001",
  isActive: true,
  frozen: false,
  locked: false,
  blocked: false,
  availableBalance: null,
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
  vi.mocked(checkAccountCategoryLimits).mockResolvedValue({ valid: true });
  vi.mocked(checkTransactionTypeLimit).mockResolvedValue({ valid: true });
  (prisma.mobileUserAccount.findFirst as any).mockImplementation(async ({ where }: any) => {
    // First call in createTransfer() is always the source-account lookup.
    if (where.mobileUserId === 42 && where.accountNumber === fromAccount.accountNumber) {
      return fromAccount;
    }
    // Destination lookups (SELF/FDH_WALLET branch) - not relevant to bank-transfer tests, return null.
    return null;
  });
  (prisma.fdhTransaction.create as any).mockImplementation(async (args: any) => args.data);
  (prisma.fdhTransactionStatusHistory.create as any).mockResolvedValue({});
});

describe("TransactionService.createTransfer - Mozambique region field conversion", () => {
  it("resolves currency to MZN (not the mobile-supplied default) when input.currency is omitted", async () => {
    vi.mocked(ConfigurationService.getRegion).mockResolvedValue("mozambique" as any);
    const transferFunds = vi.fn().mockResolvedValue({
      success: true,
      coreReference: "FT-MZ-001",
      externalReference: "UNIQ-1",
      message: "Transfer initiated successfully",
    });
    mockCoreService(transferFunds);

    await TransactionService.createTransfer(42, {
      type: TransferType.FDH_BANK,
      context: MobileUserContext.MOBILE_BANKING,
      amount: "1500.75",
      currency: null, // mobile now omits this - backend must derive it
      description: "Rent payment",
      fromAccountNumber: fromAccount.accountNumber,
      toAccountNumber: "10000629",
    });

    expect(transferFunds).toHaveBeenCalledTimes(1);
    const sentRequest = transferFunds.mock.calls[0][0];
    expect(sentRequest.currency).toBe("MZN");
  });

  it("sends fromAccount/toAccount/amount/description as plain strings with exact values, not coerced/rounded", async () => {
    vi.mocked(ConfigurationService.getRegion).mockResolvedValue("mozambique" as any);
    const transferFunds = vi.fn().mockResolvedValue({
      success: true,
      coreReference: "FT-MZ-002",
      message: "Transfer initiated successfully",
    });
    mockCoreService(transferFunds);

    await TransactionService.createTransfer(42, {
      type: TransferType.FDH_BANK,
      context: MobileUserContext.MOBILE_BANKING,
      amount: "1000.10",
      currency: "MZN",
      description: "Test payment",
      fromAccountNumber: fromAccount.accountNumber,
      toAccountNumber: "10000629",
    });

    const sentRequest = transferFunds.mock.calls[0][0];
    expect(sentRequest).toEqual({
      fromAccount: "10000448",
      toAccount: "10000629",
      // NOTE: new Decimal("1000.10").toString() strips the trailing zero to
      // "1000.1" - semantically identical, but worth knowing if IRIS/T24 ever
      // turns out to be strict about a fixed 2-decimal-place wire format
      // rather than accepting any valid decimal string.
      amount: "1000.1",
      currency: "MZN",
      reference: "",
      description: "Test payment",
      transferType: TransferType.FDH_BANK,
    });
    // amount must be a string (IRIS's FundsTransferBody.debitAmount is string),
    // not a number or a Decimal instance leaking through .toString() oddities.
    expect(typeof sentRequest.amount).toBe("string");
  });

  it("does not let a mobile-supplied literal currency silently override to the wrong value when explicitly set to MZN", async () => {
    vi.mocked(ConfigurationService.getRegion).mockResolvedValue("mozambique" as any);
    const transferFunds = vi.fn().mockResolvedValue({ success: true, coreReference: "FT-MZ-003", message: "ok" });
    mockCoreService(transferFunds);

    await TransactionService.createTransfer(42, {
      type: TransferType.FDH_BANK,
      context: MobileUserContext.MOBILE_BANKING,
      amount: "500",
      currency: "MZN",
      fromAccountNumber: fromAccount.accountNumber,
      toAccountNumber: "10000629",
    });

    expect(transferFunds.mock.calls[0][0].currency).toBe("MZN");
  });

  it("regression guard: a client-supplied 'MWK' is NOT overridden even in mozambique region (client value always wins over the fallback) - this is why mobile sending a hardcoded literal was the actual bug, not this fallback logic", async () => {
    vi.mocked(ConfigurationService.getRegion).mockResolvedValue("mozambique" as any);
    const transferFunds = vi.fn().mockResolvedValue({ success: true, coreReference: "FT-MZ-004", message: "ok" });
    mockCoreService(transferFunds);

    await TransactionService.createTransfer(42, {
      type: TransferType.FDH_BANK,
      context: MobileUserContext.MOBILE_BANKING,
      amount: "500",
      currency: "MWK", // simulates the OLD buggy mobile client
      fromAccountNumber: fromAccount.accountNumber,
      toAccountNumber: "10000629",
    });

    // This is intentional backend behavior (client input takes precedence)
    // - it proves the fix has to live on the mobile client (already shipped),
    // not the backend fallback, since the backend correctly trusts an
    // explicitly-supplied currency.
    expect(transferFunds.mock.calls[0][0].currency).toBe("MWK");
  });

  it("correctly parses a successful IRIS-shaped response and persists a COMPLETED transaction with the core reference", async () => {
    vi.mocked(ConfigurationService.getRegion).mockResolvedValue("mozambique" as any);
    const transferFunds = vi.fn().mockResolvedValue({
      success: true,
      coreReference: "FT26069RYR6G",
      externalReference: "UNIQ-9",
      message: "Transfer initiated successfully",
    });
    mockCoreService(transferFunds);

    const result = await TransactionService.createTransfer(42, {
      type: TransferType.FDH_BANK,
      context: MobileUserContext.MOBILE_BANKING,
      amount: "250.00",
      currency: "MZN",
      fromAccountNumber: fromAccount.accountNumber,
      toAccountNumber: "10000629",
    });

    expect(result.success).toBe(true);
    expect(prisma.fdhTransaction.create).toHaveBeenCalledTimes(1);
    const createCall = vi.mocked(prisma.fdhTransaction.create).mock.calls[0][0] as any;
    expect(createCall.data.status).toBe(TransactionStatus.COMPLETED);
    expect(createCall.data.t24Reference).toBe("FT26069RYR6G");
    expect(createCall.data.currency).toBe("MZN");
    // amount is persisted as a Decimal instance (Prisma column type), not a raw string
    expect(createCall.data.amount.toString()).toBe("250");
  });

  it("correctly parses a failed IRIS response (e.g. INVALID_CURRENCY-class error) and persists a FAILED_PERMANENT transaction with the error surfaced, not silently swallowed", async () => {
    vi.mocked(ConfigurationService.getRegion).mockResolvedValue("mozambique" as any);
    const transferFunds = vi.fn().mockResolvedValue({
      success: false,
      errorCode: "INVALID_CURRENCY",
      message: "Invalid currency code",
      coreReference: "ERR-123",
    });
    mockCoreService(transferFunds);

    const result = await TransactionService.createTransfer(42, {
      type: TransferType.FDH_BANK,
      context: MobileUserContext.MOBILE_BANKING,
      amount: "250.00",
      currency: "MWK", // wrong currency for a Mozambique account - simulates the historical bug
      fromAccountNumber: fromAccount.accountNumber,
      toAccountNumber: "10000629",
    });

    expect(result.success).toBe(false);
    expect(result.message).toBe("Invalid currency code");
    expect(result.errorCode).toBe("INVALID_CURRENCY");

    const createCall = vi.mocked(prisma.fdhTransaction.create).mock.calls[0][0] as any;
    expect(createCall.data.status).toBe(TransactionStatus.FAILED_PERMANENT);
    expect(createCall.data.errorCode).toBe("INVALID_CURRENCY");
    expect(createCall.data.errorMessage).toBe("Invalid currency code");
  });

  it("rejects a zero/negative amount before ever calling the core banking service", async () => {
    vi.mocked(ConfigurationService.getRegion).mockResolvedValue("mozambique" as any);
    const transferFunds = vi.fn();
    mockCoreService(transferFunds);

    await expect(
      TransactionService.createTransfer(42, {
        type: TransferType.FDH_BANK,
        context: MobileUserContext.MOBILE_BANKING,
        amount: "0",
        fromAccountNumber: fromAccount.accountNumber,
        toAccountNumber: "10000629",
      })
    ).rejects.toThrow("Amount must be greater than zero");

    expect(transferFunds).not.toHaveBeenCalled();
  });

  it("rejects a transfer from a locked account before ever calling the core banking service", async () => {
    (prisma.mobileUserAccount.findFirst as any).mockResolvedValue({ ...fromAccount, locked: true });
    const transferFunds = vi.fn();
    mockCoreService(transferFunds);

    await expect(
      TransactionService.createTransfer(42, {
        type: TransferType.FDH_BANK,
        context: MobileUserContext.MOBILE_BANKING,
        amount: "100",
        fromAccountNumber: fromAccount.accountNumber,
        toAccountNumber: "10000629",
      })
    ).rejects.toThrow("Source account is locked");

    expect(transferFunds).not.toHaveBeenCalled();
  });

  it("rejects a transfer from a blocked account before ever calling the core banking service", async () => {
    (prisma.mobileUserAccount.findFirst as any).mockResolvedValue({ ...fromAccount, blocked: true });
    const transferFunds = vi.fn();
    mockCoreService(transferFunds);

    await expect(
      TransactionService.createTransfer(42, {
        type: TransferType.FDH_BANK,
        context: MobileUserContext.MOBILE_BANKING,
        amount: "100",
        fromAccountNumber: fromAccount.accountNumber,
        toAccountNumber: "10000629",
      })
    ).rejects.toThrow("Source account is blocked");

    expect(transferFunds).not.toHaveBeenCalled();
  });

  it("checks the source account's category limits, with the account number/categoryId/amount, before calling T24", async () => {
    vi.mocked(ConfigurationService.getRegion).mockResolvedValue("malawi" as any);
    const transferFunds = vi.fn().mockResolvedValue({ success: true, coreReference: "FT-1" });
    mockCoreService(transferFunds);

    await TransactionService.createTransfer(42, {
      type: TransferType.FDH_BANK,
      context: MobileUserContext.MOBILE_BANKING,
      amount: "500",
      fromAccountNumber: fromAccount.accountNumber,
      toAccountNumber: "10000629",
    });

    expect(checkAccountCategoryLimits).toHaveBeenCalledTimes(1);
    const call = vi.mocked(checkAccountCategoryLimits).mock.calls[0];
    expect(call[0]).toBe(fromAccount.accountNumber);
    expect(call[1]).toBe(fromAccount.categoryId);
    expect((call[2] as any).toString()).toBe("500");
  });

  it("rejects the transfer without calling T24 when the account category limit check fails", async () => {
    vi.mocked(ConfigurationService.getRegion).mockResolvedValue("malawi" as any);
    vi.mocked(checkAccountCategoryLimits).mockResolvedValue({
      valid: false,
      reason: "Transaction would exceed the account category's daily limit",
      limit: "1000",
    });
    const transferFunds = vi.fn();
    mockCoreService(transferFunds);

    await expect(
      TransactionService.createTransfer(42, {
        type: TransferType.FDH_BANK,
        context: MobileUserContext.MOBILE_BANKING,
        amount: "500",
        fromAccountNumber: fromAccount.accountNumber,
        toAccountNumber: "10000629",
      })
    ).rejects.toThrow(/daily limit/);

    expect(transferFunds).not.toHaveBeenCalled();
  });

  it("rejects the transfer and never calls T24 when checkTransactionTypeLimit rejects it", async () => {
    vi.mocked(checkTransactionTypeLimit).mockResolvedValueOnce({
      valid: false,
      reason: "Transaction would exceed the FDH_BANK daily limit",
      limit: "1000",
    });
    const transferFunds = vi.fn();
    mockCoreService(transferFunds);

    await expect(
      TransactionService.createTransfer(42, {
        type: TransferType.FDH_BANK,
        context: MobileUserContext.MOBILE_BANKING,
        amount: "500.00",
        currency: "MWK",
        fromAccountNumber: fromAccount.accountNumber,
        toAccountNumber: "10000629",
      })
    ).rejects.toThrow(/FDH_BANK daily limit/);

    expect(transferFunds).not.toHaveBeenCalled();
  });
});

describe("TransactionService.syncMiniStatementTransactions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(ConfigurationService.getRegion).mockResolvedValue("malawi" as any);
    (prisma.fdhTransaction.upsert as any).mockResolvedValue({});
  });

  it("upserts each transaction with COMPLETED status and maps debit/credit to type", async () => {
    await TransactionService.syncMiniStatementTransactions("10000448", [
      {
        transactionId: "TXN-1",
        accountNumber: "10000448",
        transactionDate: "2026-03-05",
        valueDate: "2026-03-05",
        amount: "100",
        debitAmount: "100",
        type: "debit",
        description: "Debit tx",
        reference: "REF-DEBIT",
        currency: "MZN",
        status: "completed",
        narrative: "Debit tx",
      },
      {
        transactionId: "TXN-2",
        accountNumber: "10000448",
        transactionDate: "2026-03-06",
        valueDate: "2026-03-06",
        amount: "200",
        creditAmount: "200",
        type: "credit",
        description: "Credit tx",
        reference: "REF-CREDIT",
        currency: "MZN",
        status: "completed",
        narrative: "Credit tx",
      },
    ] as any);

    expect(prisma.fdhTransaction.upsert).toHaveBeenCalledTimes(2);

    const debitCall = vi.mocked(prisma.fdhTransaction.upsert).mock.calls[0][0] as any;
    expect(debitCall.where).toEqual({ reference: "REF-DEBIT" });
    expect(debitCall.create.type).toBe("DEBIT");
    expect(debitCall.create.amount.toString()).toBe("100");
    expect(debitCall.create.fromAccountNumber).toBe("10000448");

    const creditCall = vi.mocked(prisma.fdhTransaction.upsert).mock.calls[1][0] as any;
    expect(creditCall.where).toEqual({ reference: "REF-CREDIT" });
    expect(creditCall.create.type).toBe("CREDIT");
  });

  it("falls back to the region currency when tx.currency is missing", async () => {
    vi.mocked(ConfigurationService.getRegion).mockResolvedValue("mozambique" as any);

    await TransactionService.syncMiniStatementTransactions("10000448", [
      {
        transactionId: "TXN-1",
        accountNumber: "10000448",
        transactionDate: "2026-03-05",
        valueDate: "2026-03-05",
        amount: "100",
        debitAmount: "100",
        type: "debit",
        description: "Debit tx",
        reference: "REF-DEBIT",
        currency: "",
        status: "completed",
        narrative: "Debit tx",
      },
    ] as any);

    expect(prisma.fdhTransaction.upsert).toHaveBeenCalledTimes(1);
    const call = vi.mocked(prisma.fdhTransaction.upsert).mock.calls[0][0] as any;
    expect(call.create.currency).toBe("MZN");
  });

  it("strips commas from IRIS-formatted amounts before persisting", async () => {
    vi.mocked(ConfigurationService.getRegion).mockResolvedValue("mozambique" as any);

    await TransactionService.syncMiniStatementTransactions("10000448", [
      {
        transactionId: "TXN-1",
        accountNumber: "10000448",
        transactionDate: "2026-03-05",
        valueDate: "2026-03-05",
        amount: "2,000.50",
        creditAmount: "2,000.50",
        type: "credit",
        description: "Transfer in",
        reference: "REF-CREDIT",
        currency: "MZN",
        status: "completed",
        narrative: "Transfer in",
      },
    ] as any);

    expect(prisma.fdhTransaction.upsert).toHaveBeenCalledTimes(1);
    const call = vi.mocked(prisma.fdhTransaction.upsert).mock.calls[0][0] as any;
    expect(call.create.amount.toString()).toBe("2000.5");
  });

  it("skips transactions without a reference", async () => {
    await TransactionService.syncMiniStatementTransactions("10000448", [
      {
        transactionId: "TXN-1",
        accountNumber: "10000448",
        transactionDate: "2026-03-05",
        valueDate: "2026-03-05",
        amount: "100",
        type: "debit",
        description: "No ref",
        reference: "",
        currency: "MZN",
        status: "completed",
        narrative: "No ref",
      },
    ] as any);

    expect(prisma.fdhTransaction.upsert).not.toHaveBeenCalled();
  });

  it("continues on individual upsert failures", async () => {
    (prisma.fdhTransaction.upsert as any)
      .mockRejectedValueOnce(new Error("DB error"))
      .mockResolvedValueOnce({});

    await TransactionService.syncMiniStatementTransactions("10000448", [
      {
        transactionId: "TXN-1",
        accountNumber: "10000448",
        transactionDate: "2026-03-05",
        valueDate: "2026-03-05",
        amount: "100",
        reference: "REF-1",
        type: "debit",
        description: "First",
        currency: "MZN",
        status: "completed",
        narrative: "First",
      },
      {
        transactionId: "TXN-2",
        accountNumber: "10000448",
        transactionDate: "2026-03-06",
        valueDate: "2026-03-06",
        amount: "200",
        reference: "REF-2",
        type: "credit",
        description: "Second",
        currency: "MZN",
        status: "completed",
        narrative: "Second",
      },
    ] as any);

    expect(prisma.fdhTransaction.upsert).toHaveBeenCalledTimes(2);
  });
});

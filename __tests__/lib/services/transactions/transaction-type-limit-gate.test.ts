// @vitest-environment node

import { beforeEach, describe, it, expect, vi } from "vitest";
import { MobileUserContext, TransferType, LimitTransactionType } from "@prisma/client";
import { classifyTransactionType } from "@/lib/services/transactions/transaction-type-limit-gate";

describe("classifyTransactionType", () => {
  it("returns null when the source account is not MOBILE_BANKING", () => {
    const result = classifyTransactionType({
      sourceAccountContext: MobileUserContext.WALLET,
      transferType: TransferType.FDH_BANK,
    });
    expect(result).toBeNull();
  });

  it("classifies FDH_BANK", () => {
    const result = classifyTransactionType({
      sourceAccountContext: MobileUserContext.MOBILE_BANKING,
      transferType: TransferType.FDH_BANK,
    });
    expect(result).toBe(LimitTransactionType.FDH_BANK);
  });

  it("classifies EXTERNAL_BANK", () => {
    const result = classifyTransactionType({
      sourceAccountContext: MobileUserContext.MOBILE_BANKING,
      transferType: TransferType.EXTERNAL_BANK,
    });
    expect(result).toBe(LimitTransactionType.EXTERNAL_BANK);
  });

  it("classifies FDH_WALLET", () => {
    const result = classifyTransactionType({
      sourceAccountContext: MobileUserContext.MOBILE_BANKING,
      transferType: TransferType.FDH_WALLET,
    });
    expect(result).toBe(LimitTransactionType.FDH_WALLET);
  });

  it("classifies EXTERNAL_WALLET", () => {
    const result = classifyTransactionType({
      sourceAccountContext: MobileUserContext.MOBILE_BANKING,
      transferType: TransferType.EXTERNAL_WALLET,
    });
    expect(result).toBe(LimitTransactionType.EXTERNAL_WALLET);
  });

  it("classifies SELF", () => {
    const result = classifyTransactionType({
      sourceAccountContext: MobileUserContext.MOBILE_BANKING,
      transferType: TransferType.SELF,
    });
    expect(result).toBe(LimitTransactionType.SELF);
  });

  it("classifies as BILLERS when isBillerOrAirtime is true, regardless of transferType", () => {
    const result = classifyTransactionType({
      sourceAccountContext: MobileUserContext.MOBILE_BANKING,
      isBillerOrAirtime: true,
    });
    expect(result).toBe(LimitTransactionType.BILLERS);
  });

  it("returns null when transferType is missing and it's not a biller/airtime transaction", () => {
    const result = classifyTransactionType({
      sourceAccountContext: MobileUserContext.MOBILE_BANKING,
    });
    expect(result).toBeNull();
  });
});
import { Prisma } from "@prisma/client";

const { Decimal } = Prisma;

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    transactionTypeLimit: {
      findUnique: vi.fn(),
    },
    fdhTransaction: {
      aggregate: vi.fn(),
    },
  },
}));

import { prisma } from "@/lib/db/prisma";
import { checkTransactionTypeLimit, LimitField } from "@/lib/services/transactions/transaction-type-limit-gate";

function mockAggregate(total: string) {
  (prisma.fdhTransaction.aggregate as any).mockResolvedValue({ _sum: { amount: new Decimal(total) } });
}

describe("checkTransactionTypeLimit", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("is valid when the source account context is not MOBILE_BANKING (out of scope)", async () => {
    const result = await checkTransactionTypeLimit({
      accountNumber: "10000448",
      categoryId: "1001",
      sourceAccountContext: MobileUserContext.WALLET,
      transferType: TransferType.FDH_BANK,
      amount: new Decimal(500),
    });
    expect(result.valid).toBe(true);
    expect(prisma.transactionTypeLimit.findUnique).not.toHaveBeenCalled();
  });

  it("is valid when there is no categoryId", async () => {
    const result = await checkTransactionTypeLimit({
      accountNumber: "10000448",
      categoryId: null,
      sourceAccountContext: MobileUserContext.MOBILE_BANKING,
      transferType: TransferType.FDH_BANK,
      amount: new Decimal(500),
    });
    expect(result.valid).toBe(true);
  });

  it("is valid (unconfigured) when no TransactionTypeLimit row exists for the category/type pair", async () => {
    (prisma.transactionTypeLimit.findUnique as any).mockResolvedValue(null);
    const result = await checkTransactionTypeLimit({
      accountNumber: "10000448",
      categoryId: "1001",
      sourceAccountContext: MobileUserContext.MOBILE_BANKING,
      transferType: TransferType.FDH_BANK,
      amount: new Decimal(500),
    });
    expect(result.valid).toBe(true);
  });

  it("rejects when the amount exceeds a configured maxTransactionAmount", async () => {
    (prisma.transactionTypeLimit.findUnique as any).mockResolvedValue({
      maxTransactionAmount: new Decimal(1000),
      dailyLimit: new Decimal(0),
      weeklyLimit: new Decimal(0),
      monthlyLimit: new Decimal(0),
    });
    const result = await checkTransactionTypeLimit({
      accountNumber: "10000448",
      categoryId: "1001",
      sourceAccountContext: MobileUserContext.MOBILE_BANKING,
      transferType: TransferType.FDH_BANK,
      amount: new Decimal(1500),
    });
    expect(result.valid).toBe(false);
    expect(result.field).toBe(LimitField.MAX_TRANSACTION);
    expect(result.limit).toBe("1000");
    expect(prisma.fdhTransaction.aggregate).not.toHaveBeenCalled();
  });

  it("rejects when today's spend plus this transaction would exceed a configured dailyLimit", async () => {
    (prisma.transactionTypeLimit.findUnique as any).mockResolvedValue({
      maxTransactionAmount: new Decimal(0),
      dailyLimit: new Decimal(1000),
      weeklyLimit: new Decimal(0),
      monthlyLimit: new Decimal(0),
    });
    mockAggregate("800");
    const result = await checkTransactionTypeLimit({
      accountNumber: "10000448",
      categoryId: "1001",
      sourceAccountContext: MobileUserContext.MOBILE_BANKING,
      transferType: TransferType.FDH_BANK,
      amount: new Decimal(500),
    });
    expect(result.valid).toBe(false);
    expect(result.field).toBe(LimitField.DAILY);
    expect(result.limit).toBe("1000");
  });

  it("allows the transaction when spend stays within every configured window", async () => {
    (prisma.transactionTypeLimit.findUnique as any).mockResolvedValue({
      maxTransactionAmount: new Decimal(5000),
      dailyLimit: new Decimal(1000),
      weeklyLimit: new Decimal(3000),
      monthlyLimit: new Decimal(9000),
    });
    mockAggregate("100");
    const result = await checkTransactionTypeLimit({
      accountNumber: "10000448",
      categoryId: "1001",
      sourceAccountContext: MobileUserContext.MOBILE_BANKING,
      transferType: TransferType.FDH_BANK,
      amount: new Decimal(500),
    });
    expect(result.valid).toBe(true);
  });

  it("filters BILLERS spend by both BILL_PAYMENT and AIRTIME transaction types", async () => {
    (prisma.transactionTypeLimit.findUnique as any).mockResolvedValue({
      maxTransactionAmount: new Decimal(0),
      dailyLimit: new Decimal(1000),
      weeklyLimit: new Decimal(0),
      monthlyLimit: new Decimal(0),
    });
    mockAggregate("200");
    await checkTransactionTypeLimit({
      accountNumber: "10000448",
      categoryId: "1001",
      sourceAccountContext: MobileUserContext.MOBILE_BANKING,
      isBillerOrAirtime: true,
      amount: new Decimal(100),
    });
    const call = vi.mocked(prisma.fdhTransaction.aggregate).mock.calls[0][0] as any;
    expect(call.where.type.in).toEqual(["BILL_PAYMENT", "AIRTIME"]);
  });

  it("filters non-BILLERS spend by the matching transferType", async () => {
    (prisma.transactionTypeLimit.findUnique as any).mockResolvedValue({
      maxTransactionAmount: new Decimal(0),
      dailyLimit: new Decimal(1000),
      weeklyLimit: new Decimal(0),
      monthlyLimit: new Decimal(0),
    });
    mockAggregate("200");
    await checkTransactionTypeLimit({
      accountNumber: "10000448",
      categoryId: "1001",
      sourceAccountContext: MobileUserContext.MOBILE_BANKING,
      transferType: TransferType.EXTERNAL_BANK,
      amount: new Decimal(100),
    });
    const call = vi.mocked(prisma.fdhTransaction.aggregate).mock.calls[0][0] as any;
    expect(call.where.transferType).toBe("EXTERNAL_BANK");
  });
});

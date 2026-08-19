// @vitest-environment node

import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    mobileUserAccount: {
      findFirst: vi.fn(),
    },
    fdhTransaction: {
      create: vi.fn(),
      update: vi.fn(),
    },
    biller: {
      findMany: vi.fn(),
    },
  },
}));

vi.mock("@/lib/services/core-banking", () => ({
  getActiveCoreService: vi.fn(),
}));

vi.mock("@/lib/services/billers/biller-service", () => ({
  billerService: {
    processPayment: vi.fn().mockResolvedValue({ ok: true, data: { reference: "ESB-1" } }),
  },
}));

vi.mock("@/lib/services/billers/biller-cache-service", () => ({
  BillerCacheService: {
    getBySlug: vi.fn().mockResolvedValue({ name: "Test Biller", suspenseAccount: "BILLER-SUSPENSE" }),
  },
}));

vi.mock("@/lib/services/configuration-service", () => ({
  ConfigurationService: {
    getRegion: vi.fn().mockResolvedValue("malawi"),
    getWalletSuspenseAccount: vi.fn().mockResolvedValue("WALLET-SUSPENSE"),
  },
}));

vi.mock("@/lib/utils/reference-generator", () => ({
  generateTransactionReference: vi.fn().mockReturnValue("REF-BILLER-1"),
}));

vi.mock("@/lib/services/transactions/transaction-type-limit-gate", () => ({
  checkTransactionTypeLimit: vi.fn().mockResolvedValue({ valid: true }),
}));

import { prisma } from "@/lib/db/prisma";
import { getActiveCoreService } from "@/lib/services/core-banking";
import { checkTransactionTypeLimit } from "@/lib/services/transactions/transaction-type-limit-gate";
import { billersResolvers } from "@/lib/graphql/schema/resolvers/billers";

const sourceAccount = {
  id: 1,
  accountNumber: "10000448",
  mobileUserId: 42,
  context: "MOBILE_BANKING",
  categoryId: "1001",
  currency: "MWK",
};

beforeEach(() => {
  vi.clearAllMocks();
  (prisma.mobileUserAccount.findFirst as any).mockResolvedValue(sourceAccount);
  (prisma.fdhTransaction.create as any).mockImplementation(async (args: any) => ({ id: "tx-1", ...args.data }));
  vi.mocked(checkTransactionTypeLimit).mockResolvedValue({ valid: true });
});

describe("billerPayment resolver", () => {
  it("blocks the payment and never calls the core service when checkTransactionTypeLimit rejects it", async () => {
    vi.mocked(checkTransactionTypeLimit).mockResolvedValueOnce({
      valid: false,
      reason: "Transaction would exceed the BILLERS daily limit",
      limit: "1000",
    });
    const transferFunds = vi.fn();
    vi.mocked(getActiveCoreService).mockResolvedValue({ transferFunds } as any);

    const result = await billersResolvers.Mutation.billerPayment(
      undefined,
      { input: { billerType: "TEST_BILLER", accountNumber: "CUST-1", amount: "500", debitAccount: sourceAccount.accountNumber } },
      { userId: 42 } as any
    );

    expect(result.success).toBe(false);
    expect(result.message).toMatch(/BILLERS daily limit/);
    expect(transferFunds).not.toHaveBeenCalled();
  });

  it("proceeds to fund reservation when checkTransactionTypeLimit allows it", async () => {
    const transferFunds = vi.fn().mockResolvedValue({ success: true, coreReference: "T24-BILLER-1" });
    vi.mocked(getActiveCoreService).mockResolvedValue({ transferFunds } as any);

    await billersResolvers.Mutation.billerPayment(
      undefined,
      { input: { billerType: "TEST_BILLER", accountNumber: "CUST-1", amount: "500", debitAccount: sourceAccount.accountNumber } },
      { userId: 42 } as any
    );

    expect(transferFunds).toHaveBeenCalledTimes(1);
  });
});

describe("availableBillers resolver", () => {
  it("maps supportsAccountLookup to true when the biller has an active LOOKUP endpoint", async () => {
    (prisma.biller.findMany as any).mockResolvedValue([
      {
        slug: "LWB_POSTPAID",
        name: "Lilongwe Water Board",
        displayName: "LWB Water Bill",
        description: null,
        currency: "MWK",
        endpoints: [{ id: "ep-1" }],
      },
    ]);

    const result = await billersResolvers.Query.availableBillers(undefined, {}, {} as any);

    expect(result[0].supportsAccountLookup).toBe(true);
    // Verify the exact Prisma filter includes LOOKUP + isActive check
    const findManyCallArg = (prisma.biller.findMany as any).mock.calls[0][0];
    expect(findManyCallArg).toEqual(
      expect.objectContaining({
        include: {
          endpoints: { where: { endpointType: "LOOKUP", isActive: true }, select: { id: true } },
        },
      })
    );
  });

  it("maps supportsAccountLookup to false when the biller has no LOOKUP endpoint", async () => {
    (prisma.biller.findMany as any).mockResolvedValue([
      {
        slug: "REGISTER_GENERAL",
        name: "Register General",
        displayName: "Register General",
        description: null,
        currency: "MWK",
        endpoints: [],
      },
    ]);

    const result = await billersResolvers.Query.availableBillers(undefined, {}, {} as any);

    expect(result[0].supportsAccountLookup).toBe(false);
    // Verify the exact Prisma filter includes LOOKUP + isActive check
    const findManyCallArg = (prisma.biller.findMany as any).mock.calls[0][0];
    expect(findManyCallArg).toEqual(
      expect.objectContaining({
        include: {
          endpoints: { where: { endpointType: "LOOKUP", isActive: true }, select: { id: true } },
        },
      })
    );
  });
});

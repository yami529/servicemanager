// @vitest-environment node

import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    workflowExecution: {
      findUnique: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      create: vi.fn(),
    },
    workflowStep: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
    },
    workflow: {
      findUnique: vi.fn(),
    },
    mobileUser: {
      findUnique: vi.fn(),
    },
    mobileUserAccount: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    fdhTransaction: {
      create: vi.fn(),
      update: vi.fn(),
      findMany: vi.fn(),
      findUnique: vi.fn(),
    },
    billerTransaction: {
      findMany: vi.fn(),
      update: vi.fn(),
    },
    biller: {
      findUnique: vi.fn(),
    },
    billerEndpoint: {
      findUnique: vi.fn(),
    },
    provider: {
      findFirst: vi.fn(),
    },
  },
}));

vi.mock("@/lib/redis/client", () => ({
  redisClient: {
    getPublisher: vi.fn(),
  },
}));

vi.mock("@/lib/services/configuration-service", () => ({
  ConfigurationService: {
    getRegion: vi.fn().mockResolvedValue("malawi"),
    getOutboundSuspenseAccount: vi.fn().mockResolvedValue("OUTBOUND-SUSPENSE"),
  },
}));

vi.mock("@/lib/services/notifications", () => ({
  notificationService: {
    sendOTP: vi.fn().mockResolvedValue({ channels: ["sms"] }),
  },
}));

vi.mock("@/lib/audit", () => ({
  AuditStatus: { SUCCESS: "SUCCESS", FAILURE: "FAILURE", PENDING: "PENDING" },
  AuditUserType: { ADMIN: "ADMIN", SYSTEM: "SYSTEM" },
  auditLogger: {
    log: vi.fn(),
    logTransaction: vi.fn(),
  },
}));

vi.mock("@/lib/services/core-banking", () => ({
  getActiveCoreService: vi.fn().mockResolvedValue({
    transferFunds: vi.fn().mockResolvedValue({ success: true, coreReference: "REF" }),
  }),
}));

vi.mock("@/lib/services/billers/fund-reservation", () => ({
  reserveBillerFunds: vi.fn(),
  releaseBillerFunds: vi.fn(),
  resolveBillerSuspenseAccount: vi.fn(),
}));

vi.mock("@/lib/services/billers/biller-service", () => ({
  billerService: {
    executeById: vi.fn(),
    processPayment: vi.fn(),
  },
}));

vi.mock("@/lib/services/billers/transactions", () => ({
  billerTransactionService: {
    createTransaction: vi.fn().mockResolvedValue({ id: "biller-tx-1" }),
    completeTransaction: vi.fn().mockResolvedValue({ id: "biller-tx-1" }),
    failTransaction: vi.fn().mockResolvedValue({ id: "biller-tx-1" }),
  },
}));

vi.mock("@/lib/services/wallet-transaction-service", () => ({
  walletTransactionService: {
    prepareWalletToBillerTransfer: vi.fn(),
    releaseWalletToBillerTransfer: vi.fn(),
  },
}));

vi.mock("@/lib/services/fund-reservation-service", () => ({
  FundReservationService: {
    holdFunds: vi.fn(),
    releaseFunds: vi.fn(),
  },
}));

vi.mock("@/lib/services/billers/biller-cache-service", () => ({
  BillerCacheService: {
    getBySlug: vi.fn().mockResolvedValue({
      id: "biller-1",
      name: "Test Biller",
      slug: "TEST_BILLER",
      suspenseAccount: "BILLER-SUSPENSE",
    }),
    getEndpoints: vi.fn().mockResolvedValue([]),
  },
}));

vi.mock("@/lib/events/account-events", () => ({
  accountEvents: {
    emit: vi.fn(),
  },
  AccountEvent: {
    TRANSACTION_COMPLETED: "TRANSACTION_COMPLETED",
    TRANSACTION_FAILED: "TRANSACTION_FAILED",
  },
}));

vi.mock("@/lib/services/background/enqueue-balance-sync", () => ({
  enqueueBalanceSync: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/services/workflow/session-store", () => ({
  workflowSessionStore: {
    getContext: vi.fn(),
    setContext: vi.fn().mockResolvedValue(undefined),
    updateContext: vi.fn().mockResolvedValue(undefined),
    extendSession: vi.fn().mockResolvedValue(undefined),
    clearSession: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock("@/lib/services/workflow/validation-service-dispatcher", () => ({
  validationServiceDispatcher: {
    dispatch: vi.fn().mockResolvedValue({ success: true }),
  },
}));

import { workflowExecutor } from "@/lib/services/workflow/workflow-executor";
import { prisma } from "@/lib/db/prisma";
import { redisClient } from "@/lib/redis/client";
import { workflowSessionStore } from "@/lib/services/workflow/session-store";
import {
  reserveBillerFunds,
  releaseBillerFunds,
  resolveBillerSuspenseAccount,
} from "@/lib/services/billers/fund-reservation";
import { billerService } from "@/lib/services/billers/biller-service";

const mockRedis = {
  get: vi.fn(),
  set: vi.fn().mockResolvedValue("OK"),
  setex: vi.fn().mockResolvedValue("OK"),
  del: vi.fn().mockResolvedValue(1),
  keys: vi.fn().mockResolvedValue([]),
  expire: vi.fn().mockResolvedValue(1),
  exists: vi.fn().mockResolvedValue(1),
  ttl: vi.fn().mockResolvedValue(3600),
};

function setupBaseMocks() {
  vi.mocked(redisClient.getPublisher).mockReturnValue(mockRedis as any);
  mockRedis.get.mockResolvedValue("{}");

  vi.mocked(prisma.workflowExecution.findUnique).mockResolvedValue({
    id: "exec-1",
    workflowId: "wf-1",
    userId: "1",
    sessionId: "sess-1",
    status: "IN_PROGRESS",
    currentStepId: "step-1",
  } as any);

  vi.mocked(prisma.workflowStep.findUnique).mockResolvedValue({
    id: "step-1",
    workflowId: "wf-1",
    type: "BILL_TRANSACTION",
    order: 1,
    config: {
      billerType: "TEST_BILLER",
      endpointId: "endpoint-1",
      reserveAmount: true,
      parameterMapping: {
        amount: "{{ amount }}",
        debitAccount: "{{ debitAccount }}",
        accountNumber: "{{ accountNumber }}",
        currency: "{{ currency }}",
      },
    },
    isActive: true,
    executionMode: "SERVER_SYNC",
    triggerTiming: "AFTER_STEP",
  } as any);

  vi.mocked(prisma.workflowStep.findMany).mockResolvedValue([
    { id: "step-1" } as any,
    { id: "step-2" } as any,
  ]);

  vi.mocked(workflowSessionStore.getContext).mockResolvedValue({
    amount: "1,000.00",
    debitAccount: "ACC-001",
    accountNumber: "CUST-123",
    currency: "MWK",
  });

  vi.mocked(prisma.mobileUserAccount.findFirst).mockResolvedValue({
    id: "acc-1",
    accountNumber: "ACC-001",
    mobileUserId: 1,
    frozen: false,
    isActive: true,
    context: "MOBILE_BANKING",
    isPrimary: true,
  } as any);

  vi.mocked(resolveBillerSuspenseAccount).mockResolvedValue("BILLER-SUSPENSE");

  vi.mocked(reserveBillerFunds).mockResolvedValue({
    success: true,
    reference: "RESERVE-REF-1",
    isWalletSource: false,
    sourceAccountRecord: {
      id: "acc-1",
      accountNumber: "ACC-001",
      mobileUserId: 1,
      context: "MOBILE_BANKING",
    } as any,
  });

  vi.mocked(billerService.executeById).mockResolvedValue({
    ok: true,
    status: 200,
    raw: "",
    data: { message: "Payment successful", reference: "BILLER-REF-1" },
  });

  vi.mocked(releaseBillerFunds).mockResolvedValue({
    success: true,
    reference: "RELEASE-REF-1",
  });

  vi.mocked(prisma.fdhTransaction.create).mockResolvedValue({
    id: "fdh-tx-1",
    reference: "RESERVE-REF-1",
    status: "PENDING",
  } as any);

  vi.mocked(prisma.fdhTransaction.update).mockResolvedValue({
    id: "fdh-tx-1",
    reference: "RESERVE-REF-1",
    status: "COMPLETED",
  } as any);

  vi.mocked(prisma.workflowExecution.updateMany).mockResolvedValue({ count: 1 } as any);
  vi.mocked(prisma.fdhTransaction.findMany).mockResolvedValue([]);
  vi.mocked(prisma.billerTransaction.findMany).mockResolvedValue([]);
}

beforeEach(() => {
  vi.clearAllMocks();
  setupBaseMocks();
});

describe("WorkflowExecutor - BILL_TRANSACTION", () => {
  describe("executeStep", () => {
    it("successful bill payment with reserveAmount: true reserves, executes, and does not release funds", async () => {
      const result = await workflowExecutor.executeStep(
        "exec-1",
        "step-1",
        {},
        "AFTER_STEP" as any
      );

      expect(result.success).toBe(true);
      expect(result.shouldProceed).toBe(true);

      expect(resolveBillerSuspenseAccount).toHaveBeenCalledWith("biller-1");
      expect(reserveBillerFunds).toHaveBeenCalledWith(
        expect.objectContaining({
          sourceAccountNumber: "ACC-001",
          amount: 1000,
          currency: "MWK",
          suspenseAccount: "BILLER-SUSPENSE",
        })
      );

      expect(billerService.executeById).toHaveBeenCalledWith(
        "endpoint-1",
        expect.objectContaining({
          amount: 1000,
          debitAccount: "BILLER-SUSPENSE",
          externalTxnId: "RESERVE-REF-1",
        })
      );

      // On success, funds stay in suspense as settlement; they are not released.
      expect(releaseBillerFunds).not.toHaveBeenCalled();
    });

    it("failed bill payment after reservation reverses the held funds", async () => {
      vi.mocked(billerService.executeById).mockResolvedValue({
        ok: false,
        error: "Biller rejected payment",
        status: 500,
      });
      vi.mocked(releaseBillerFunds).mockResolvedValue({ success: true, reference: "REL-1" });

      const result = await workflowExecutor.executeStep(
        "exec-1",
        "step-1",
        {},
        "AFTER_STEP" as any
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain("Biller rejected payment");
      expect(result.error).toContain("Refund status: Success");

      expect(releaseBillerFunds).toHaveBeenCalledWith(
        expect.objectContaining({
          sourceAccountNumber: "ACC-001",
          amount: 1000,
          reference: "RESERVE-REF-1",
          suspenseAccount: "BILLER-SUSPENSE",
          isWalletSource: false,
        })
      );
    });

    it("failed reservation does not call releaseBillerFunds and returns the reservation error", async () => {
      vi.mocked(reserveBillerFunds).mockResolvedValue({
        success: false,
        error: "Insufficient funds",
        isWalletSource: false,
      });

      const result = await workflowExecutor.executeStep(
        "exec-1",
        "step-1",
        {},
        "AFTER_STEP" as any
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain("Insufficient funds");
      expect(result.shouldProceed).toBe(false);

      expect(reserveBillerFunds).toHaveBeenCalledTimes(1);
      expect(billerService.executeById).not.toHaveBeenCalled();
      expect(releaseBillerFunds).not.toHaveBeenCalled();
    });

    it("failed biller API call after reservation releases funds and returns failure with refund status", async () => {
      vi.mocked(billerService.executeById).mockResolvedValue({
        ok: false,
        error: "Biller API timeout",
        status: 504,
      });

      const result = await workflowExecutor.executeStep(
        "exec-1",
        "step-1",
        {},
        "AFTER_STEP" as any
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain("Biller API timeout");
      expect(result.error).toContain("Refund status: Success");
      expect(result.shouldProceed).toBe(false);

      expect(reserveBillerFunds).toHaveBeenCalledTimes(1);
      expect(billerService.executeById).toHaveBeenCalledTimes(1);
      expect(releaseBillerFunds).toHaveBeenCalledWith(
        expect.objectContaining({
          sourceAccountNumber: "ACC-001",
          amount: 1000,
          reference: "RESERVE-REF-1",
          suspenseAccount: "BILLER-SUSPENSE",
          isWalletSource: false,
        })
      );
    });

    it("failed biller API call reports failed refund status when release fails", async () => {
      vi.mocked(billerService.executeById).mockResolvedValue({
        ok: false,
        error: "Biller API timeout",
        status: 504,
      });

      vi.mocked(releaseBillerFunds).mockResolvedValue({
        success: false,
        error: "Release failed",
      });

      const result = await workflowExecutor.executeStep(
        "exec-1",
        "step-1",
        {},
        "AFTER_STEP" as any
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain("Biller API timeout");
      expect(result.error).toContain("Refund status: Failed");
    });

    it("successful wallet-funded bill payment looks up the FdhTransaction created by reserveBillerFunds instead of creating a new one", async () => {
      vi.mocked(prisma.mobileUserAccount.findFirst).mockResolvedValue({
        id: "wallet-acc-1",
        accountNumber: "ACC-001",
        mobileUserId: 1,
        frozen: false,
        isActive: true,
        context: "WALLET",
        isPrimary: true,
      } as any);

      vi.mocked(reserveBillerFunds).mockResolvedValue({
        success: true,
        reference: "WALLET-RESERVE-REF-1",
        isWalletSource: true,
        sourceAccountRecord: {
          id: "wallet-acc-1",
          accountNumber: "ACC-001",
          mobileUserId: 1,
          context: "WALLET",
        } as any,
      });

      vi.mocked(prisma.fdhTransaction.findUnique).mockResolvedValue({
        id: "fdh-tx-wallet-1",
        reference: "WALLET-RESERVE-REF-1",
        status: "PENDING",
      } as any);

      const result = await workflowExecutor.executeStep(
        "exec-1",
        "step-1",
        {},
        "AFTER_STEP" as any
      );

      expect(result.success).toBe(true);
      expect(result.shouldProceed).toBe(true);

      expect(prisma.fdhTransaction.findUnique).toHaveBeenCalledWith({
        where: { reference: "WALLET-RESERVE-REF-1" },
      });
      expect(prisma.fdhTransaction.create).not.toHaveBeenCalled();
      expect(prisma.fdhTransaction.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: "fdh-tx-wallet-1" },
          data: expect.objectContaining({ status: "COMPLETED" }),
        })
      );
      expect(releaseBillerFunds).not.toHaveBeenCalled();
    });

    it("failed wallet-funded bill payment looks up the FdhTransaction, releases funds, and updates it to FAILED without crashing", async () => {
      vi.mocked(prisma.mobileUserAccount.findFirst).mockResolvedValue({
        id: "wallet-acc-1",
        accountNumber: "ACC-001",
        mobileUserId: 1,
        frozen: false,
        isActive: true,
        context: "WALLET",
        isPrimary: true,
      } as any);

      vi.mocked(reserveBillerFunds).mockResolvedValue({
        success: true,
        reference: "WALLET-RESERVE-REF-2",
        isWalletSource: true,
        sourceAccountRecord: {
          id: "wallet-acc-1",
          accountNumber: "ACC-001",
          mobileUserId: 1,
          context: "WALLET",
        } as any,
      });

      vi.mocked(prisma.fdhTransaction.findUnique).mockResolvedValue({
        id: "fdh-tx-wallet-2",
        reference: "WALLET-RESERVE-REF-2",
        status: "PENDING",
      } as any);

      vi.mocked(billerService.executeById).mockResolvedValue({
        ok: false,
        error: "Biller rejected payment",
        status: 500,
      });

      const result = await workflowExecutor.executeStep(
        "exec-1",
        "step-1",
        {},
        "AFTER_STEP" as any
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain("Biller rejected payment");

      expect(releaseBillerFunds).toHaveBeenCalledWith(
        expect.objectContaining({
          sourceAccountNumber: "ACC-001",
          reference: "WALLET-RESERVE-REF-2",
          isWalletSource: true,
        })
      );
      expect(prisma.fdhTransaction.create).not.toHaveBeenCalled();
      expect(prisma.fdhTransaction.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: "fdh-tx-wallet-2" },
          data: expect.objectContaining({ status: "FAILED" }),
        })
      );
    });
  });
});

// @vitest-environment node

import { describe, it, expect, vi, beforeEach } from "vitest";
import { GraphQLError } from "graphql";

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
      aggregate: vi.fn(),
      count: vi.fn(),
    },
    workflow: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    mobileUser: {
      findUnique: vi.fn(),
    },
    mobileUserAccount: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    appScreenPageWorkflow: {
      findFirst: vi.fn(),
    },
    fdhTransaction: {
      create: vi.fn(),
      update: vi.fn(),
      findMany: vi.fn(),
    },
    billerTransaction: {
      findMany: vi.fn(),
      update: vi.fn(),
    },
    biller: {
      findUnique: vi.fn(),
    },
    externalBank: {
      findUnique: vi.fn(),
    },
    provider: {
      findFirst: vi.fn(),
    },
    systemConfiguration: {
      findUnique: vi.fn(),
    },
    backgroundJob: {
      create: vi.fn().mockResolvedValue({ id: "job-1" }),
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
    getOutboundSuspenseAccount: vi.fn().mockResolvedValue("SUSPENSE"),
    getDefaultCurrency: vi.fn().mockResolvedValue("MWK"),
  },
}));

vi.mock("@/lib/services/notifications", () => ({
  notificationService: {
    sendOTP: vi.fn().mockResolvedValue({ channels: ["sms"] }),
  },
}));

vi.mock("@/lib/audit", () => ({
  AuditStatus: { SUCCESS: "SUCCESS", FAILURE: "FAILURE" },
  AuditUserType: { ADMIN: "ADMIN", SYSTEM: "SYSTEM" },
  auditLogger: {
    log: vi.fn(),
    logTransaction: vi.fn(),
  },
}));

vi.mock("@/lib/services/core-banking", () => ({
  getActiveCoreService: vi.fn().mockResolvedValue({
    transferFunds: vi.fn().mockResolvedValue({ success: true, coreReference: "REF" }),
    invalidateBalance: vi.fn().mockResolvedValue("OK"),
  }),
}));

vi.mock("@/lib/services/transactions/transaction-type-limit-gate", () => ({
  checkTransactionTypeLimit: vi.fn().mockResolvedValue({ valid: true }),
}));

vi.mock("@/lib/services/fund-reservation-service", () => ({
  FundReservationService: {
    holdFunds: vi.fn(),
    releaseFunds: vi.fn(),
  },
}));

import { workflowExecutor } from "@/lib/services/workflow/workflow-executor";
import { FundReservationService } from "@/lib/services/fund-reservation-service";
import { checkTransactionTypeLimit } from "@/lib/services/transactions/transaction-type-limit-gate";
import { getActiveCoreService } from "@/lib/services/core-banking";
import { workflowExecutionResolvers } from "@/lib/graphql/schema/resolvers/workflowExecution";
import { prisma } from "@/lib/db/prisma";
import { redisClient } from "@/lib/redis/client";

const mockRedis = {
  get: vi.fn(),
  set: vi.fn().mockResolvedValue("OK"),
  setex: vi.fn().mockResolvedValue("OK"),
  del: vi.fn().mockResolvedValue(1),
  keys: vi.fn().mockResolvedValue([]),
  expire: vi.fn().mockResolvedValue(1),
  exists: vi.fn().mockResolvedValue(1),
  ttl: vi.fn().mockResolvedValue(3600),
  invalidateBalance: vi.fn().mockResolvedValue("OK"),
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(redisClient.getPublisher).mockReturnValue(mockRedis as any);
  mockRedis.get.mockResolvedValue("{}");
});

describe("WorkflowExecutor", () => {
  describe("executeStep", () => {
    it("rejects a step from a different workflow", async () => {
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
        workflowId: "wf-2",
        type: "FORM",
        order: 1,
        config: {},
        isActive: true,
        executionMode: "CLIENT_ONLY",
        triggerTiming: "AFTER_STEP",
      } as any);

      await expect(
        workflowExecutor.executeStep("exec-1", "step-1", {}, "AFTER_STEP" as any)
      ).rejects.toThrow("Step does not belong to this workflow execution");
    });

    it("rejects a non-current step", async () => {
      vi.mocked(prisma.workflowExecution.findUnique).mockResolvedValue({
        id: "exec-1",
        workflowId: "wf-1",
        userId: "1",
        sessionId: "sess-1",
        status: "IN_PROGRESS",
        currentStepId: "step-1",
      } as any);

      vi.mocked(prisma.workflowStep.findUnique).mockResolvedValue({
        id: "step-2",
        workflowId: "wf-1",
        type: "FORM",
        order: 2,
        config: {},
        isActive: true,
        executionMode: "CLIENT_ONLY",
        triggerTiming: "AFTER_STEP",
      } as any);

      await expect(
        workflowExecutor.executeStep("exec-1", "step-2", {}, "AFTER_STEP" as any)
      ).rejects.toThrow("Expected current step step-1, but received step-2");
    });

    it("returns cancellation response when execution was cancelled during a client-only step", async () => {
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
        type: "FORM",
        order: 1,
        config: {},
        isActive: true,
        executionMode: "CLIENT_ONLY",
        triggerTiming: "AFTER_STEP",
      } as any);

      vi.mocked(prisma.workflowStep.findMany).mockResolvedValue([
        {
          id: "step-2",
          workflowId: "wf-1",
          order: 2,
          isActive: true,
        },
      ] as any);

      // Simulate cancellation happening while the step was in flight.
      vi.mocked(prisma.workflowExecution.updateMany).mockResolvedValue({ count: 0 } as any);
      vi.mocked(prisma.fdhTransaction.findMany).mockResolvedValue([]);
      vi.mocked(prisma.billerTransaction.findMany).mockResolvedValue([]);

      const result = await workflowExecutor.executeStep(
        "exec-1",
        "step-1",
        {},
        "AFTER_STEP" as any
      );

      expect(result.success).toBe(false);
      expect(result.structuredError?.code).toBe("WORKFLOW_CANCELLED");
      expect(prisma.workflowExecution.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: "exec-1", status: "IN_PROGRESS" },
        })
      );
    });

    it("blocks debits from another user's source account", async () => {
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
        type: "POST_TRANSACTION",
        order: 1,
        config: {
          parameterMapping: {
            fromAccountNumber: "{{ fromAccountNumber }}",
            toAccountNumber: "{{ toAccountNumber }}",
            amount: "{{ amount }}",
            currency: "{{ currency }}",
          },
        },
        isActive: true,
        executionMode: "SERVER_SYNC",
        triggerTiming: "BOTH",
      } as any);

      mockRedis.get.mockResolvedValue(
        JSON.stringify({
          fromAccountNumber: "ACC-001",
          toAccountNumber: "ACC-002",
          amount: "1,000.00",
          currency: "MWK",
        })
      );

      vi.mocked(prisma.mobileUserAccount.findFirst).mockResolvedValue({
        id: "acc-1",
        accountNumber: "ACC-001",
        mobileUserId: 999,
        frozen: false,
        isActive: true,
        context: "MOBILE_BANKING",
      } as any);

      const result = await workflowExecutor.executeStep(
        "exec-1",
        "step-1",
        {},
        "AFTER_STEP" as any
      );

      expect(result.success).toBe(false);
      expect(result.structuredError?.code).toBe("ACCOUNT_NOT_OWNED");
    });

    it("persists the transaction result when a successful trigger step is the last step in the workflow", async () => {
      // In-memory stand-in for the Redis-backed session store, so the
      // `${stepKey}_result` written by executeStep is actually readable back.
      let storedContext: Record<string, any> = {};
      mockRedis.get.mockImplementation(async () => JSON.stringify(storedContext));
      mockRedis.setex.mockImplementation(async (_key: string, _ttl: number, value: string) => {
        storedContext = JSON.parse(value);
        return "OK";
      });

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
        type: "API_CALL",
        order: 1,
        config: {},
        isActive: true,
        executionMode: "SERVER_SYNC",
        triggerTiming: "AFTER_STEP",
        triggerEndpoint: "https://example.test/api/pay",
        triggerConfig: {},
        timeoutMs: 5000,
      } as any);

      // Only step in the workflow -> no next step -> hits the inline
      // "no more steps, complete workflow" branch.
      vi.mocked(prisma.workflowStep.findMany).mockResolvedValue([
        { id: "step-1", workflowId: "wf-1", order: 1, isActive: true },
      ] as any);

      vi.mocked(prisma.mobileUserAccount.findFirst).mockResolvedValue(null);
      vi.mocked(prisma.workflowExecution.updateMany).mockResolvedValue({ count: 1 } as any);

      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          success: true,
          transaction: { reference: "REF123" },
          message: "Payment completed",
        }),
      } as any);

      const result = await workflowExecutor.executeStep(
        "exec-1",
        "step-1",
        {},
        "AFTER_STEP" as any
      );

      expect(result.success).toBe(true);

      const completionCall = vi
        .mocked(prisma.workflowExecution.updateMany)
        .mock.calls.find(([args]: any) => args.data?.status === "COMPLETED");

      expect(completionCall).toBeDefined();
      expect(completionCall![0].data.finalResult).toBeDefined();
    });
  });

  describe("FDH_BANK transfer money-movement", () => {
    function setupFdhBankStep() {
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
        type: "POST_TRANSACTION",
        order: 1,
        config: {
          transferType: "FDH_BANK",
          parameterMapping: {
            fromAccountNumber: "{{ fromAccountNumber }}",
            toAccountNumber: "{{ toAccountNumber }}",
            amount: "{{ amount }}",
            currency: "{{ currency }}",
          },
        },
        isActive: true,
        executionMode: "SERVER_SYNC",
        triggerTiming: "AFTER_STEP",
      } as any);

      mockRedis.get.mockResolvedValue(JSON.stringify({
        fromAccountNumber: "10000448",
        toAccountNumber: "10000629",
        amount: "500",
        currency: "MWK",
        userId: "1",
      }));

      vi.mocked(prisma.mobileUserAccount.findFirst).mockResolvedValue({
        id: 1,
        accountNumber: "10000448",
        mobileUserId: 1,
        context: "MOBILE_BANKING",
        categoryId: "1001",
        isActive: true,
        frozen: false,
        locked: false,
        blocked: false,
      } as any);

      vi.mocked(prisma.workflowStep.findMany).mockResolvedValue([
        { id: "step-1", workflowId: "wf-1", order: 1, isActive: true },
      ] as any);

      vi.mocked(prisma.fdhTransaction.create).mockResolvedValue({ id: "tx-1" } as any);
      vi.mocked(prisma.workflowExecution.updateMany).mockResolvedValue({ count: 1 } as any);
    }

    it("completes the transfer and moves funds when checkTransactionTypeLimit allows it", async () => {
      setupFdhBankStep();
      vi.mocked(checkTransactionTypeLimit).mockResolvedValue({ valid: true });
      const transferFunds = vi.fn().mockResolvedValue({ success: true, coreReference: "T24-1" });
      vi.mocked(getActiveCoreService).mockResolvedValue({
        transferFunds,
        invalidateBalance: vi.fn().mockResolvedValue("OK"),
      } as any);

      const result = await workflowExecutor.executeStep("exec-1", "step-1", {}, "AFTER_STEP" as any);

      expect(result.success).toBe(true);
      expect(transferFunds).toHaveBeenCalledTimes(1);
    });

    it("blocks the transfer and never calls T24 when checkTransactionTypeLimit rejects it", async () => {
      setupFdhBankStep();
      vi.mocked(checkTransactionTypeLimit).mockResolvedValue({
        valid: false,
        reason: "Transaction would exceed the FDH_BANK daily limit",
        limit: "1000",
      });
      const transferFunds = vi.fn();
      vi.mocked(getActiveCoreService).mockResolvedValue({ transferFunds } as any);

      const result = await workflowExecutor.executeStep("exec-1", "step-1", {}, "AFTER_STEP" as any);

      expect(result.success).toBe(false);
      expect(result.error).toMatch(/FDH_BANK daily limit/);
      expect(transferFunds).not.toHaveBeenCalled();
    });
  });

  describe("EXTERNAL_BANK transfer money-movement (mobile-banking source)", () => {
    function setupExternalBankStep() {
      vi.mocked(prisma.workflowExecution.findUnique).mockResolvedValue({
        id: "exec-2",
        workflowId: "wf-1",
        userId: "1",
        sessionId: "sess-2",
        status: "IN_PROGRESS",
        currentStepId: "step-2",
      } as any);

      vi.mocked(prisma.workflowStep.findUnique).mockResolvedValue({
        id: "step-2",
        workflowId: "wf-1",
        type: "POST_TRANSACTION",
        order: 1,
        config: {
          transferType: "EXTERNAL_BANK",
          parameterMapping: {
            fromAccountNumber: "{{ fromAccountNumber }}",
            toAccountNumber: "{{ toAccountNumber }}",
            amount: "{{ amount }}",
            currency: "{{ currency }}",
            bankCode: "{{ bankCode }}",
          },
        },
        isActive: true,
        executionMode: "SERVER_SYNC",
        triggerTiming: "AFTER_STEP",
      } as any);

      mockRedis.get.mockResolvedValue(JSON.stringify({
        fromAccountNumber: "10000448",
        toAccountNumber: "9999888877",
        amount: "500",
        currency: "MWK",
        bankCode: "NBS",
        userId: "1",
      }));

      vi.mocked(prisma.mobileUserAccount.findFirst).mockResolvedValue({
        id: 1,
        accountNumber: "10000448",
        mobileUserId: 1,
        context: "MOBILE_BANKING",
        categoryId: "1001",
        isActive: true,
        frozen: false,
        locked: false,
        blocked: false,
      } as any);

      vi.mocked(prisma.externalBank.findUnique).mockResolvedValue({ code: "NBS", name: "NBS Bank" } as any);
      vi.mocked(prisma.workflowStep.findMany).mockResolvedValue([
        { id: "step-2", workflowId: "wf-1", order: 1, isActive: true },
      ] as any);
      vi.mocked(prisma.fdhTransaction.create).mockResolvedValue({ id: "tx-ext-1" } as any);
      vi.mocked(prisma.workflowExecution.updateMany).mockResolvedValue({ count: 1 } as any);
    }

    it("completes the external transfer and holds funds when checkTransactionTypeLimit allows it", async () => {
      setupExternalBankStep();
      vi.mocked(checkTransactionTypeLimit).mockResolvedValue({ valid: true });
      vi.mocked(FundReservationService.holdFunds).mockResolvedValue({
        success: true,
        transactionReference: "HOLD-1",
      } as any);
      vi.mocked(getActiveCoreService).mockResolvedValue({
        transferFunds: vi.fn().mockResolvedValue({ success: true, coreReference: "REF" }),
        invalidateBalance: vi.fn().mockResolvedValue("OK"),
      } as any);

      const result = await workflowExecutor.executeStep("exec-2", "step-2", {}, "AFTER_STEP" as any);

      expect(result.success).toBe(true);
      expect(FundReservationService.holdFunds).toHaveBeenCalledTimes(1);
    });

    it("blocks the external transfer and never holds funds when checkTransactionTypeLimit rejects it", async () => {
      setupExternalBankStep();
      vi.mocked(checkTransactionTypeLimit).mockResolvedValue({
        valid: false,
        reason: "Transaction would exceed the EXTERNAL_BANK daily limit",
        limit: "1000",
      });

      const result = await workflowExecutor.executeStep("exec-2", "step-2", {}, "AFTER_STEP" as any);

      expect(result.success).toBe(false);
      expect(result.error).toMatch(/EXTERNAL_BANK daily limit/);
      expect(FundReservationService.holdFunds).not.toHaveBeenCalled();
    });
  });

  describe("completeWorkflow", () => {
    it("rejects a completed execution", async () => {
      vi.mocked(prisma.workflowExecution.findUnique).mockResolvedValue({
        id: "exec-1",
        workflowId: "wf-1",
        userId: "1",
        sessionId: "sess-1",
        status: "COMPLETED",
        currentStepId: null,
      } as any);

      await expect(workflowExecutor.completeWorkflow("exec-1")).rejects.toThrow(
        "Workflow execution is COMPLETED"
      );
    });
  });

  describe("cancelWorkflow", () => {
    it("rejects a completed execution with structured error", async () => {
      vi.mocked(prisma.workflowExecution.findUnique).mockResolvedValue({
        id: "exec-1",
        workflowId: "wf-1",
        userId: "1",
        sessionId: "sess-1",
        status: "COMPLETED",
        currentStepId: null,
      } as any);

      await expect(workflowExecutor.cancelWorkflow("exec-1")).rejects.toThrow(
        "Workflow execution is already completed"
      );

      let caught: GraphQLError | undefined;
      try {
        await workflowExecutor.cancelWorkflow("exec-1");
      } catch (error) {
        caught = error as GraphQLError;
      }
      expect(caught?.extensions.code).toBe("ALREADY_COMPLETED");
    });

    it("is idempotent for already-cancelled execution", async () => {
      vi.mocked(prisma.workflowExecution.findUnique).mockResolvedValue({
        id: "exec-1",
        workflowId: "wf-1",
        userId: "1",
        sessionId: "sess-1",
        status: "CANCELLED",
        currentStepId: null,
      } as any);

      const result = await workflowExecutor.cancelWorkflow("exec-1");
      expect(result).toBe(true);
      expect(prisma.workflowExecution.update).not.toHaveBeenCalled();
    });

    it("releases pending fund holds when cancelling", async () => {
      vi.mocked(prisma.workflowExecution.findUnique).mockResolvedValue({
        id: "exec-1",
        workflowId: "wf-1",
        userId: "1",
        sessionId: "sess-1",
        status: "IN_PROGRESS",
        currentStepId: "step-1",
      } as any);

      vi.mocked(prisma.fdhTransaction.findMany).mockResolvedValue([
        {
          id: "fdh-1",
          workflowExecutionId: "exec-1",
          status: "PENDING",
          type: "BILL_PAYMENT",
          t24Reference: "HOLD-1",
          fromAccountNumber: "ACC-001",
          amount: 1000,
          currency: "MWK",
          description: "Test bill payment",
        } as any,
      ]);

      vi.mocked(prisma.billerTransaction.findMany).mockResolvedValue([
        {
          id: "bt-1",
          workflowExecutionId: "exec-1",
          status: "PENDING",
          ourTransactionId: "HOLD-1",
          debitAccount: "ACC-001",
          amount: 1000,
          currency: "MWK",
          transactionType: "POST_TRANSACTION",
          biller: { suspenseAccount: "BILLER-SUSPENSE" },
        } as any,
      ]);

      vi.mocked(prisma.mobileUserAccount.findFirst).mockResolvedValue({
        id: "acc-1",
        accountNumber: "ACC-001",
        context: "MOBILE_BANKING",
      } as any);

      vi.mocked(prisma.fdhTransaction.update).mockResolvedValue({ id: "fdh-1" } as any);
      vi.mocked(prisma.billerTransaction.update).mockResolvedValue({ id: "bt-1" } as any);

      vi.mocked(prisma.workflowExecution.update).mockResolvedValue({ id: "exec-1" } as any);

      const result = await workflowExecutor.cancelWorkflow("exec-1", "User cancelled");
      expect(result).toBe(true);
      expect(prisma.workflowExecution.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: "exec-1" },
          data: expect.objectContaining({ status: "CANCELLED" }),
        })
      );
    });
  });

  describe("cancelWorkflowExecution resolver", () => {
    it("rejects cross-user cancellation", async () => {
      vi.mocked(prisma.workflowExecution.findUnique).mockResolvedValue({
        id: "exec-1",
        workflowId: "wf-1",
        userId: "user-1",
        sessionId: "sess-1",
        status: "IN_PROGRESS",
      } as any);

      await expect(
        workflowExecutionResolvers.Mutation.cancelWorkflowExecution(
          null,
          { executionId: "exec-1" },
          { userId: "user-2" }
        )
      ).rejects.toThrow(GraphQLError);

      let caught: GraphQLError | undefined;
      try {
        await workflowExecutionResolvers.Mutation.cancelWorkflowExecution(
          null,
          { executionId: "exec-1" },
          { userId: "user-2" }
        );
      } catch (error) {
        caught = error as GraphQLError;
      }

      expect(caught?.extensions.code).toBe("FORBIDDEN");
    });
  });
});

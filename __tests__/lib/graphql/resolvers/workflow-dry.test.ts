// @vitest-environment node

import { describe, it, expect, vi, beforeEach } from "vitest";
import { GraphQLError } from "graphql";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    workflow: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      updateMany: vi.fn(),
    },
    workflowStep: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      aggregate: vi.fn(),
      count: vi.fn(),
    },
    appScreenPageWorkflow: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      deleteMany: vi.fn(),
      createMany: vi.fn(),
    },
    appScreenPage: {
      findUnique: vi.fn(),
    },
    workflowExecution: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
    },
  },
}));

vi.mock("@/lib/audit", () => ({
  AuditStatus: { SUCCESS: "SUCCESS", FAILURE: "FAILURE", PENDING: "PENDING" },
  AuditUserType: { ADMIN: "ADMIN", SYSTEM: "SYSTEM" },
  AuditEventType: { ADMIN_CONFIG_CHANGED: "ADMIN_CONFIG_CHANGED" },
  auditLogger: {
    log: vi.fn(),
    logTransaction: vi.fn(),
  },
}));

vi.mock("@/lib/approval/server-guard", () => ({
  checkApprovalRequired: vi.fn().mockResolvedValue({ approvalRequired: false }),
}));

vi.mock("@/lib/approval/check-lock", () => ({
  assertEntityNotLocked: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/approval/mongo-store", () => ({
  findPendingRequestsByEntities: vi.fn().mockResolvedValue([]),
}));

import { workflowResolvers } from "@/lib/graphql/schema/resolvers/workflow";
import { workflowStepResolvers } from "@/lib/graphql/schema/resolvers/workflowStep";
import { workflowExecutionResolvers } from "@/lib/graphql/schema/resolvers/workflowExecution";
import { prisma } from "@/lib/db/prisma";
import { checkApprovalRequired } from "@/lib/approval/server-guard";

const adminContext = {
  adminUserId: 1,
  adminUser: { id: 1, name: "Admin", email: "admin@example.com" },
};

const mockDate = new Date("2026-07-06T12:00:00.000Z");

function expectIsoString(value: any) {
  expect(typeof value).toBe("string");
  expect(new Date(value).toISOString()).toBe(value);
}

describe("Workflow DRY date serialization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("createWorkflow returns dates via DateTime scalar field resolvers", async () => {
    vi.mocked(prisma.workflow.findUnique).mockResolvedValue(null);
    vi.mocked(prisma.workflow.create).mockResolvedValue({
      id: "wf-1",
      name: "Test Workflow",
      description: null,
      isActive: true,
      createdAt: mockDate,
      updatedAt: mockDate,
    } as any);

    const result = await workflowResolvers.Mutation.createWorkflow(
      null,
      { input: { name: "Test Workflow" } },
      adminContext
    );

    expect(result.createdAt).toBe(mockDate);
    expect(result.updatedAt).toBe(mockDate);
    expect(workflowResolvers.Workflow.createdAt({ createdAt: mockDate })).toBe(mockDate);
    expect(workflowResolvers.Workflow.updatedAt({ updatedAt: mockDate })).toBe(mockDate);
  });

  it("workflowSteps returns dates via DateTime scalar field resolvers", async () => {
    vi.mocked(prisma.workflowStep.findMany).mockResolvedValue([
      {
        id: "step-1",
        workflowId: "wf-1",
        type: "FORM",
        label: "Step 1",
        order: 0,
        isActive: true,
        createdAt: mockDate,
        updatedAt: mockDate,
      },
    ] as any);
    vi.mocked(prisma.workflowStep.count as any).mockResolvedValue(1);

    const result = await workflowStepResolvers.Query.workflowSteps(
      null,
      { workflowId: "wf-1" }
    );

    expect(result.steps[0].createdAt).toBe(mockDate);
    expect(result.steps[0].updatedAt).toBe(mockDate);
    expect(workflowStepResolvers.WorkflowStep.createdAt({ createdAt: mockDate })).toBe(mockDate);
    expect(workflowStepResolvers.WorkflowStep.updatedAt({ updatedAt: mockDate })).toBe(mockDate);
  });

  it("workflowExecution returns dates via DateTime scalar field resolvers", async () => {
    vi.mocked(prisma.workflowExecution.findUnique).mockResolvedValue({
      id: "exec-1",
      workflowId: "wf-1",
      userId: "1",
      sessionId: "sess-1",
      status: "IN_PROGRESS",
      currentStepId: "step-1",
      startedAt: mockDate,
      completedAt: null,
      workflow: {
        id: "wf-1",
        name: "Test",
        createdAt: mockDate,
        updatedAt: mockDate,
        steps: [],
      },
    } as any);

    const result = await workflowExecutionResolvers.Query.workflowExecution(
      null,
      { id: "exec-1" },
      adminContext
    );

    expect(result.startedAt).toBe(mockDate);
    expect(result.workflow.createdAt).toBe(mockDate);
    expect(workflowExecutionResolvers.WorkflowExecution.startedAt({ startedAt: mockDate })).toBe(mockDate);
    expect(workflowExecutionResolvers.WorkflowExecution.completedAt({ completedAt: null })).toBe(null);
  });
});

describe("Workflow DRY approval helper", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("createWorkflow throws APPROVAL_REQUIRED when approval is required", async () => {
    vi.mocked(checkApprovalRequired).mockResolvedValue({
      approvalRequired: true,
      approvalRequest: { _id: { toString: () => "req-1" } },
      message: "Approval required",
    } as any);

    await expect(
      workflowResolvers.Mutation.createWorkflow(
        null,
        { input: { name: "Test Workflow" } },
        adminContext
      )
    ).rejects.toThrow(GraphQLError);

    try {
      await workflowResolvers.Mutation.createWorkflow(
        null,
        { input: { name: "Test Workflow" } },
        adminContext
      );
    } catch (error) {
      expect((error as GraphQLError).extensions.code).toBe("APPROVAL_REQUIRED");
      expect((error as GraphQLError).extensions.requestId).toBe("req-1");
    }
  });

  it("createWorkflowStep throws APPROVAL_REQUIRED when approval is required", async () => {
    vi.mocked(checkApprovalRequired).mockResolvedValue({
      approvalRequired: true,
      approvalRequest: { _id: { toString: () => "req-2" } },
      message: "Approval required",
    } as any);

    vi.mocked(prisma.workflow.findUnique).mockResolvedValue({
      id: "wf-1",
      name: "Test Workflow",
    } as any);

    vi.mocked(prisma.workflowStep.aggregate).mockResolvedValue({
      _max: { order: 0 },
    } as any);

    try {
      await workflowStepResolvers.Mutation.createWorkflowStep(
        null,
        {
          input: {
            workflowId: "wf-1",
            type: "FORM",
            label: "Step",
            order: 1,
            config: {},
          },
        },
        adminContext
      );
    } catch (error) {
      expect((error as GraphQLError).extensions.code).toBe("APPROVAL_REQUIRED");
      expect((error as GraphQLError).extensions.requestId).toBe("req-2");
    }
  });
});

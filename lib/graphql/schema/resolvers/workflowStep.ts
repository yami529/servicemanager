import { prisma } from "@/lib/db/prisma";
import { assertEntityNotLocked } from "@/lib/approval/check-lock";
import { ApprovalRequestType } from "@/lib/approval/types";
import { GraphQLError } from "graphql";
import { AuditStatus, AuditUserType, auditLogger, AuditEventType } from "@/lib/audit";
import { notFound } from "@/lib/graphql/errors";
import { runAdminMutation } from "./admin-mutation-helper";

type CreateWorkflowStepInput = {
  workflowId: string;
  type: string;
  label: string;
  order?: number;
  config: any;
  validation?: any;
  isActive?: boolean;
  executionMode?: string;
  triggerTiming?: string;
  triggerEndpoint?: string;
  triggerConfig?: any;
  timeoutMs?: number;
  retryConfig?: any;
};

type UpdateWorkflowStepInput = {
  type?: string;
  label?: string;
  order?: number;
  config?: any;
  validation?: any;
  isActive?: boolean;
  executionMode?: string;
  triggerTiming?: string;
  triggerEndpoint?: string;
  triggerConfig?: any;
  timeoutMs?: number;
  retryConfig?: any;
};

export const workflowStepResolvers = {
  Query: {
    async workflowSteps(
      _parent: unknown,
      args: {
        workflowId?: string;
        isActive?: boolean;
        page?: number;
        limit?: number;
      }
    ) {
      const { workflowId, isActive, page = 1, limit = 20 } = args;
      const skip = (page - 1) * limit;

      const where: any = {};
      if (workflowId) where.workflowId = workflowId;
      if (isActive !== undefined) where.isActive = isActive;

      const [steps, total] = await Promise.all([
        prisma.workflowStep.findMany({
          where,
          orderBy: { order: "asc" },
          skip,
          take: limit,
        }),
        prisma.workflowStep.count({ where }),
      ]);

      return {
        steps,
        total,
      };
    },

    async workflowStep(_parent: unknown, args: { id: string }) {
      const step = await prisma.workflowStep.findUnique({
        where: { id: args.id },
      });

      if (!step) notFound("Workflow step");

      return step;
    },
  },

  Mutation: {
    async createWorkflowStep(
      _parent: unknown,
      args: { input: CreateWorkflowStepInput },
      context: any
    ) {
      const { input } = args;

      await assertEntityNotLocked("Workflow", input.workflowId);

      // Verify workflow exists
      const workflow = await prisma.workflow.findUnique({
        where: { id: input.workflowId },
      });

      if (!workflow) notFound("Workflow");

      let order = input.order;
      if (order === undefined) {
        const aggregate = await prisma.workflowStep.aggregate({
          where: { workflowId: input.workflowId },
          _max: { order: true },
        });
        order = (aggregate._max.order ?? 0) + 1;
      }

      return runAdminMutation({
        approvalType: ApprovalRequestType.WORKFLOW_STEP_CREATE,
        args,
        context,
        targetEntityType: "WorkflowStep",
        actionDescription: `Created workflow step ${input.label} in workflow ${workflow.name}`,
        entityName: input.label,
        details: { workflowId: input.workflowId, type: input.type },
        execute: async () => {
          const step = await prisma.workflowStep.create({
            data: {
              workflowId: input.workflowId,
              type: input.type as any,
              label: input.label,
              order: order,
              config: input.config,
              validation: input.validation,
              isActive: input.isActive ?? true,
              executionMode: input.executionMode as any || 'CLIENT_ONLY',
              triggerTiming: input.triggerTiming as any,
              triggerEndpoint: input.triggerEndpoint,
              triggerConfig: input.triggerConfig,
              timeoutMs: input.timeoutMs,
              retryConfig: input.retryConfig,
            },
          });

          // Increment workflow version
          await prisma.workflow.update({
            where: { id: input.workflowId },
            data: { version: { increment: 1 } },
          });

          return step;
        },
      });
    },

    async updateWorkflowStep(
      _parent: unknown,
      args: { id: string; input: UpdateWorkflowStepInput },
      context: any
    ) {
      const { id, input } = args;

      const oldStep = await prisma.workflowStep.findUnique({
        where: { id },
        include: { workflow: true }
      });

      if (!oldStep) notFound("Workflow step");

      await assertEntityNotLocked("Workflow", oldStep.workflowId);
      await assertEntityNotLocked("WorkflowStep", id);

      if (input.order !== undefined) {
        const duplicate = await prisma.workflowStep.findFirst({
          where: {
            workflowId: oldStep.workflowId,
            order: input.order,
            NOT: { id },
          },
        });
        if (duplicate) {
          throw new GraphQLError('Order must be unique within the workflow', {
            extensions: {
              code: 'BAD_USER_INPUT',
              http: { status: 400 },
            },
          });
        }
      }

      return runAdminMutation({
        approvalType: ApprovalRequestType.WORKFLOW_STEP_UPDATE,
        args,
        context,
        targetEntityType: "WorkflowStep",
        targetEntityId: id,
        actionDescription: `Updated workflow step ${input.label ?? oldStep.label} in workflow ${oldStep.workflow.name}`,
        entityName: input.label ?? oldStep.label,
        details: {
          updatedFields: Object.keys(input),
          isActive: input.isActive ?? oldStep.isActive,
        },
        execute: async () => {
          const updated = await prisma.workflowStep.update({
            where: { id },
            data: {
              ...(input.type && { type: input.type as any }),
              ...(input.label && { label: input.label }),
              ...(input.order !== undefined && { order: input.order }),
              ...(input.config && { config: input.config }),
              ...(input.validation !== undefined && { validation: input.validation }),
              ...(input.isActive !== undefined && { isActive: input.isActive }),
              ...(input.executionMode && { executionMode: input.executionMode as any }),
              ...(input.triggerTiming !== undefined && { triggerTiming: input.triggerTiming as any }),
              ...(input.triggerEndpoint !== undefined && { triggerEndpoint: input.triggerEndpoint }),
              ...(input.triggerConfig !== undefined && { triggerConfig: input.triggerConfig }),
              ...(input.timeoutMs !== undefined && { timeoutMs: input.timeoutMs }),
              ...(input.retryConfig !== undefined && { retryConfig: input.retryConfig }),
            },
          });

          // Increment workflow version
          await prisma.workflow.update({
            where: { id: oldStep.workflowId },
            data: { version: { increment: 1 } },
          });

          return updated;
        },
      });
    },

    async deleteWorkflowStep(_parent: unknown, args: { id: string }, context: any) {
      const step = await prisma.workflowStep.findUnique({
        where: { id: args.id },
        include: { workflow: true }
      });

      if (!step) notFound("Workflow step");

      await assertEntityNotLocked("Workflow", step.workflowId);
      await assertEntityNotLocked("WorkflowStep", args.id);

      return runAdminMutation({
        approvalType: ApprovalRequestType.WORKFLOW_STEP_DELETE,
        args,
        context,
        targetEntityType: "WorkflowStep",
        targetEntityId: args.id,
        actionDescription: `Deleted workflow step ${step.label} from workflow ${step.workflow.name}`,
        entityName: step.label,
        execute: async () => {
          await prisma.workflowStep.delete({
            where: { id: args.id },
          });

          // Increment workflow version
          await prisma.workflow.update({
            where: { id: step.workflowId },
            data: { version: { increment: 1 } },
          });

          return true;
        },
      });
    },

    async reorderWorkflowSteps(
      _parent: unknown,
      args: { workflowId: string; stepIds: string[] },
      context: any
    ) {
      const { workflowId, stepIds } = args;

      await assertEntityNotLocked("Workflow", workflowId);

      const uniqueStepIds = new Set(stepIds);
      if (uniqueStepIds.size !== stepIds.length) {
        throw new GraphQLError('Step IDs must be unique', {
          extensions: {
            code: 'BAD_USER_INPUT',
            http: { status: 400 },
          },
        });
      }

      const existingSteps = await prisma.workflowStep.findMany({
        where: { workflowId },
        select: { id: true },
      });
      const existingIds = new Set(existingSteps.map((s: any) => s.id));

      if (stepIds.length !== existingIds.size || !stepIds.every((id) => existingIds.has(id))) {
        throw new GraphQLError('Step IDs must match all steps in the workflow exactly', {
          extensions: {
            code: 'BAD_USER_INPUT',
            http: { status: 400 },
          },
        });
      }

      const [workflow, steps] = await prisma.$transaction(async (tx) => {
        await Promise.all(
          stepIds.map((id, index) =>
            tx.workflowStep.update({
              where: { id },
              data: { order: index },
            })
          )
        );

        const workflow = await tx.workflow.update({
          where: { id: workflowId },
          data: { version: { increment: 1 } },
        });

        const steps = await tx.workflowStep.findMany({
          where: { workflowId },
          orderBy: { order: "asc" },
        });

        return [workflow, steps];
      });

      // Audit log
      auditLogger.log({
          eventType: AuditEventType.ADMIN_CONFIG_CHANGED,
          userId: context.adminUserId,
          username: context.adminUser?.email,
          userType: context.adminUserId ? AuditUserType.ADMIN : AuditUserType.SYSTEM,
          action: `Reordered steps in workflow ${workflow.name}`,
          entityType: "Workflow",
          entityId: workflowId,
          entityName: workflow.name,
          status: AuditStatus.SUCCESS,
          details: { stepCount: stepIds.length }
      });

      return steps;
    },
  },

  Workflow: {
    createdAt: (parent: any) => parent.createdAt,
    updatedAt: (parent: any) => parent.updatedAt,
  },

  WorkflowStep: {
    createdAt: (parent: any) => parent.createdAt,
    updatedAt: (parent: any) => parent.updatedAt,
    workflow: async (parent: any) => {
      if (parent.workflow) return parent.workflow;

      const workflow = await prisma.workflow.findUnique({
        where: { id: parent.workflowId },
      });

      if (!workflow) notFound("Workflow");

      return workflow;
    },
  },

  WorkflowExecution: {
    startedAt: (parent: any) => parent.startedAt,
    completedAt: (parent: any) => parent.completedAt,
  },
};

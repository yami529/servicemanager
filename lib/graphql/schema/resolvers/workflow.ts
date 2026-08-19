import { prisma } from "@/lib/db/prisma";
import { AuditStatus, AuditUserType, auditLogger, AuditEventType } from "@/lib/audit";
import { assertEntityNotLocked } from "@/lib/approval/check-lock";
import { findPendingRequestsByEntities } from "@/lib/approval/mongo-store";
import { ApprovalRequestType } from "@/lib/approval/types";
import { badInput, notFound } from "@/lib/graphql/errors";
import type { GraphQLContext } from "@/lib/graphql/context";
import { mapApprovalRequest } from "./approvals";
import { runAdminMutation } from "./admin-mutation-helper";

type CreateWorkflowInput = {
  name: string;
  description?: string;
  isActive?: boolean;
};

type CreateWorkflowWithStepsInput = {
  name: string;
  description?: string;
  isActive?: boolean;
  steps: Array<{
    type: string;
    label: string;
    order: number;
    config: any;
    validation?: any;
    isActive?: boolean;
  }>;
};

type UpdateWorkflowInput = {
  name?: string;
  description?: string;
  isActive?: boolean;
  linkedPageIds?: string[];
};

type AttachWorkflowToPageInput = {
  pageId: string;
  workflowId: string;
  order?: number;
  isActive?: boolean;
  configOverride?: any;
};

type UpdatePageWorkflowInput = {
  order?: number;
  isActive?: boolean;
  configOverride?: any;
};

const workflowDateFields = {
  createdAt: (parent: any) => parent.createdAt,
  updatedAt: (parent: any) => parent.updatedAt,
};

const workflowExecutionDateFields = {
  startedAt: (parent: any) => parent.startedAt,
  completedAt: (parent: any) => parent.completedAt,
};

export const workflowResolvers = {
  Query: {
    async workflows(
      _parent: unknown,
      args: {
        page?: number;
        limit?: number;
        isActive?: boolean;
      }
    ) {
      const { page = 1, limit = 100, isActive } = args;
      const skip = (page - 1) * limit;

      const where: any = {};
      if (isActive !== undefined) where.isActive = isActive;

      const [workflows, total] = await Promise.all([
        prisma.workflow.findMany({
          where,
          include: {
            steps: {
              orderBy: { order: "asc" },
            },
            screenPages: {
              include: {
                page: {
                  include: {
                    screen: true,
                  },
                },
              },
            },
          },
          orderBy: { name: "asc" },
          skip,
          take: limit,
        }),
        prisma.workflow.count({ where }),
      ]);

      return {
        workflows,
        total,
      };
    },

    async workflow(_parent: unknown, args: { id: string }) {
      const workflow = await prisma.workflow.findUnique({
        where: { id: args.id },
        include: {
          steps: {
            orderBy: { order: "asc" },
          },
          screenPages: {
            include: {
              page: {
                include: {
                  screen: true,
                },
              },
            },
            orderBy: { order: "asc" },
          },
        },
      });

      if (!workflow) notFound("Workflow");

      // Batch-fetch pending approval requests for all steps
      const stepIds = workflow.steps.map((s: any) => s.id);
      const pendingApprovals = await findPendingRequestsByEntities("WorkflowStep", stepIds);
      const approvalMap = new Map(
        pendingApprovals.map((a: any) => [a.targetEntityId, mapApprovalRequest(a)])
      );

      return {
        ...workflow,
        steps: workflow.steps.map((step: any) => ({
          ...step,
          pendingApproval: approvalMap.get(step.id) ?? null,
        })),
      };
    },

    async pageWorkflows(_parent: unknown, args: { pageId: string }, context: any) {
      const isMobileRequest = !context?.adminUser && !context?.adminId;

      const where: any = { pageId: args.pageId };
      // For mobile users, only return active workflows and pages
      if (isMobileRequest) {
        where.isActive = true;
      }

      const workflows = await prisma.appScreenPageWorkflow.findMany({
        where,
        include: {
          workflow: true,
          page: {
            include: {
              screen: true,
            },
          },
        },
        orderBy: { order: "asc" },
      });

      // For mobile users, filter out inactive workflows
      const filteredWorkflows = isMobileRequest
        ? workflows.filter((pw: any) => pw.workflow.isActive && pw.page.isActive && pw.page.screen.isActive)
        : workflows;

      return filteredWorkflows;
    },
  },

  Mutation: {
    async createWorkflow(
      _parent: unknown,
      args: { input: CreateWorkflowInput },
      context: any
    ) {
      const { input } = args;

      return runAdminMutation({
        approvalType: ApprovalRequestType.WORKFLOW_CREATE,
        args,
        context,
        targetEntityType: "Workflow",
        targetEntityId: (result: any) => result.id,
        actionDescription: (result: any) => `Created workflow: ${result.name}`,
        entityName: (result: any) => result.name,
        async execute() {
          const existing = await prisma.workflow.findUnique({
            where: { name: input.name },
          });

          if (existing) {
            badInput(`Workflow "${input.name}" already exists`);
          }

          const workflow = await prisma.workflow.create({
            data: {
              name: input.name,
              description: input.description,
              isActive: input.isActive ?? true,
            },
          });

          return {
            ...workflow,
            steps: [],
            screenPages: [],
          };
        },
      });
    },

    async createWorkflowWithSteps(
      _parent: unknown,
      args: { input: CreateWorkflowWithStepsInput },
      context: any
    ) {
      const { input } = args;

      return runAdminMutation({
        approvalType: ApprovalRequestType.WORKFLOW_CREATE,
        args,
        context,
        targetEntityType: "Workflow",
        targetEntityId: (result: any) => result.id,
        actionDescription: (result: any) => `Created workflow with steps: ${result.name}`,
        entityName: (result: any) => result.name,
        details: (result: any) => ({ stepCount: result.steps.length }),
        async execute() {
          // Check if name already exists
          const existing = await prisma.workflow.findUnique({
            where: { name: input.name },
          });

          if (existing) {
            badInput(`Workflow "${input.name}" already exists`);
          }

          // Create workflow with steps in a transaction
          const workflow = await prisma.$transaction(async (tx: any) => {
            const newWorkflow = await tx.workflow.create({
              data: {
                name: input.name,
                description: input.description,
                isActive: input.isActive ?? true,
              },
            });

            // Create all steps
            const steps = await Promise.all(
              input.steps.map((step) =>
                tx.workflowStep.create({
                  data: {
                    workflowId: newWorkflow.id,
                    type: step.type as any,
                    label: step.label,
                    order: step.order,
                    config: step.config,
                    validation: step.validation,
                    executionMode: (step as any).executionMode as any || 'CLIENT_ONLY',
                    triggerTiming: (step as any).triggerTiming as any,
                    isActive: step.isActive ?? true,
                  },
                })
              )
            );

            return { ...newWorkflow, steps };
          });

          return {
            ...workflow,
            steps: workflow.steps,
            screenPages: [],
          };
        },
      });
    },

    async updateWorkflow(
      _parent: unknown,
      args: { id: string; input: UpdateWorkflowInput },
      context: any
    ) {
      const { id, input } = args;

      await assertEntityNotLocked("Workflow", id);

      return runAdminMutation({
        approvalType: ApprovalRequestType.WORKFLOW_UPDATE,
        args,
        context,
        targetEntityType: "Workflow",
        targetEntityId: id,
        actionDescription: (result: any) => `Updated workflow: ${result.name}`,
        entityName: (result: any) => result.name,
        details: (result: any) => ({
          updatedFields: Object.keys(input),
          isActive: result.isActive
        }),
        async execute() {
          // If updating name, check uniqueness
          if (input.name) {
            const existing = await prisma.workflow.findFirst({
              where: {
                name: input.name,
                id: { not: id },
              },
            });

            if (existing) {
              badInput(`Workflow "${input.name}" already exists`);
            }
          }

          const oldWorkflow = await prisma.workflow.findUnique({
            where: { id },
          });

          if (!oldWorkflow) {
            notFound("Workflow");
          }

          const updated = await prisma.$transaction(async (tx: any) => {
            if (input.linkedPageIds) {
              // Get existing links
              const existingLinks = await tx.appScreenPageWorkflow.findMany({
                where: { workflowId: id },
                select: { pageId: true }
              });

              const existingPageIds = existingLinks.map((l: any) => l.pageId);

              // Determine additions and removals
              const toAdd = input.linkedPageIds.filter((pid: any) => !existingPageIds.includes(pid));
              const toRemove = existingPageIds.filter((pid: any) => !input.linkedPageIds?.includes(pid));
              // Remove linked pages
              if (toRemove.length > 0) {
                await tx.appScreenPageWorkflow.deleteMany({
                  where: {
                    workflowId: id,
                    pageId: { in: toRemove }
                  }
                });
              }

              // Add new linked pages
              if (toAdd.length > 0) {
                await tx.appScreenPageWorkflow.createMany({
                  data: toAdd.map(pageId => ({
                    workflowId: id,
                    pageId: pageId,
                    isActive: true
                  }))
                });
              }
            }

            return tx.workflow.update({
              where: { id },
              data: {
                ...(input.name && { name: input.name }),
                ...(input.description !== undefined && { description: input.description }),
                ...(input.isActive !== undefined && { isActive: input.isActive }),
              },
              include: {
                steps: { orderBy: { order: "asc" } },
                screenPages: {
                  include: {
                    page: {
                      include: { screen: true }
                    }
                  }
                },
              },
            });
          });

          return updated;
        },
      });
    },

    async deleteWorkflow(_parent: unknown, args: { id: string }, context: any) {
      await assertEntityNotLocked("Workflow", args.id);

      let deletedWorkflow: { name: string } | null = null;

      return runAdminMutation({
        approvalType: ApprovalRequestType.WORKFLOW_DELETE,
        args,
        context,
        targetEntityType: "Workflow",
        targetEntityId: args.id,
        actionDescription: () => `Deleted workflow: ${deletedWorkflow!.name}`,
        entityName: () => deletedWorkflow!.name,
        async execute() {
          deletedWorkflow = await prisma.workflow.findUnique({ where: { id: args.id } });

          if (!deletedWorkflow) {
            notFound("Workflow");
          }

          await prisma.workflow.delete({
            where: { id: args.id },
          });

          return true;
        },
      });
    },

    async attachWorkflowToPage(
      _parent: unknown,
      args: { input: AttachWorkflowToPageInput },
      context: any
    ) {
      const { input } = args;

      await assertEntityNotLocked("Workflow", input.workflowId);

      // Check if already attached
      const existing = await prisma.appScreenPageWorkflow.findUnique({
        where: {
          pageId_workflowId: {
            pageId: input.pageId,
            workflowId: input.workflowId,
          },
        },
      });

      if (existing) {
        badInput("Workflow already attached to this page");
      }

      const pageWorkflow = await prisma.appScreenPageWorkflow.create({
        data: {
          pageId: input.pageId,
          workflowId: input.workflowId,
          order: input.order ?? 0,
          isActive: input.isActive ?? true,
          configOverride: input.configOverride,
        },
        include: {
          workflow: true,
          page: {
            include: {
              screen: true,
            },
          },
        },
      });

      // Audit log
      auditLogger.log({
          eventType: AuditEventType.ADMIN_CONFIG_CHANGED,
          userId: context.adminUserId,
          username: context.adminUser?.email,
          userType: context.adminUserId ? AuditUserType.ADMIN : AuditUserType.SYSTEM,
          action: `Attached workflow ${pageWorkflow.workflow.name} to page ${pageWorkflow.page.name}`,
          entityType: "AppScreenPageWorkflow",
          entityId: pageWorkflow.id,
          status: AuditStatus.SUCCESS,
          details: { workflowId: input.workflowId, pageId: input.pageId }
      });

      return pageWorkflow;
    },

    async detachWorkflowFromPage(_parent: unknown, args: { id: string }, context: any) {
      const existing = await prisma.appScreenPageWorkflow.findUnique({
          where: { id: args.id },
          include: { workflow: true, page: true }
      });

      if (existing) {
        await assertEntityNotLocked("Workflow", existing.workflowId);
      }

      await prisma.appScreenPageWorkflow.delete({
        where: { id: args.id },
      });

      // Audit log
      if (existing) {
          auditLogger.log({
              eventType: AuditEventType.ADMIN_CONFIG_CHANGED,
              userId: context.adminUserId,
              username: context.adminUser?.email,
              userType: context.adminUserId ? AuditUserType.ADMIN : AuditUserType.SYSTEM,
              action: `Detached workflow ${existing.workflow.name} from page ${existing.page.name}`,
              entityType: "AppScreenPageWorkflow",
              entityId: args.id,
              status: AuditStatus.SUCCESS
          });
      }

      return true;
    },

    async updatePageWorkflow(
      _parent: unknown,
      args: { id: string; input: UpdatePageWorkflowInput },
      context: any
    ) {
      const { id, input } = args;

      const existing = await prisma.appScreenPageWorkflow.findUnique({
        where: { id },
        select: { workflowId: true }
      });
      if (existing) {
        await assertEntityNotLocked("Workflow", existing.workflowId);
      }

      const updated = await prisma.appScreenPageWorkflow.update({
        where: { id },
        data: {
          ...(input.order !== undefined && { order: input.order }),
          ...(input.isActive !== undefined && { isActive: input.isActive }),
          ...(input.configOverride !== undefined && { configOverride: input.configOverride }),
        },
        include: {
          workflow: true,
          page: {
            include: {
              screen: true,
            },
          },
        },
      });

      // Audit log
      auditLogger.log({
          eventType: AuditEventType.ADMIN_CONFIG_CHANGED,
          userId: context.adminUserId,
          username: context.adminUser?.email,
          userType: context.adminUserId ? AuditUserType.ADMIN : AuditUserType.SYSTEM,
          action: `Updated page workflow configuration: ${updated.workflow.name} on ${updated.page.name}`,
          entityType: "AppScreenPageWorkflow",
          entityId: id,
          status: AuditStatus.SUCCESS,
          details: { updatedFields: Object.keys(input) }
      });

      return updated;
    },

    async reorderPageWorkflows(
      _parent: unknown,
      args: { pageId: string; workflowIds: string[] },
      context: any
    ) {
      const { pageId, workflowIds } = args;

      // Check locks for all workflows on this page
      const pageWorkflows = await prisma.appScreenPageWorkflow.findMany({
        where: { pageId },
        select: { workflowId: true }
      });
      for (const pw of pageWorkflows) {
        await assertEntityNotLocked("Workflow", pw.workflowId);
      }

      // Update order for each workflow
      await Promise.all(
        workflowIds.map((id, index) =>
          prisma.appScreenPageWorkflow.update({
            where: { id },
            data: { order: index },
          })
        )
      );

      // Fetch updated workflows
      const workflows = await prisma.appScreenPageWorkflow.findMany({
        where: { pageId },
        include: {
          workflow: true,
          page: {
            include: {
              screen: true,
            },
          },
        },
        orderBy: { order: "asc" },
      });

      // Audit log
      auditLogger.log({
          eventType: AuditEventType.ADMIN_CONFIG_CHANGED,
          userId: context.adminUserId,
          username: context.adminUser?.email,
          userType: context.adminUserId ? AuditUserType.ADMIN : AuditUserType.SYSTEM,
          action: `Reordered workflows on page ${pageId}`,
          entityType: "AppScreenPageWorkflow",
          status: AuditStatus.SUCCESS,
          details: { pageId, workflowCount: workflowIds.length }
      });

      return workflows;
    },
  },

  Workflow: {
    ...workflowDateFields,
    async approvalLock(parent: { id: string | number }, _: unknown, context: GraphQLContext) {
      const { getApprovalLockLoader } = await import("@/lib/graphql/dataloaders");
      return getApprovalLockLoader(context.loaders, "Workflow").load(String(parent.id));
    },

    screenPages: async (parent: any) => {
      if (parent.screenPages) return parent.screenPages;

      return prisma.appScreenPageWorkflow.findMany({
        where: { workflowId: parent.id },
        include: {
          page: {
            include: {
              screen: true,
            },
          },
        },
        orderBy: { order: "asc" },
      });
    },
    steps: async (parent: any) => {
      if (parent.steps) return parent.steps;

      return prisma.workflowStep.findMany({
        where: { workflowId: parent.id },
        orderBy: { order: "asc" },
      });
    },
  },

  WorkflowStep: {
    ...workflowDateFields,
  },

  WorkflowExecution: {
    ...workflowExecutionDateFields,
  },

  AppScreenPageWorkflow: {
    ...workflowDateFields,
    page: async (parent: any) => {
      if (parent.page) return parent.page;

      const page = await prisma.appScreenPage.findUnique({
        where: { id: parent.pageId },
        include: { screen: true },
      });

      if (!page) notFound("App screen page");

      return page;
    },

    workflow: async (parent: any) => {
      if (parent.workflow) return parent.workflow;

      const workflow = await prisma.workflow.findUnique({
        where: { id: parent.workflowId },
      });

      if (!workflow) notFound("Workflow");

      return workflow;
    },
  },


};

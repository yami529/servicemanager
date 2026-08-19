import { workflowExecutor } from '@/lib/services/workflow/workflow-executor';
import { workflowSessionStore } from '@/lib/services/workflow/session-store';
import { prisma } from '@/lib/db/prisma';
import type { TriggerTiming } from '@prisma/client';
import crypto from 'crypto';
import { GraphQLError } from 'graphql';

async function getHiddenAccountCategoryIds(): Promise<string[]> {
  const hidden = await prisma.accountCategory.findMany({
    where: { displayToMobile: false },
    select: { category: true },
  });

  return hidden.map((c: any) => c.category);
}

async function hydrateWorkflowStepsForClient(
  steps: any[],
  context: any,
  options: { stripFormId: boolean; sessionId?: string }
): Promise<any[]> {
  const userId = context.userId;
  console.log('[hydrateWorkflowStepsForClient] called', {
    userId,
    sessionId: options.sessionId,
    stepCount: steps?.length,
    stepTypes: steps?.map((s: any) => s?.type),
  });
  if (!Array.isArray(steps) || steps.length === 0) {
    return steps;
  }

  const formIds = new Set<string>();

  for (const step of steps) {
    if (step?.type !== 'FORM') continue;
    const formId = step?.config?.formId;
    if (typeof formId === 'string' && formId.length > 0) {
      formIds.add(formId);
    }
  }

  const forms = formIds.size > 0 ? await prisma.form.findMany({
    where: { id: { in: Array.from(formIds) } },
    select: { id: true, schema: true, name: true, description: true, version: true },
  }) : [];

  const formById = new Map<string, (typeof forms)[number]>();
  for (const form of forms) {
    formById.set(form.id, form);
  }

  const hydratedSteps = [];

  // Get session context if sessionId is provided for variable resolution
  const sessionContext = options.sessionId
    ? await workflowSessionStore.getContext(options.sessionId).catch(() => ({}))
    : {};

  for (const step of steps) {
    // Handle CONFIRMATION hydration (variable resolution)
    if (step?.type === 'CONFIRMATION') {
      const config = (step.config ?? {}) as Record<string, any>;
      if (options.sessionId) {
        const executionContext = {
          userId: String(userId),
          sessionId: options.sessionId,
          executionId: 'hydration',
          variables: sessionContext || {}
        };

        const resolvedConfig = { ...config };

        if (config.message) {
          resolvedConfig.message = workflowExecutor.resolveVariables(
            config.message,
            executionContext,
            {}
          );
        }

        if (config.confirmLabel) {
          resolvedConfig.confirmLabel = workflowExecutor.resolveVariables(
            config.confirmLabel,
            executionContext,
            {}
          );
        }

        if (config.declineLabel) {
          resolvedConfig.declineLabel = workflowExecutor.resolveVariables(
            config.declineLabel,
            executionContext,
            {}
          );
        }

        hydratedSteps.push({
          ...step,
          config: resolvedConfig
        });
        continue;
      }
    }

    // Handle DISPLAY hydration (variable resolution) - same pattern as
    // CONFIRMATION above. `content` is the field the admin editor writes;
    // `text` is a legacy alias older steps may carry (the preview page and
    // VariableExplorer both already read config.content || config.text).
    if (step?.type === 'DISPLAY') {
      const config = (step.config ?? {}) as Record<string, any>;
      console.log('[hydrateWorkflowStepsForClient] DISPLAY step', {
        stepId: step?.id,
        stepOrder: step?.order,
        stepLabel: step?.label,
        hasSessionId: !!options.sessionId,
        rawContent: config.content,
        rawText: config.text,
      });
      if (options.sessionId) {
        const executionContext = {
          userId: String(userId),
          sessionId: options.sessionId,
          executionId: 'hydration',
          variables: sessionContext || {}
        };

        console.log('[hydrateWorkflowStepsForClient] DISPLAY session context', {
          sessionId: options.sessionId,
          contextKeys: Object.keys(sessionContext || {}),
          contextSample: sessionContext,
        });

        const resolvedConfig = { ...config };

        if (config.content) {
          resolvedConfig.content = workflowExecutor.resolveVariables(
            config.content,
            executionContext,
            {}
          );
          console.log('[hydrateWorkflowStepsForClient] DISPLAY content resolved', {
            stepId: step?.id,
            raw: config.content,
            resolved: resolvedConfig.content,
            changed: config.content !== resolvedConfig.content,
          });
        }

        if (config.text) {
          resolvedConfig.text = workflowExecutor.resolveVariables(
            config.text,
            executionContext,
            {}
          );
          console.log('[hydrateWorkflowStepsForClient] DISPLAY text resolved', {
            stepId: step?.id,
            raw: config.text,
            resolved: resolvedConfig.text,
            changed: config.text !== resolvedConfig.text,
          });
        }

        hydratedSteps.push({
          ...step,
          config: resolvedConfig
        });
        continue;
      } else {
        console.log('[hydrateWorkflowStepsForClient] DISPLAY skipped hydration: no sessionId');
      }
    }

    if (step?.type !== 'FORM') {
      hydratedSteps.push(step);
      continue;
    }

    const formId = step?.config?.formId;
    const form = typeof formId === 'string' ? formById.get(formId) : undefined;
    if (!form) {
      hydratedSteps.push(step);
      continue;
    }

    const { formId: _formId, ...restConfig } = (step.config ?? {}) as Record<string, any>;

    let hydratedSchema = form.schema;

    // Handle account field hydration if userId is available
    if (userId && form.schema && (form.schema as any).fields) {
      const userIdInt = typeof userId === 'string' ? parseInt(userId) : userId;
      const schema = form.schema as any;

      const hasAccountField = schema.fields.some((f: any) => f.type === "account");
      const hasBeneficiaryField = schema.fields.some((f: any) => f.type === "beneficiary");
      const hasBankProviderField = schema.fields.some((f: any) => f.type === "bank_provider");
      const hasWalletProviderField = schema.fields.some((f: any) => f.type === "wallet_provider");

      if (hasAccountField || hasBeneficiaryField || hasBankProviderField || hasWalletProviderField) {
        let accountOptions: any[] = [];
        let beneficiaryOptionsMap = new Map<string, any[]>();
        let bankProviderOptions: any[] = [];
        let walletProviderOptions: any[] = [];

        // Fetch accounts if needed
        if (hasAccountField) {
          const hiddenCategoryIds = await getHiddenAccountCategoryIds();
          const accounts = await prisma.mobileUserAccount.findMany({
            where: {
              mobileUserId: userIdInt,
              ...(hiddenCategoryIds.length > 0
                ? {
                  OR: [
                    { categoryId: null },
                    { categoryId: { notIn: hiddenCategoryIds } },
                  ],
                }
                : {}),
            },
            orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
          });

          accountOptions = accounts.map((acc: any) => ({
            label: `${acc.accountName || acc.accountType} - ${acc.accountNumber} (${acc.balance?.toString() || "0"} ${acc.currency})`,
            value: acc.accountNumber
          }));
        }

        // Fetch beneficiaries if needed
        if (hasBeneficiaryField) {
          const typeFilters = Array.from(new Set(schema.fields
            .filter((f: any) => f.type === "beneficiary")
            .map((f: any) => f.beneficiaryType || "ALL")
          )) as string[];

          for (const type of typeFilters) {
            const where: any = { userId: userIdInt };
            if (type !== "ALL") {
              if (type === "BANK") {
                where.beneficiaryType = { in: ["BANK_INTERNAL", "BANK_EXTERNAL"] };
              } else {
                where.beneficiaryType = type as any;
              }
            }

            const beneficiaries = await prisma.beneficiary.findMany({
              where,
              orderBy: { createdAt: "desc" },
            });

            const options = beneficiaries.map((b: any) => ({
              label: `${b.name} - ${b.accountNumber || 'N/A'} (${b.beneficiaryType})`,
              value: b.accountNumber || '',
              data: b
            }));

            beneficiaryOptionsMap.set(type, options);
          }
        }

        // Fetch bank providers if needed
        if (hasBankProviderField) {
          const bankProviders = await prisma.externalBank.findMany({
            where: {
              isActive: true,
              type: "BANK"
            },
            orderBy: { name: "asc" },
          });

          bankProviderOptions = bankProviders.map((provider: any) => ({
            label: provider.name,
            value: provider.code,
            data: provider
          }));
        }

        // Fetch wallet providers if needed
        if (hasWalletProviderField) {
          const walletProviders = await prisma.externalBank.findMany({
            where: {
              isActive: true,
              type: "WALLET"
            },
            orderBy: { name: "asc" },
          });

          walletProviderOptions = walletProviders.map((provider: any) => ({
            label: provider.name,
            value: provider.code,
            data: provider
          }));
        }

        // Inject options into fields
        hydratedSchema = {
          ...schema,
          fields: schema.fields.map((f: any) => {
            if (f.type === "account") {
              return { ...f, options: accountOptions.map(opt => opt.label), accountOptions };
            }
            if (f.type === "beneficiary") {
              const type = f.beneficiaryType || "ALL";
              const options = beneficiaryOptionsMap.get(type) || [];
              return { ...f, options: options.map(opt => opt.label), beneficiaryOptions: options };
            }
            if (f.type === "bank_provider") {
              return { ...f, options: bankProviderOptions.map(opt => opt.label), providerOptions: bankProviderOptions };
            }
            if (f.type === "wallet_provider") {
              return { ...f, options: walletProviderOptions.map(opt => opt.label), providerOptions: walletProviderOptions };
            }
            return f;
          })
        };
      }
    }

    const nextConfig: Record<string, any> = {
      ...(restConfig ?? {}),
      schema: hydratedSchema,
      formMeta: {
        name: form.name,
        description: form.description,
        version: form.version,
      },
    };

    if (!options.stripFormId) {
      nextConfig.formId = formId;
    }

    hydratedSteps.push({
      ...step,
      config: nextConfig,
    });
  }

  return hydratedSteps;
}

async function assertExecutionOwnership(executionId: string, userId: string) {
  const execution = await prisma.workflowExecution.findUnique({
    where: { id: executionId },
    select: { userId: true },
  });

  if (!execution) {
    throw new GraphQLError('Workflow execution not found', {
      extensions: {
        code: 'NOT_FOUND',
        http: { status: 404 },
      },
    });
  }

  if (execution.userId !== userId) {
    throw new GraphQLError('Forbidden', {
      extensions: {
        code: 'FORBIDDEN',
        http: { status: 403 },
      },
    });
  }
}

export const workflowExecutionResolvers = {
  Query: {
    async workflowExecution(_parent: unknown, args: { id: string }, context: any) {
      const execution = await prisma.workflowExecution.findUnique({
        where: { id: args.id },
        include: {
          workflow: {
            include: {
              steps: {
                orderBy: { order: 'asc' }
              }
            }
          }
        }
      });

      if (!execution) {
        throw new GraphQLError('Workflow execution not found', {
          extensions: {
            code: 'NOT_FOUND',
            http: { status: 404 },
          },
        });
      }

      const isAdminRequest = !!context?.adminUser || !!context?.adminId;
      const hydratedSteps = await hydrateWorkflowStepsForClient(
        execution.workflow.steps,
        context,
        {
          stripFormId: !isAdminRequest,
          sessionId: execution.sessionId
        }
      );

      return {
        ...execution,
        workflow: {
          ...execution.workflow,
          steps: hydratedSteps,
        }
      };
    },

    async userWorkflowExecutions(
      _parent: unknown,
      args: { userId: string; status?: string; limit?: number }
    ) {
      const executions = await prisma.workflowExecution.findMany({
        where: {
          userId: args.userId,
          ...(args.status && { status: args.status as any })
        },
        include: {
          workflow: true
        },
        orderBy: { startedAt: 'desc' },
        take: args.limit || 50
      });

      return executions;
    }
  },

  Mutation: {
    async startWorkflowExecution(
      _parent: unknown,
      args: {
        workflowId: string;
        pageId: string;
        initialContext?: any;
      },
      context: any
    ) {
      const userId = String(context.userId!);

      // Verify the workflow is attached to the requested page and active
      const pageWorkflow = await prisma.appScreenPageWorkflow.findFirst({
        where: {
          pageId: args.pageId,
          workflowId: args.workflowId,
          isActive: true,
        },
      });

      if (!pageWorkflow) {
        throw new GraphQLError('Workflow is not attached to this page or is inactive', {
          extensions: {
            code: 'BAD_USER_INPUT',
            http: { status: 400 },
          },
        });
      }

      // Generate session ID if not provided
      const sessionId = context.sessionId || crypto.randomUUID();

      const execution = await workflowExecutor.startWorkflow(
        args.workflowId,
        userId,
        sessionId,
        args.initialContext || {}
      );

      const isAdminRequest = !!context?.adminUser || !!context?.adminId;
      const hydratedSteps = await hydrateWorkflowStepsForClient(
        execution.workflow.steps,
        context,
        {
          stripFormId: !isAdminRequest,
          sessionId: execution.sessionId
        }
      );

      return {
        ...execution,
        workflow: {
          ...execution.workflow,
          steps: hydratedSteps,
        }
      };
    },

    async executeWorkflowStep(
      _parent: unknown,
      args: {
        executionId: string;
        stepId: string;
        input?: any;
        timing: string;
      },
      context: any
    ) {
      const userId = String(context.userId!);
      await assertExecutionOwnership(args.executionId, userId);

      const timing = args.timing as TriggerTiming;

      const result = await workflowExecutor.executeStep(
        args.executionId,
        args.stepId,
        args.input,
        timing
      );

      return {
        success: result.success,
        result: (result as any).output,
        shouldProceed: result.shouldProceed,
        error: result.error,
        structuredError: result.structuredError,
      };
    },

    async completeWorkflowExecution(
      _parent: unknown,
      args: { executionId: string },
      context: any
    ) {
      const userId = String(context.userId!);
      await assertExecutionOwnership(args.executionId, userId);

      const result = await workflowExecutor.completeWorkflow(args.executionId);

      return {
        success: result.success,
        result: result.result,
        executionId: args.executionId,
        error: (result as any).error,
        structuredError: (result as any).structuredError,
      };
    },

    async cancelWorkflowExecution(
      _parent: unknown,
      args: { executionId: string; reason?: string },
      context: any
    ) {
      const userId = String(context.userId!);
      await assertExecutionOwnership(args.executionId, userId);

      await workflowExecutor.cancelWorkflow(args.executionId, args.reason);

      const execution = await prisma.workflowExecution.findUnique({
        where: { id: args.executionId },
        include: { workflow: true }
      });

      if (!execution) {
        throw new GraphQLError('Workflow execution not found', {
          extensions: {
            code: 'NOT_FOUND',
            http: { status: 404 },
          },
        });
      }

      return execution;
    }
  },

  Workflow: {
    createdAt: (parent: any) => parent.createdAt,
    updatedAt: (parent: any) => parent.updatedAt,
  },

  WorkflowStep: {
    createdAt: (parent: any) => parent.createdAt,
    updatedAt: (parent: any) => parent.updatedAt,
  },

  WorkflowExecution: {
    startedAt: (parent: any) => parent.startedAt,
    completedAt: (parent: any) => parent.completedAt,
    workflow: async (parent: any) => {
      if (parent.workflow) {
        return parent.workflow;
      }

      const workflow = await prisma.workflow.findUnique({
        where: { id: parent.workflowId },
        include: {
          steps: {
            orderBy: { order: 'asc' }
          }
        }
      });

      if (!workflow) return null;

      return workflow;
    }
  }
};

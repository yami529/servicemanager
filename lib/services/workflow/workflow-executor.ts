import { GraphQLError } from 'graphql';
import { workflowSessionStore } from './session-store';
import { prisma } from '@/lib/db/prisma';
import { redisClient } from '@/lib/redis/client';
import { notificationService } from '@/lib/services/notifications';
import { getActiveCoreService } from '@/lib/services/core-banking';
import { billerService } from '@/lib/services/billers/biller-service';
import { BillerCacheService } from '@/lib/services/billers/biller-cache-service';
import { reserveBillerFunds, releaseBillerFunds, resolveBillerSuspenseAccount } from '@/lib/services/billers/fund-reservation';
import { FundReservationService } from '@/lib/services/fund-reservation-service';
import { billerTransactionService } from "../billers/transactions";
import { ConfigurationService } from '@/lib/services/configuration-service';
import { walletTransactionService } from '@/lib/services/wallet-transaction-service';
import { accountEvents, AccountEvent } from '@/lib/events/account-events';
import { enqueueBalanceSync } from '@/lib/services/background/enqueue-balance-sync';
import { validationServiceDispatcher } from './validation-service-dispatcher';
import { AuditStatus, AuditUserType, auditLogger } from '@/lib/audit';
import { getRegionCurrency } from "@/lib/config/region-config";
import { resolvePlaceholders } from '@/lib/utils/placeholder-template';
import {
  WorkflowStep,
  TriggerTiming,
  TransferType,
  ScheduledPayment,
  MobileUser,
  MobileUserAccount,
  TransactionStatus,
  BillerTransactionStatus,
  Prisma,
} from '@prisma/client';
import { checkTransactionTypeLimit } from '@/lib/services/transactions/transaction-type-limit-gate';
import { getNestedValue } from '@/lib/utils/placeholder-template';
import { resolveVariables as resolveTemplateVariables } from './utils/variable-resolver';

export interface ExecutionContext {
  userId: string;
  sessionId: string;
  executionId: string;
  transferContext?: string; // MobileUserContext (MOBILE_BANKING or WALLET)
  source?: string; // TransactionSource (MOBILE_BANKING or WALLET)
  variables: Record<string, any>;
}

interface StepExecutionRequest {
  step: WorkflowStep;
  executionId: string;
  context: ExecutionContext;
  input?: any;
  timing: TriggerTiming;
}

interface WorkflowError {
  title?: string;
  message?: string;
  code?: string;
  type?: 'POPUP' | 'BANNER' | 'FIELD' | 'SNACKBAR';
  details?: any;
}

interface StepExecutionResponse {
  success: boolean;
  output?: any;
  error?: string;
  structuredError?: WorkflowError;
  shouldProceed: boolean;
}

export class WorkflowExecutor {

  private readonly IDEMPOTENCY_TTL = 86400; // 24 hours

  private async clearIdempotencyKey(key: string): Promise<void> {
    try {
      await redisClient.getPublisher().del(key);
    } catch (error) {
      console.warn(`[WorkflowExecutor] Failed to clear idempotency key ${key}:`, error);
    }
  }

  /**
   * Remember which account was used for a newly-created transaction so the
   * proofOfPayment resolver can fall back to core banking with a single
   * account lookup instead of scanning every user account.
   */
  private async cachePopAccountMapping(
    reference: string,
    accountNumber: string | null | undefined
  ): Promise<void> {
    if (!reference || !accountNumber) return;
    try {
      const redis = redisClient.getPublisher();
      await redis.setex(`pop:account:${reference}`, 600, accountNumber);
    } catch (error) {
      console.warn(`[WorkflowExecutor] Failed to cache POP account mapping for ${reference}:`, error);
    }
  }

  /**
   * Parse an amount string (e.g. from template resolution) into a number.
   * Strips commas and validates the result is finite and non-negative.
   */
  private parseAmountString(value: string): number {
    const cleaned = String(value).replace(/,/g, '');
    const parsed = Number(cleaned);

    if (Number.isNaN(parsed) || !Number.isFinite(parsed) || parsed < 0) {
      throw new Error(`Invalid amount: ${value}`);
    }

    return parsed;
  }

  /**
   * Atomically acquire an idempotency lock. Returns a cached result if the key
   * already has a completed result, or null if this caller should execute.
   */
  private async acquireIdempotencyLock(
    key: string
  ): Promise<StepExecutionResponse | null> {
    const redis = redisClient.getPublisher();

    try {
      const acquired = await redis.set(key, 'PENDING', 'EX', this.IDEMPOTENCY_TTL, 'NX');
      if (acquired === 'OK') {
        return null; // caller should execute
      }

      // Key already exists - wait briefly for the result to be cached
      const maxWaitMs = 5000;
      const pollIntervalMs = 100;
      const start = Date.now();

      while (Date.now() - start < maxWaitMs) {
        const value = await redis.get(key);
        if (value && value !== 'PENDING') {
          return JSON.parse(value);
        }
        await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
      }

      // Still pending after timeout - fail safe
      return {
        success: false,
        shouldProceed: false,
        error: 'Duplicate request is already being processed. Please try again shortly.',
        structuredError: {
          title: 'Duplicate Request',
          message: 'Duplicate request is already being processed. Please try again shortly.',
          code: 'DUPLICATE_REQUEST',
          type: 'POPUP'
        }
      };
    } catch (error) {
      console.warn(`[WorkflowExecutor] Idempotency lock failed, proceeding without lock:`, error);
      return null;
    }
  }

  /**
   * Cache a successful transaction result for idempotency
   */
  private async cacheIdempotencyResult(
    key: string,
    result: StepExecutionResponse
  ): Promise<StepExecutionResponse> {
    if (result.success) {
      try {
        const redis = redisClient.getPublisher();
        await redis.setex(key, this.IDEMPOTENCY_TTL, JSON.stringify(result));
        console.log(`[WorkflowExecutor] Cached idempotency result for key: ${key}`);
      } catch (error) {
        console.warn(`[WorkflowExecutor] Failed to cache idempotency result:`, error);
      }
    }
    return result;
  }

  private async assertOwnsSourceAccount(
    context: ExecutionContext,
    accountNumber: string
  ): Promise<StepExecutionResponse | null> {
    const sourceAccount = await prisma.mobileUserAccount.findFirst({
      where: { accountNumber },
      select: { mobileUserId: true, frozen: true, isActive: true }
    });

    if (!sourceAccount) {
      return {
        success: false,
        shouldProceed: false,
        error: 'Source account not found',
        structuredError: {
          title: 'Account Error',
          message: 'Your source account could not be verified.',
          code: 'SOURCE_NOT_FOUND',
          type: 'POPUP'
        }
      };
    }

    if (sourceAccount.frozen) {
      return {
        success: false,
        shouldProceed: false,
        error: 'Account frozen, please unfreeze the account',
        structuredError: {
          title: 'Account Frozen',
          message: 'Account frozen, please unfreeze the account',
          code: 'ACCOUNT_FROZEN',
          type: 'POPUP'
        }
      };
    }

    if (sourceAccount.isActive === false) {
      return {
        success: false,
        shouldProceed: false,
        error: 'Source account is inactive',
        structuredError: {
          title: 'Account Inactive',
          message: 'Source account is inactive',
          code: 'ACCOUNT_INACTIVE',
          type: 'POPUP'
        }
      };
    }

    if (sourceAccount.mobileUserId !== parseInt(context.userId, 10)) {
      return {
        success: false,
        shouldProceed: false,
        error: 'Source account does not belong to user',
        structuredError: {
          title: 'Account Error',
          message: 'Source account does not belong to user',
          code: 'ACCOUNT_NOT_OWNED',
          type: 'POPUP'
        }
      };
    }

    return null;
  }

  private async getNextActiveStepId(
    workflowId: string,
    currentStepId: string
  ): Promise<string | null> {
    const steps = await prisma.workflowStep.findMany({
      where: {
        workflowId,
        isActive: true,
      },
      orderBy: { order: 'asc' },
      select: { id: true },
    });

    const index = steps.findIndex((s: any) => s.id === currentStepId);
    if (index < 0) {
      return null;
    }

    return steps[index + 1]?.id ?? null;
  }

  private findSourceAccountNumber(context: Record<string, any>): string | undefined {
    const search = (obj: any): string | undefined => {
      if (!obj || typeof obj !== 'object') return undefined;
      for (const [key, value] of Object.entries(obj)) {
        if (typeof value === 'string' && (key === 'fromAccountNumber' || key === 'debitAccount')) {
          return value;
        }
        if (typeof value === 'object' && value !== null) {
          const found = search(value);
          if (found) return found;
        }
      }
      return undefined;
    };
    return search(context);
  }

  /**
   * Start a new workflow execution
   */
  async startWorkflow(
    workflowId: string,
    userId: string,
    sessionId: string,
    initialContext: any = {}
  ) {
    // Verify workflow exists and is active
    const workflow = await prisma.workflow.findUnique({
      where: { id: workflowId },
      include: {
        steps: {
          orderBy: { order: 'asc' }
        }
      }
    });

    if (!workflow) {
      throw new Error('Workflow not found');
    }

    if (!workflow.isActive) {
      throw new Error('Workflow is not active');
    }

    // Create execution record
    const firstActiveStep = workflow.steps.find((s: any) => s.isActive);
    const execution = await prisma.workflowExecution.create({
      data: {
        workflowId,
        userId,
        sessionId,
        status: 'IN_PROGRESS',
        currentStepId: firstActiveStep?.id
      },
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

    // Initialize Redis session context
    await workflowSessionStore.setContext(sessionId, {
      userId,
      workflowId,
      executionId: execution.id,
      ...initialContext
    });

    return execution;
  }

  /**
   * Execute a workflow step
   */
  async executeStep(
    executionId: string,
    stepId: string,
    stepInput: any,
    timing: TriggerTiming
  ): Promise<StepExecutionResponse> {
    console.log(`[WorkflowExecutor] executeStep starting: executionId=${executionId}, stepId=${stepId}, timing=${timing}`);
    console.log(`[WorkflowExecutor] executeStep input:`, JSON.stringify(stepInput, null, 2));

    // Get execution details
    const execution = await prisma.workflowExecution.findUnique({
      where: { id: executionId }
    });

    if (!execution) {
      throw new Error('Workflow execution not found');
    }

    if (execution.status !== 'IN_PROGRESS') {
      throw new Error(`Workflow execution is ${execution.status}`);
    }

    // Get step details
    const step = await prisma.workflowStep.findUnique({
      where: { id: stepId }
    });

    if (step) {
      console.log(`[WorkflowExecutor] Step Details: type=${step.type}, mode=${step.executionMode}, timing=${step.triggerTiming}`);
    }

    if (!step) {
      throw new Error('Workflow step not found');
    }

    if (step.workflowId !== execution.workflowId) {
      throw new Error('Step does not belong to this workflow execution');
    }

    if (stepId !== execution.currentStepId) {
      throw new Error(`Expected current step ${execution.currentStepId}, but received ${stepId}`);
    }

    // Get current context from Redis
    let context: Record<string, any>;
    try {
      context = await workflowSessionStore.getContext(execution.sessionId);
    } catch (error) {
      console.error(`[WorkflowExecutor] Failed to load session context for execution ${executionId}:`, error);
      return {
        success: false,
        shouldProceed: false,
        error: 'Failed to load workflow session. Please try again.',
        structuredError: {
          title: 'Session Error',
          message: 'Failed to load workflow session. Please try again.',
          code: 'SESSION_ERROR',
          type: 'POPUP'
        }
      };
    }

    // OTP step: handled internally (no triggerEndpoint required)
    if (step.type === 'OTP') {
      const otpKey = `otp_${stepId}`;
      const otpState = (context?.[otpKey] ?? null) as
        | {
          code: string;
          expiresAt: string;
          attempts: number;
          sentTo?: string;
          sentAt?: string;
        }
        | null;

      if (timing === 'BEFORE_STEP') {
        // Resolve destinations based on preferences and availability
        const userIdInt = parseInt(String(execution.userId), 10);
        const user = await prisma.mobileUser.findUnique({
          where: { id: userIdInt },
          include: { profile: true },
        });

        if (!user) {
          return {
            success: false,
            shouldProceed: false,
            error: 'User not found',
          };
        }

        const code = Math.floor(100000 + Math.random() * 900000).toString();
        const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

        const sentToDetails: string[] = [];
        if (user.phoneNumber) sentToDetails.push(user.phoneNumber);
        if (user.profile?.email) sentToDetails.push(user.profile.email);
        const sentTo = sentToDetails.join(", ");

        await workflowSessionStore.updateContext(execution.sessionId, {
          [otpKey]: {
            code,
            expiresAt: expiresAt.toISOString(),
            attempts: 0,
            sentTo,
            sentAt: new Date().toISOString(),
          },
        });

        let delivery;
        try {
          delivery = await notificationService.sendOTP(user, code);
        } catch (err: any) {
          return {
            success: false,
            shouldProceed: false,
            error: err.message || 'Failed to send OTP',
          };
        }

        return {
          success: true,
          shouldProceed: true,
          output: {
            sentTo: delivery.channels.join(" and ").toLowerCase(),
            expiresInSeconds: 600,
          },
        };
      }

      if (timing === 'AFTER_STEP') {
        const submitted =
          stepInput?.otpCode?.toString() ??
          stepInput?.code?.toString() ??
          stepInput?.otp?.toString() ??
          '';

        if (!otpState) {
          return {
            success: false,
            shouldProceed: false,
            error: 'OTP session not initialized. Please request a new code.',
          };
        }

        if (!submitted) {
          return {
            success: false,
            shouldProceed: false,
            error: 'OTP code is required',
          };
        }

        const attempts = typeof otpState.attempts === 'number' ? otpState.attempts : 0;
        if (attempts >= 5) {
          return {
            success: false,
            shouldProceed: false,
            error: 'Too many failed attempts. Please request a new code.',
          };
        }

        const expiresAt = otpState.expiresAt ? new Date(otpState.expiresAt) : null;
        if (expiresAt && new Date() > expiresAt) {
          return {
            success: false,
            shouldProceed: false,
            error: 'OTP expired. Please request a new code.',
          };
        }

        if (otpState.code !== submitted) {
          await workflowSessionStore.updateContext(execution.sessionId, {
            [otpKey]: {
              ...otpState,
              attempts: attempts + 1,
            },
          });

          return {
            success: false,
            shouldProceed: false,
            error: 'Invalid OTP code',
          };
        }

        // OTP verified: clear OTP state to prevent reuse
        await workflowSessionStore.updateContext(execution.sessionId, {
          [otpKey]: null,
        });

        const nextStepId = await this.getNextActiveStepId(
          execution.workflowId,
          stepId
        );

        const advanceResult = await this.advanceStepIfInProgress(
          executionId,
          nextStepId,
          'Workflow cancelled while verifying OTP'
        );
        if (!advanceResult.advanced) {
          return this.stepCancelledResponse();
        }

        return {
          success: true,
          shouldProceed: true,
          output: { verified: true },
        };
      }
    }

    // Check if this step requires trigger at this timing.
    // Only VALIDATION steps with SERVER_VALIDATION mode are always forced server-side;
    // POST_TRANSACTION and BILL_TRANSACTION respect their configured triggerTiming.
    const requiresServerExecution =
      step.type === 'VALIDATION' && step.executionMode === 'SERVER_VALIDATION';

    if (
      !requiresServerExecution &&
      (step.executionMode === 'CLIENT_ONLY' ||
        (step.triggerTiming !== timing &&
          step.triggerTiming !== 'BOTH' &&
          !(step.triggerTiming === 'IMMEDIATE' && (timing === 'BEFORE_STEP' || timing === 'AFTER_STEP'))))
    ) {
      // No trigger needed, just store input if provided
      if (timing === 'AFTER_STEP' && stepInput) {
        const stepKey = this.getStepKey(step);
        await workflowSessionStore.updateContext(execution.sessionId, {
          [stepKey]: stepInput,
          [`${stepKey}_result`]: stepInput // Store alias for consistency with server steps
        });
      }

      if (timing === 'AFTER_STEP') {
        const nextStepId = await this.getNextActiveStepId(
          execution.workflowId,
          stepId
        );

        if (nextStepId) {
          const advanceResult = await this.advanceStepIfInProgress(
            executionId,
            nextStepId,
            'Workflow cancelled during client step'
          );
          if (!advanceResult.advanced) {
            return this.stepCancelledResponse();
          }
        } else {
          // No more steps, complete workflow.
          // Persist a formatted final result so mobile (and any other
          // completeWorkflowExecution caller) sees the real outcome instead
          // of an empty finalResult that always reads as "failed" downstream.
          const displayResult = this.buildFinalResultForStep(true, stepInput, step, context);

          const completeResult = await this.completeWorkflowIfInProgress(
            executionId,
            'Workflow cancelled during client step completion',
            displayResult
          );
          if (!completeResult.completed) {
            return this.stepCancelledResponse();
          }
        }
      }

      // Extend session TTL
      await workflowSessionStore.extendSession(execution.sessionId);

      return {
        success: true,
        shouldProceed: true
      };
    }

    // Store input in context if provided
    if (timing === 'AFTER_STEP' && stepInput) {
      const stepKey = this.getStepKey(step);
      context[stepKey] = stepInput;
      await workflowSessionStore.updateContext(execution.sessionId, context);
    }

    // Execute backend trigger
    try {
      // Look up source account context for transaction tracking based on the actual source account
      let transferContext: string | undefined;
      try {
        const sourceAccountNumber = this.findSourceAccountNumber(context);
        if (sourceAccountNumber) {
          const sourceAccount = await prisma.mobileUserAccount.findFirst({
            where: { accountNumber: sourceAccountNumber },
            select: { context: true }
          });
          if (sourceAccount) {
            transferContext = sourceAccount.context ?? undefined;
          }
        }

        // Fallback to primary account if source account not found in context
        if (!transferContext) {
          const userIdInt = parseInt(execution.userId);
          const primaryAccount = await prisma.mobileUserAccount.findFirst({
            where: {
              mobileUserId: userIdInt,
              isPrimary: true
            },
            select: { context: true }
          });

          if (primaryAccount) {
            transferContext = primaryAccount.context ?? undefined;
          }
        }
      } catch (e) {
        console.warn(`[WorkflowExecutor] Could not determine transferContext for user ${execution.userId}:`, e);
      }

      const executionContext: ExecutionContext = {
        userId: execution.userId,
        sessionId: execution.sessionId,
        executionId: executionId,
        transferContext,
        source: transferContext === 'WALLET' ? 'WALLET' : 'MOBILE_BANKING',
        variables: context
      };

      console.log(`[WorkflowExecutor] Executing backend trigger for step ${stepId}`);
      console.log(`[WorkflowExecutor] ExecutionContext variables keys:`, Object.keys(context));

      const result = await this.executeTrigger({
        step,
        executionId,
        context: executionContext,
        input: stepInput,
        timing
      });

      // Store trigger result in context
      if (result.output) {
        const stepKey = this.getStepKey(step);
        await workflowSessionStore.updateContext(execution.sessionId, {
          [`${stepKey}_result`]: result.output
        });
      }

      // Extend session TTL
      await workflowSessionStore.extendSession(execution.sessionId);

      if (timing === 'AFTER_STEP' && result.shouldProceed) {
        const nextStepId = await this.getNextActiveStepId(
          execution.workflowId,
          stepId
        );

        if (nextStepId) {
          const advanceResult = await this.advanceStepIfInProgress(
            executionId,
            nextStepId,
            'Workflow cancelled during server step'
          );
          if (!advanceResult.advanced) {
            return this.stepCancelledResponse();
          }
        } else {
          // No more steps, complete workflow.
          // Note: Trigger return value will be the step result, not the workflow completion result.
          // completeWorkflow is called side-effectually here, so persist a formatted
          // final result (using this step's own trigger output) instead of leaving
          // finalResult empty - mobile reads execution.finalResult directly when it
          // sees the execution already COMPLETED, without calling completeWorkflowExecution.
          const displayResult = result.output
            ? this.buildFinalResultForStep(result.success, result.output, step, context)
            : undefined;

          const completeResult = await this.completeWorkflowIfInProgress(
            executionId,
            'Workflow cancelled during server step completion',
            displayResult
          );
          if (!completeResult.completed) {
            return this.stepCancelledResponse();
          }
        }
      }

      return result;

    } catch (error: any) {
      console.error(`[WorkflowExecutor] Step execution failed for step ${stepId}:`, error);

      const message = error.message || 'Step execution failed';

      // Mark the workflow execution as failed so it cannot be retried as if still in progress.
      try {
        await this.failWorkflowIfInProgress(executionId, message);
      } catch (updateError) {
        console.error(`[WorkflowExecutor] Failed to update execution status after step failure:`, updateError);
      }

      // Check if retry is configured
      if (step.retryConfig) {
        const retryConfig = step.retryConfig as any;
        // TODO: Implement retry logic
      }

      return {
        success: false,
        error: message,
        shouldProceed: false
      };
    }
  }

  /**
   * Complete workflow execution
   */
  async completeWorkflow(executionId: string) {
    const execution = await prisma.workflowExecution.findUnique({
      where: { id: executionId },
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
      throw new Error('Workflow execution not found');
    }

    if (execution.status !== 'IN_PROGRESS') {
      throw new Error(`Workflow execution is ${execution.status}`);
    }

    // Get final accumulated context from Redis
    const finalContext = await workflowSessionStore.getContext(execution.sessionId);

    // Map data according to workflow configuration
    const mappedData = this.mapContextToAPI(execution.workflow, finalContext);

    // Find final API step or Transaction step to determine result validation
    const sortedSteps = execution.workflow.steps.sort((a: any, b: any) => b.order - a.order);
    const finalStep = sortedSteps[0];
    const finalApiStep = sortedSteps.find((s: any) => s.type === 'API_CALL');

    let finalResult: any = null;

    // Submit to final API if configured
    if (finalApiStep && finalApiStep.triggerEndpoint) {
      try {
        finalResult = await this.submitToAPI(finalApiStep, mappedData);
        console.log('✅ POST_TRANSACTION response:', JSON.stringify(finalResult, null, 2));
      } catch (error: any) {
        console.error('Final API submission failed:', error);

        // Update execution as failed
        const errorMsg = error.message || 'API submission failed';
        await this.failWorkflowIfInProgress(executionId, errorMsg);

        return {
          success: false,
          result: mappedData,
          executionId,
          error: errorMsg,
          structuredError: {
            title: 'Submission Failed',
            message: errorMsg,
            code: 'API_ERROR',
            type: 'POPUP'
          }
        };
      }
    }

    // If no final API call, try to use the result of the last step
    if (!finalResult && finalStep) {
      const stepKey = this.getStepKey(finalStep);
      // Results are stored with _result suffix
      const stepResult = finalContext[`${stepKey}_result`];

      if (stepResult) {
        console.log(`✅ Using result from last step (${finalStep.type}):`, JSON.stringify(stepResult, null, 2));
        finalResult = {
          success: true,
          result: stepResult,
          transaction: stepResult?.transaction || stepResult // Fallback
        };
      }
    }

    // Update execution with final result only if still in progress.
    const completeResult = await this.completeWorkflowIfInProgress(
      executionId,
      'Workflow cancelled during completion',
      finalResult || mappedData
    );

    if (!completeResult.completed) {
      return {
        success: false,
        result: mappedData,
        executionId,
        error: 'Workflow was cancelled',
        structuredError: {
          title: 'Cancelled',
          message: 'Workflow was cancelled',
          code: 'WORKFLOW_CANCELLED',
          type: 'POPUP'
        }
      };
    }

    // Clean up Redis session data
    await workflowSessionStore.clearSession(execution.sessionId);

    console.log('✅ POST_TRANSACTION response:', JSON.stringify(finalResult, null, 2));

    // Transform the result into a display-ready format for mobile
    // Pass the final step so we can use configured success/failure messages,
    // and the full session context so template variables like
    // {{ step_N_result.field }} can resolve against prior step outputs.
    const displayResult = this.formatForDisplay(finalResult || mappedData, finalStep, finalContext);

    console.log('🎯 Workflow completion - display result:', JSON.stringify(displayResult, null, 2));

    return {
      success: true,
      result: displayResult
    };
  }

  /**
   * Wrap a single step's own trigger/input result into the same shape
   * completeWorkflow()'s last-step fallback uses, then format it for display.
   * Used when a step turns out to be the last one in the workflow, so the
   * persisted finalResult reflects that step's real outcome instead of
   * being left empty.
   */
  private buildFinalResultForStep(success: boolean, stepResult: any, step: any, sessionContext?: any): any {
    const finalResult = {
      success,
      result: stepResult,
      transaction: stepResult?.transaction || stepResult
    };
    return this.formatForDisplay(finalResult, step, sessionContext);
  }

  /**
   * Format transaction result for mobile display
   */
  private formatForDisplay(apiResult: any, finalStep?: any, sessionContext?: any): any {
    const resolve = (template: string | undefined): string | undefined => {
      if (!template) return undefined;
      return resolvePlaceholders(template, (key) => {
        // Prefer the full session context (step_N_result.field) so display
        // messages can reference prior step outputs (e.g. a token from an
        // earlier step). Fall back to the final apiResult fields.
        const ctxValue = sessionContext != null
          ? this.getNestedValue(sessionContext, key)
          : undefined;
        if (ctxValue != null) return String(ctxValue);
        const resultValue = this.getNestedValue(apiResult, key);
        return resultValue != null ? String(resultValue) : undefined;
      });
    };

    // Extract configured messages from workflow step config
    const configuredSuccessMsg = resolve(finalStep?.config?.content)
      || resolve(finalStep?.config?.successMessage)
      || resolve(finalStep?.config?.message);
    const configuredFailureMsg = resolve(finalStep?.config?.failureMessage);

    // Look for a transaction reference in the session context (prior step
    // outputs) so POP can be fetched even when the final apiResult doesn't
    // carry one (e.g. BILL_TRANSACTION where the txn id lives on an earlier
    // step result like step_3_result.transactionReference).
    const ctxRef = sessionContext
      ? (() => {
          const keys = Object.keys(sessionContext);
          for (const key of keys) {
            const value = this.getNestedValue(sessionContext[key], 'transactionReference')
              || this.getNestedValue(sessionContext[key], 'reference')
              || this.getNestedValue(sessionContext[key], 'transactionId')
              || this.getNestedValue(sessionContext[key], 'ourTransactionId')
              || this.getNestedValue(sessionContext[key], 't24Reference')
              || this.getNestedValue(sessionContext[key], 'result.transactionReference')
              || this.getNestedValue(sessionContext[key], 'result.reference');
            if (value) return value;
          }
          return undefined;
        })()
      : undefined;

    if (apiResult && typeof apiResult === 'object') {
      const transactionSuccess = apiResult.success === true;
      const transaction = apiResult.transaction;
      const result = apiResult.result || {};
      const apiMessage = resolve(apiResult.message) || result.message;

      if (transactionSuccess) {
        return {
          displayType: AuditStatus.SUCCESS,
          title: 'Transaction Successful',
          message: configuredSuccessMsg || apiMessage || 'Your transaction was completed successfully',
          transactionReference: transaction?.reference || transaction?.t24Reference || transaction?.ourTransactionId || transaction?.id || result.transactionId || ctxRef || 'N/A',
          rawData: apiResult
        };
      } else {
        return {
          displayType: AuditStatus.FAILURE,
          title: 'Transaction Failed',
          message: configuredFailureMsg || apiResult.error || result.error || apiMessage || 'Transaction could not be completed. Please try again.',
          transactionReference: transaction?.reference || transaction?.t24Reference || transaction?.ourTransactionId || transaction?.id || ctxRef || null,
          rawData: apiResult
        };
      }
    }

    return {
      displayType: AuditStatus.FAILURE,
      title: 'Transaction Status Unknown',
      message: configuredFailureMsg || 'Unable to determine transaction status. Please contact support.',
      transactionReference: null,
      rawData: apiResult
    };
  }

  private getNestedValue(obj: any, path: string): any {
    return path.split('.').reduce((current, key) => current?.[key], obj);
  }

  /**
   * Cancel workflow execution.
   * - Idempotent for already-CANCELLED executions.
   * - Releases any pending fund holds associated with the execution.
   * - Throws structured GraphQLError for terminal states.
   */
  async cancelWorkflow(executionId: string, reason?: string) {
    const execution = await prisma.workflowExecution.findUnique({
      where: { id: executionId }
    });

    if (!execution) {
      throw new GraphQLError('Workflow execution not found', {
        extensions: {
          code: 'NOT_FOUND',
          http: { status: 404 },
        },
      });
    }

    if (execution.status === 'CANCELLED') {
      return true;
    }

    if (execution.status === 'COMPLETED') {
      throw new GraphQLError('Workflow execution is already completed', {
        extensions: {
          code: 'ALREADY_COMPLETED',
          http: { status: 409 },
        },
      });
    }

    if (execution.status === 'FAILED') {
      throw new GraphQLError('Workflow execution has already failed', {
        extensions: {
          code: 'ALREADY_FAILED',
          http: { status: 409 },
        },
      });
    }

    if (execution.status !== 'IN_PROGRESS') {
      throw new GraphQLError(`Workflow execution is ${execution.status}`, {
        extensions: {
          code: 'INVALID_STATE',
          http: { status: 409 },
        },
      });
    }

    // Release any pending fund holds before marking the execution cancelled.
    await this.releasePendingWorkflowFunds(executionId, reason);

    // Update execution status
    await prisma.workflowExecution.update({
      where: { id: executionId },
      data: {
        status: 'CANCELLED',
        error: reason,
        completedAt: new Date()
      }
    });

    // Clean up Redis session data
    await workflowSessionStore.clearSession(execution.sessionId);

    return true;
  }

  /**
   * Reverse pending fund holds tied to a workflow execution.
   */
  private async releasePendingWorkflowFunds(executionId: string, reason?: string): Promise<void> {
    const pendingStatuses = [TransactionStatus.PENDING];
    const [pendingFdhTxs, pendingBillerTxs] = await Promise.all([
      prisma.fdhTransaction.findMany({
        where: { workflowExecutionId: executionId, status: { in: pendingStatuses } }
      }),
      prisma.billerTransaction.findMany({
        where: { workflowExecutionId: executionId, status: { in: [BillerTransactionStatus.PENDING] } },
        include: { biller: true }
      })
    ]);

    const handledBillerTxIds = new Set<string>();

    for (const fdhTx of pendingFdhTxs) {
      if (!fdhTx.t24Reference) continue;

      const matchingBillerTx = pendingBillerTxs.find(
        (bt) => bt.ourTransactionId === fdhTx.t24Reference
      );

      try {
        if (matchingBillerTx) {
          await this.releaseBillerTransactionHold(fdhTx, matchingBillerTx);
          handledBillerTxIds.add(matchingBillerTx.id);
        } else {
          await this.releaseGeneralHold(fdhTx);
        }
      } catch (releaseError: any) {
        // TODO: if release failed the external hold may still exist; flag for manual reconciliation instead of silently marking FAILED.
        console.error(
          `[WorkflowExecutor] Failed to release hold for fdh transaction ${fdhTx.id} on cancel:`,
          releaseError
        );
      }

      await prisma.fdhTransaction.update({
        where: { id: fdhTx.id },
        data: {
          status: 'FAILED',
          errorMessage: reason || 'Workflow cancelled',
          errorCode: 'CANCELLED'
        }
      }).catch((e) => console.error(`[WorkflowExecutor] Failed to mark fdh transaction ${fdhTx.id} failed on cancel:`, e));
    }

    for (const billerTx of pendingBillerTxs) {
      if (handledBillerTxIds.has(billerTx.id)) continue;
      if (!billerTx.debitAccount) continue;

      try {
        await this.releaseBillerTransactionHoldFromBillerTx(billerTx);
      } catch (releaseError: any) {
        // TODO: if release failed the external hold may still exist; flag for manual reconciliation instead of silently marking FAILED.
        console.error(
          `[WorkflowExecutor] Failed to release hold for biller transaction ${billerTx.id} on cancel:`,
          releaseError
        );
      }

      await prisma.billerTransaction.update({
        where: { id: billerTx.id },
        data: {
          status: 'FAILED',
          errorMessage: reason || 'Workflow cancelled',
          errorCode: 'CANCELLED'
        }
      }).catch((e) => console.error(`[WorkflowExecutor] Failed to mark biller transaction ${billerTx.id} failed on cancel:`, e));
    }
  }

  private async releaseBillerTransactionHold(fdhTx: any, billerTx: any): Promise<void> {
    if (!fdhTx.fromAccountNumber || !fdhTx.t24Reference) return;

    const sourceAccountRecord = await prisma.mobileUserAccount.findFirst({
      where: { accountNumber: fdhTx.fromAccountNumber }
    });
    const isWalletSource = sourceAccountRecord?.context === 'WALLET';
    const suspenseAccount = billerTx.biller?.suspenseAccount?.trim()
      ? billerTx.biller.suspenseAccount.trim()
      : await ConfigurationService.getOutboundSuspenseAccount();

    await releaseBillerFunds({
      sourceAccountNumber: fdhTx.fromAccountNumber,
      amount: Number(fdhTx.amount),
      reference: fdhTx.t24Reference,
      currency: fdhTx.currency,
      description: `Workflow cancelled: ${fdhTx.description}`,
      suspenseAccount,
      isWalletSource,
      sourceAccountRecord
    });

    await prisma.billerTransaction.update({
      where: { id: billerTx.id },
      data: {
        status: 'FAILED',
        errorMessage: 'Workflow cancelled',
        errorCode: 'CANCELLED'
      }
    });
  }

  private async releaseGeneralHold(fdhTx: any): Promise<void> {
    if (!fdhTx.fromAccountNumber || !fdhTx.t24Reference) return;

    const generalSuspense = await ConfigurationService.getOutboundSuspenseAccount();
    await FundReservationService.releaseFunds(
      Number(fdhTx.amount),
      fdhTx.fromAccountNumber,
      fdhTx.t24Reference,
      `Workflow cancelled: ${fdhTx.description}`,
      generalSuspense
    );
  }

  private async releaseBillerTransactionHoldFromBillerTx(billerTx: any): Promise<void> {
    if (!billerTx.debitAccount || !billerTx.ourTransactionId) return;

    const sourceAccountRecord = await prisma.mobileUserAccount.findFirst({
      where: { accountNumber: billerTx.debitAccount }
    });
    const isWalletSource = sourceAccountRecord?.context === 'WALLET';
    const suspenseAccount = billerTx.biller?.suspenseAccount?.trim()
      ? billerTx.biller.suspenseAccount.trim()
      : await ConfigurationService.getOutboundSuspenseAccount();

    await releaseBillerFunds({
      sourceAccountNumber: billerTx.debitAccount,
      amount: Number(billerTx.amount),
      reference: billerTx.ourTransactionId,
      currency: billerTx.currency,
      description: `Workflow cancelled: ${billerTx.transactionType}`,
      suspenseAccount,
      isWalletSource,
      sourceAccountRecord
    });
  }

  /**
   * Atomically advance the current step only if the execution is still IN_PROGRESS.
   * If the execution was cancelled while the step was in flight, releases any
   * pending holds and returns { advanced: false }.
   */
  private async advanceStepIfInProgress(
    executionId: string,
    nextStepId: string | null,
    reason?: string
  ): Promise<{ advanced: boolean }> {
    const result = await prisma.workflowExecution.updateMany({
      where: { id: executionId, status: 'IN_PROGRESS' },
      data: { currentStepId: nextStepId }
    });

    if (result.count === 0) {
      await this.releasePendingWorkflowFunds(
        executionId,
        reason || 'Workflow cancelled during step execution'
      );
      return { advanced: false };
    }

    return { advanced: true };
  }

  /**
   * Atomically complete the workflow only if it is still IN_PROGRESS.
   * If it was cancelled while the final step was in flight, releases any
   * pending holds and returns { completed: false }.
   */
  private async completeWorkflowIfInProgress(
    executionId: string,
    reason?: string,
    finalResult?: any
  ): Promise<{ completed: boolean }> {
    const data: any = { status: 'COMPLETED', completedAt: new Date() };
    if (finalResult !== undefined) {
      data.finalResult = finalResult;
    }

    const result = await prisma.workflowExecution.updateMany({
      where: { id: executionId, status: 'IN_PROGRESS' },
      data
    });

    if (result.count === 0) {
      await this.releasePendingWorkflowFunds(
        executionId,
        reason || 'Workflow cancelled during completion'
      );
      return { completed: false };
    }

    return { completed: true };
  }

  /**
   * Atomically mark the workflow failed only if it is still IN_PROGRESS.
   */
  private async failWorkflowIfInProgress(executionId: string, error: string): Promise<void> {
    await prisma.workflowExecution.updateMany({
      where: { id: executionId, status: 'IN_PROGRESS' },
      data: { status: 'FAILED', error, completedAt: new Date() }
    });
  }

  private stepCancelledResponse(): StepExecutionResponse {
    return {
      success: false,
      shouldProceed: false,
      error: 'Workflow was cancelled',
      structuredError: {
        title: 'Cancelled',
        message: 'Workflow was cancelled',
        code: 'WORKFLOW_CANCELLED',
        type: 'POPUP'
      }
    };
  }

  /**
   * Execute a scheduled transfer using workflow logic
   */
  async executeScheduledTransfer(payment: ScheduledPayment, user: MobileUser): Promise<StepExecutionResponse> {
    console.log(`[WorkflowExecutor] Executing scheduled transfer ${payment.id}`);

    // Create execution context
    const context: ExecutionContext = {
      userId: String(user.id),
      sessionId: `SCHEDULED-${payment.id}`,
      executionId: `SCH-EXEC-${payment.id}`,
      source: 'MOBILE_BANKING',
      variables: {
        amount: payment.amount,
        currency: payment.currency,
        description: payment.description,
        fromAccountNumber: payment.fromAccountNumber,
        toAccountNumber: payment.toAccountNumber,
        transferType: payment.transferType,
        bankCode: payment.bankCode,
        bankName: payment.bankName,
        reference: payment.transactionId || `SCH-${payment.id}`
      }
    };

    // Create synthetic workflow step
    // We cast to any to bypass strict WorkflowStep type requirements since we only need specific fields
    const step: any = {
      id: `SCH-STEP-${payment.id}`,
      type: 'POST_TRANSACTION',
      label: 'Scheduled Transfer',
      config: {
        transactionType: payment.transferType,
        parameterMapping: {
          amount: '{{ amount }}',
          currency: '{{ currency }}',
          description: '{{ description }}',
          fromAccountNumber: '{{ fromAccountNumber }}',
          toAccountNumber: '{{ toAccountNumber }}',
          transferType: '{{ transferType }}',
          bankCode: '{{ bankCode }}',
          reference: '{{ reference }}'
        }
      }
    };

    return this.handlePostTransactionStep(step, context, {});
  }

  /**
   * Execute a scheduled bill payment using workflow logic
   */
  async executeScheduledBillPayment(payment: ScheduledPayment, user: MobileUser): Promise<StepExecutionResponse> {
    console.log(`[WorkflowExecutor] Executing scheduled bill payment ${payment.id}`);

    // Create execution context
    const context: ExecutionContext = {
      userId: String(user.id),
      sessionId: `SCHEDULED-${payment.id}`,
      executionId: `SCH-EXEC-${payment.id}`,
      source: 'MOBILE_BANKING',
      variables: {
        customerId: payment.billerAccountNumber,
        amount: payment.amount,
        currency: payment.currency,
        debitAccount: payment.fromAccountNumber,
        reference: payment.transactionId || `SCH-${payment.id}`
      }
    };

    // Create synthetic workflow step
    const step: any = {
      id: `SCH-STEP-${payment.id}`,
      type: 'BILL_TRANSACTION',
      label: 'Scheduled Bill Payment',
      config: {
        billerType: payment.billerType,
        parameterMapping: {
          amount: '{{ amount }}',
          customerId: '{{ customerId }}',
          debitAccount: '{{ debitAccount }}',
          reference: '{{ reference }}'
        }
      }
    };

    return this.handleBillTransactionStep(step, context, {});
  }

  /**
   * Execute trigger for a step
   */
  private async executeTrigger(
    request: StepExecutionRequest
  ): Promise<StepExecutionResponse> {
    const { step, context, input } = request;

    // Support built-in POST_TRANSACTION if no endpoint is configured
    if (step.type === 'POST_TRANSACTION' && !step.triggerEndpoint) {
      console.log(`[WorkflowExecutor] Handling ${step.type} step ${step.id}`);
      return this.handlePostTransactionStep(step, context, input);
    }

    if (step.type === 'VALIDATION') {
      return this.handleServerValidationStep(step, context, input);
    }

    if (step.type === 'BILL_TRANSACTION') {
      return this.handleBillTransactionStep(step, context, input);
    }

    // Handle different execution modes
    switch (step.executionMode) {
      case 'SERVER_SYNC':
        return this.handleServerSyncStep(step, context, input);

      case 'SERVER_ASYNC':
        return this.handleServerAsyncStep(step, context, input);

      case 'SERVER_VALIDATION':
        return this.handleServerValidationStep(step, context, input);

      default:
        return {
          success: true,
          shouldProceed: true
        };
    }
  }

  /**
   * Handle synchronous server step
   */
  private async handleServerSyncStep(
    step: WorkflowStep,
    context: ExecutionContext,
    input: any
  ): Promise<StepExecutionResponse> {
    if (!step.triggerEndpoint) {
      return {
        success: false,
        error: 'Trigger endpoint not configured for sync step',
        structuredError: {
          title: 'Configuration Error',
          message: 'Server trigger is not configured for this step.',
          code: 'CONFIG_ERROR',
          type: 'BANNER'
        },
        shouldProceed: false
      };
    }

    const result = await this.makeAPICall(
      step.triggerEndpoint,
      step.triggerConfig,
      context,
      input,
      step.timeoutMs || 30000
    );

    return {
      success: result.success,
      output: result.data,
      error: result.error,
      shouldProceed: result.success
    };
  }

  /**
   * Handle asynchronous server step (fire and forget)
   */
  private async handleServerAsyncStep(
    step: WorkflowStep,
    context: ExecutionContext,
    input: any
  ): Promise<StepExecutionResponse> {
    if (!step.triggerEndpoint) {
      throw new Error('Trigger endpoint not configured for async step');
    }

    // Fire and forget - don't wait for response
    this.makeAPICall(
      step.triggerEndpoint,
      step.triggerConfig,
      context,
      input,
      step.timeoutMs || 30000
    ).catch(error => {
      console.error('Async step trigger failed:', error);
    });

    return {
      success: true,
      shouldProceed: true,
      output: { message: 'Async trigger initiated' }
    };
  }

  /**
   * Handle validation step
   */
  private async handleServerValidationStep(
    step: WorkflowStep,
    context: ExecutionContext,
    input: any
  ): Promise<StepExecutionResponse> {
    const config = (step.config as any) || {};
    const serviceId = config.serviceId;
    const methodId = config.methodId;
    const parameterMapping = config.parameterMapping || {};

    // --- Specific handler for T24 validate_account ---
    // --- Centralized Service Dispatcher ---
    if (serviceId && methodId) {
      try {
        const resolvedParams: Record<string, any> = {};
        for (const [paramName, mappingExpr] of Object.entries(parameterMapping)) {
          resolvedParams[paramName] = this.resolveVariables(mappingExpr as string, context, input);
        }

        // The admin UI saves the selected biller endpoint as a top-level
        // config.endpointId (see app/(dashboard)/system/workflows/[id]/page.tsx),
        // not as a parameterMapping entry - mirror how handleBillTransactionStep
        // reads it, so the dispatcher's biller handler (which reads
        // params.endpointId) actually receives it instead of always failing
        // with "No biller endpoint configured".
        if (serviceId === 'billers' && config.endpointId) {
          resolvedParams.endpointId = config.endpointId;
        }

        console.log(`[WorkflowExecutor] Validation Step starting: ${serviceId}:${methodId}`, {
          resolvedParams
        });

        const dispatchResult = await validationServiceDispatcher.dispatch(
          serviceId,
          methodId,
          resolvedParams
        );

        console.log(`[WorkflowExecutor] Validation Dispatch Result for ${serviceId}:${methodId}:`, {
          success: dispatchResult.success,
          output: JSON.stringify(dispatchResult.output, null, 2),
          error: dispatchResult.error
        });

        if (!dispatchResult.success) {
          return {
            success: false,
            error: dispatchResult.error || 'Service execution failed',
            structuredError: dispatchResult.structuredError,
            shouldProceed: false
          };
        }

        return {
          success: true,
          output: dispatchResult.output,
          shouldProceed: true
        };
      } catch (error: any) {
        console.error(`[WorkflowExecutor] Service dispatch failed for ${serviceId}:${methodId}:`, error);
        return {
          success: false,
          error: error.message || `Internal error during ${serviceId} execution`,
          shouldProceed: false
        };
      }
    }
    // --- End of dispatcher ---

    if (!step.triggerEndpoint) {
      return {
        success: false,
        error: 'Trigger endpoint not configured for validation step',
        structuredError: {
          title: 'Configuration Error',
          message: 'Validation endpoint is missing for this step.',
          code: 'CONFIG_ERROR',
          type: 'BANNER'
        },
        shouldProceed: false
      };
    }

    const result = await this.makeAPICall(
      step.triggerEndpoint,
      step.triggerConfig,
      context,
      input,
      step.timeoutMs || 10000
    );

    if (!result.success) {
      return {
        success: false,
        error: result.error || 'Validation failed',
        shouldProceed: false
      };
    }

    return {
      success: true,
      output: result.data,
      shouldProceed: true
    };
  }

  /**
   * Handle built-in transaction processing for POST_TRANSACTION step
   */
  private async handlePostTransactionStep(
    step: WorkflowStep,
    context: ExecutionContext,
    input: any
  ): Promise<StepExecutionResponse> {
    const idempotencyKey = `workflow:idempotency:transfer:${context.executionId}:${step.id}`;
    const cachedOrLock = await this.acquireIdempotencyLock(idempotencyKey);
    if (cachedOrLock) {
      return cachedOrLock;
    }

    try {
      const result = await this.executePostTransactionCore(step, context, input);
      if (result.success) {
        await this.cacheIdempotencyResult(idempotencyKey, result);
      } else {
        // Allow retry on failure
        await this.clearIdempotencyKey(idempotencyKey);
      }
      return result;
    } catch (error) {
      await this.clearIdempotencyKey(idempotencyKey);
      throw error;
    }
  }

  private async executePostTransactionCore(
    step: WorkflowStep,
    context: ExecutionContext,
    input: any
  ): Promise<StepExecutionResponse> {
    const config = (step.config as any) || {};
    const mapping = config.parameterMapping || {};

    // Debug logging for variable resolution
    console.log(`[WorkflowExecutor] POST_TRANSACTION Debug:`);
    console.log(`  Step ID: ${step.id}`);
    console.log(`  Context variables keys:`, Object.keys(context.variables || {}));
    console.log(`  Context variables (full):`, JSON.stringify(context.variables, null, 2));
    console.log(`  Parameter mapping (raw templates):`, JSON.stringify(mapping, null, 2));
    console.log(`  Step input:`, JSON.stringify(input, null, 2));

    if (Object.keys(mapping).length === 0) {
      return {
        success: false,
        error: 'Parameter mapping missing for transaction step',
        shouldProceed: false
      };
    }

    // Resolve variables in mapping
    const resolvedParams: Record<string, any> = {};
    for (const [key, template] of Object.entries(mapping)) {
      if (typeof template === 'string') {
        const resolved = this.resolveVariables(template, context, input);
        resolvedParams[key] = resolved;
        // Log if template wasn't resolved (still contains {{ }})
        if (resolved.includes('{{') || resolved.includes('}}')) {
          console.warn(`  ⚠️ UNRESOLVED: ${key} = "${template}" → "${resolved}"`);
        } else {
          console.log(`  ✓ RESOLVED: ${key} = "${template}" → "${resolved}"`);
        }
      } else {
        resolvedParams[key] = template;
      }
    }

    console.log(`[WorkflowExecutor] Resolved params for transaction:`, JSON.stringify(resolvedParams, null, 2));

    // Determine transfer type from config or resolved params
    let transferType: TransferType = TransferType.FDH_BANK; // default
    const configTransferType = config.transferType || config.transactionType;

    if (step.type === 'FDH_WALLET' as any) {
      transferType = TransferType.FDH_WALLET;
    } else if (configTransferType === 'EXTERNAL_BANK' || resolvedParams.transferType === 'EXTERNAL_BANK') {
      transferType = TransferType.EXTERNAL_BANK;
    } else if (configTransferType === 'FDH_WALLET' || configTransferType === 'WALLET') {
      transferType = TransferType.FDH_WALLET;
    } else if (configTransferType === 'EXTERNAL_WALLET') {
      transferType = TransferType.EXTERNAL_WALLET;
    } else if (configTransferType === 'SELF') {
      transferType = TransferType.SELF;
    }

    // Map resolved params to T24TransferRequest
    const region = await ConfigurationService.getRegion();
    const regionCurrency = getRegionCurrency(region);
    const transferRequest: any = {
      fromAccount: resolvedParams.fromAccountNumber || resolvedParams.fromAccount,
      toAccount: resolvedParams.toAccountNumber || resolvedParams.toAccount,
      amount: resolvedParams.amount?.toString(),
      currency: resolvedParams.currency || regionCurrency,
      description: resolvedParams.description || step.label || 'Workflow Transaction',
      reference: resolvedParams.reference || `WF-${context.sessionId.slice(-8)}`,
      transferType
    };

    // Add external bank/wallet fields if applicable
    if (transferType === TransferType.EXTERNAL_BANK || transferType === TransferType.EXTERNAL_WALLET) {
      transferRequest.bankCode = resolvedParams.bankCode;
      // bankName will be looked up logic below
    }

    if (!transferRequest.fromAccount || !transferRequest.toAccount || !transferRequest.amount) {
      return {
        success: false,
        error: `Missing required transaction data: ${!transferRequest.fromAccount ? 'Source Account, ' : ''}${!transferRequest.toAccount ? 'Destination Account, ' : ''}${!transferRequest.amount ? 'Amount' : ''}`,
        shouldProceed: false
      };
    }

    // Validate bankCode for EXTERNAL_BANK or EXTERNAL_WALLET transfers
    if ((transferType === TransferType.EXTERNAL_BANK || transferType === TransferType.EXTERNAL_WALLET) && !transferRequest.bankCode) {
      return {
        success: false,
        error: 'Missing required field: Bank/Provider Code',
        shouldProceed: false
      };
    }

    // Verify source account ownership and status
    const ownershipError = await this.assertOwnsSourceAccount(context, transferRequest.fromAccount);
    if (ownershipError) {
      return ownershipError;
    }

    // Resolve the source account record for transaction-type limit enforcement.
    // (assertOwnsSourceAccount only validates ownership/status, it doesn't return the record.)
    const sourceAccountForLimits = await prisma.mobileUserAccount.findFirst({
      where: { accountNumber: transferRequest.fromAccount },
    });

    try {
      console.log(`[WorkflowExecutor] Executing transfer for step: ${step.id}, type: ${transferType}`);

      // Case 1: Internal Bank Transfers (FDH_BANK or SELF)
      if (transferType === TransferType.FDH_BANK || transferType === TransferType.SELF) {
        console.log(`[WorkflowExecutor] FDH-to-FDH/SELF: Direct T24 transfer`);

        if (sourceAccountForLimits) {
          const typeLimitCheck = await checkTransactionTypeLimit({
            accountNumber: transferRequest.fromAccount,
            categoryId: sourceAccountForLimits.categoryId,
            sourceAccountContext: sourceAccountForLimits.context,
            transferType,
            amount: new Prisma.Decimal(this.parseAmountString(transferRequest.amount)),
          });
          if (!typeLimitCheck.valid) {
            return {
              success: false,
              error: `${typeLimitCheck.reason}${typeLimitCheck.limit ? ` (limit: ${typeLimitCheck.limit})` : ""}`,
              shouldProceed: false,
            };
          }
        }

        const result = await (await getActiveCoreService()).transferFunds(transferRequest);

        if (!result.success) {
          const errorMessage = this.extractT24ErrorMessage(result);
          console.log('[WorkflowExecutor] T24 transaction failed:', errorMessage);

          return {
            success: false,
            error: errorMessage,
            structuredError: {
              title: 'Transaction Error',
              message: errorMessage,
              code: result.errorCode || 'T24_ERROR',
              type: 'POPUP',
              details: result.message
            },
            shouldProceed: false
          };
        }

        // Save successful transfer to FdhTransaction table
        const reference = result.coreReference || `WF-${context.sessionId.slice(-8)}`;
        const amountNum = this.parseAmountString(transferRequest.amount);
        let transaction: any = null;

        // Lookup destination account for name details
        let toAccountName = transferRequest.toAccount;
        try {
          const destAccount = await prisma.mobileUserAccount.findFirst({
            where: { accountNumber: transferRequest.toAccount },
            include: {
              mobileUser: {
                include: { profile: true }
              }
            }
          });

          if (destAccount) {
            const firstName = destAccount.mobileUser?.profile?.firstName;
            const lastName = destAccount.mobileUser?.profile?.lastName;

            if (firstName && lastName) {
              toAccountName = `${firstName} ${lastName}`;
            } else if (destAccount.holderName) {
              toAccountName = destAccount.holderName;
            }
          }
        } catch (e) {
          console.warn(`[WorkflowExecutor] Failed to lookup destination account name: ${e}`);
        }

        try {
          transaction = await prisma.fdhTransaction.create({
            data: {
              type: 'TRANSFER',
              source: (context.source || 'MOBILE_BANKING') as any,
              reference,
              status: 'COMPLETED',
              transferType: transferType,
              transferContext: (context.transferContext || 'MOBILE_BANKING') as any,
              amount: amountNum,
              currency: transferRequest.currency,
              description: transferRequest.description,
              fromAccountNumber: transferRequest.fromAccount,
              toAccountNumber: transferRequest.toAccount,
              initiatedByUserId: context.userId ? parseInt(context.userId) : null,
              workflowExecutionId: context.executionId,
              t24Reference: result.coreReference,
              t24Response: result as any,
              completedAt: new Date()
            }
          });
          console.log(`[WorkflowExecutor] FdhTransaction saved: ${transaction.id}`);
          await this.cachePopAccountMapping(reference, transferRequest.fromAccount);

          // Emit transaction completed event to trigger balance sync
          if (context.userId) {
            accountEvents.emit(AccountEvent.TRANSACTION_COMPLETED, {
              userId: parseInt(context.userId),
              transactionId: transaction.id,
              accountNumber: transferRequest.fromAccount,
              metadata: {
                amount: transferRequest.amount,
                currency: transferRequest.currency,
                type: "DEBIT",
                description: transferRequest.description,
              },
            });

            // Directly enqueue balance sync to bypass Next.js context isolation issues
            await enqueueBalanceSync(transferRequest.fromAccount, parseInt(context.userId), 'Workflow:A2A');

            // Audit log the transaction
            auditLogger.logTransaction({
              userId: parseInt(context.userId),
              transactionId: transaction.id,
              type: transferType,
              amount: this.parseAmountString(transferRequest.amount),
              currency: transferRequest.currency,
              status: AuditStatus.SUCCESS,
              fromAccount: transferRequest.fromAccount,
              toAccount: transferRequest.toAccount,
              reference: transaction.reference,
              t24Reference: result.coreReference,
            });
          }
        } catch (e) {
          console.error('[WorkflowExecutor] Failed to save FdhTransaction:', e);
          // Don't fail the workflow - transfer already succeeded
        }

        return {
          success: true,
          output: {
            t24Reference: result.coreReference,
            transactionId: transaction?.id,
            externalReference: result.externalReference,
            status: 'COMPLETED',
            message: result.message,
            recipientName: toAccountName,
            toAccountName: toAccountName, // Explicitly added for mobile
            transaction: transaction // Pass full transaction object
          },
          shouldProceed: true
        };
      }

      // Case 2: FDH Wallet Transfers
      if (transferType === TransferType.FDH_WALLET) {
        console.log(`[WorkflowExecutor] FDH Wallet Transfer requested`);

        const toAccount = transferRequest.toAccount.toString();

        // 1. Verify destination wallet account exists
        const walletAccount = await prisma.mobileUserAccount.findFirst({
          where: { accountNumber: toAccount, context: 'WALLET' },
          include: { mobileUser: { include: { profile: true } } },
        });

        if (!walletAccount) {
          console.log(`[WorkflowExecutor] FDH Wallet not found: ${toAccount}`);
          return {
            success: false,
            error: 'Destination wallet not found',
            structuredError: {
              title: 'Wallet Not Found',
              message: `The wallet account ${toAccount} does not exist. Please verify the wallet number and try again.`,
              code: 'WALLET_NOT_FOUND',
              type: 'POPUP',
            },
            shouldProceed: false,
          };
        }

        // 2. Verify source account ownership and status
        const ownershipError = await this.assertOwnsSourceAccount(context, transferRequest.fromAccount);
        if (ownershipError) {
          return ownershipError;
        }

        // 3. Lookup source account
        const fromAccount = await prisma.mobileUserAccount.findFirst({
          where: { accountNumber: transferRequest.fromAccount },
        });

        if (!fromAccount) {
          return {
            success: false,
            error: 'Source account not found',
            structuredError: {
              title: 'Account Error',
              message: 'Your source account could not be verified.',
              code: 'SOURCE_NOT_FOUND',
              type: 'POPUP',
            },
            shouldProceed: false,
          };
        }

        const userId = context.userId ? parseInt(context.userId) : fromAccount.mobileUserId;
        const toAccountName = `${walletAccount.mobileUser?.profile?.firstName || ''} ${walletAccount.mobileUser?.profile?.lastName || ''}`.trim()
          || walletAccount.holderName
          || walletAccount.accountName
          || toAccount;

        try {
          let result;

          if (fromAccount.context === 'MOBILE_BANKING' || context.source === 'MOBILE_BANKING' || context.transferContext === 'MOBILE_BANKING') {
            console.log(`[WorkflowExecutor] MOBILE_BANKING source -> Wallet: Using WalletTransactionService`);
            result = await walletTransactionService.processAccountToWalletTransfer(
              userId,
              fromAccount.id,
              transferRequest.amount,
              toAccount,
              transferRequest.currency,
              transferRequest.description || `Wallet Transfer to ${toAccountName}`
            );
          } else if (fromAccount.context === 'WALLET') {
            console.log(`[WorkflowExecutor] WALLET source -> Wallet: Using WalletTransactionService`);
            result = await walletTransactionService.processWalletToWalletTransfer(
              userId,
              fromAccount.id,
              transferRequest.amount,
              toAccount,
              transferRequest.currency,
              transferRequest.description || `Wallet Transfer to ${toAccountName}`
            );
          } else {
            throw new Error(`Unsupported source account context for wallet transfer: ${fromAccount.context}`);
          }

          if (!result.success) {
            throw new Error(result.error || "Wallet transfer failed");
          }

          return {
            success: true,
            output: {
              transactionId: result.transaction?.reference,
              status: 'COMPLETED',
              message: "Wallet transfer successful",
              recipientName: toAccountName,
              toAccountName: toAccountName,
              transaction: result.transaction,
            },
            shouldProceed: true,
          };
        } catch (err: any) {
          console.error("[WorkflowExecutor] Wallet service failed:", err);
          return {
            success: false,
            error: err.message,
            structuredError: {
              title: 'Transfer Failed',
              message: err.message || 'Wallet transfer could not be completed',
              code: 'WALLET_TRANSFER_FAILED',
              type: 'POPUP',
            },
            shouldProceed: false,
          };
        }
      }
      // Case 3: External Transfers (EXTERNAL_BANK, EXTERNAL_WALLET)
      // Note: FDH_WALLET is handled separately above and does NOT fall through here
      console.log(`[WorkflowExecutor] External transfer (${transferType}): Using appropriate flow`);
      const amount = this.parseAmountString(transferRequest.amount);
      const description = transferRequest.description;

      const sourceAccountRecord = await prisma.mobileUserAccount.findFirst({
        where: { accountNumber: transferRequest.fromAccount },
      });
      const isWalletSource = sourceAccountRecord?.context === 'WALLET';

      // Verify source account ownership and status
      const ownershipError = await this.assertOwnsSourceAccount(context, transferRequest.fromAccount);
      if (ownershipError) {
        return ownershipError;
      }

      let transaction: any;
      let holdReference = '';
      let bankName: string | null = null;

      if ((transferType === TransferType.EXTERNAL_BANK || transferType === TransferType.EXTERNAL_WALLET) && transferRequest.bankCode) {
        try {
          const externalBank = await prisma.externalBank.findUnique({
            where: { code: transferRequest.bankCode }
          });
          if (externalBank) {
            bankName = externalBank.name;
            console.log(`[WorkflowExecutor] Looked up bank: ${bankName} (${transferRequest.bankCode})`);
          } else {
            console.warn(`[WorkflowExecutor] Bank code ${transferRequest.bankCode} not found in ExternalBank table`);
          }
        } catch (e) {
          console.error(`[WorkflowExecutor] Failed to lookup external bank:`, e);
        }
      }

      try {
        if (isWalletSource) {
          console.log(`[WorkflowExecutor] Wallet source external transfer: debiting wallet and moving wallet suspense -> ${transferRequest.toAccount}`);
          const walletResult = await walletTransactionService.processWalletToAccountTransfer(
            context.userId ? parseInt(context.userId) : sourceAccountRecord!.mobileUserId,
            sourceAccountRecord!.id,
            transferRequest.amount,
            transferRequest.toAccount,
            undefined,
            transferRequest.currency,
            description,
            transferType
          );
          if (!walletResult.success) {
            return {
              success: false,
              error: walletResult.error || 'External transfer failed',
              structuredError: {
                title: 'Transfer Failed',
                message: walletResult.error || 'Could not complete external transfer',
                code: 'EXTERNAL_TRANSFER_FAILED',
                type: 'POPUP',
              },
              shouldProceed: false,
            };
          }
          transaction = walletResult.transaction;
          holdReference = transaction.reference;

          // Enrich with bank details if available
          if (bankName || transferRequest.bankCode) {
            transaction = await prisma.fdhTransaction.update({
              where: { id: transaction.id },
              data: {
                toBankCode: transferRequest.bankCode || null,
                toBankName: bankName,
              },
            });
          }
        } else {
          // Step 1: Hold funds (debit user bank account -> general suspense account)
          const generalSuspense = await ConfigurationService.getOutboundSuspenseAccount();

          if (sourceAccountRecord) {
            const typeLimitCheck = await checkTransactionTypeLimit({
              accountNumber: transferRequest.fromAccount,
              categoryId: sourceAccountRecord.categoryId,
              sourceAccountContext: sourceAccountRecord.context,
              transferType,
              amount: new Prisma.Decimal(amount),
            });
            if (!typeLimitCheck.valid) {
              return {
                success: false,
                error: `${typeLimitCheck.reason}${typeLimitCheck.limit ? ` (limit: ${typeLimitCheck.limit})` : ""}`,
                structuredError: {
                  title: 'Transfer Blocked',
                  message: typeLimitCheck.reason || 'Transaction limit exceeded',
                  code: 'TRANSACTION_TYPE_LIMIT_EXCEEDED',
                  type: 'POPUP',
                },
                shouldProceed: false,
              };
            }
          }

          console.log(`[WorkflowExecutor] Holding funds: ${amount} from ${transferRequest.fromAccount}`);
          const holdResult = await FundReservationService.holdFunds(
            amount,
            transferRequest.fromAccount,
            transferRequest.reference,
            description,
            generalSuspense
          );

          if (!holdResult.success) {
            return {
              success: false,
              error: `Failed to debit account: ${holdResult.error}`,
              structuredError: {
                title: 'Debit Failed',
                message: holdResult.error || 'Could not debit your account',
                code: 'HOLD_FAILED',
                type: 'POPUP'
              },
              shouldProceed: false
            };
          }

          holdReference = holdResult.transactionReference || '';

          // Step 2: Record transaction as COMPLETED after successful hold
          console.log(`[WorkflowExecutor] Recording transaction for ${transferType}`);
          transaction = await prisma.fdhTransaction.create({
            data: {
              type: 'TRANSFER',
              source: (context.source || 'MOBILE_BANKING') as any,
              reference: holdReference,
              status: 'COMPLETED',
              transferType: transferType,
              transferContext: (context.transferContext || 'MOBILE_BANKING') as any,
              amount: amount,
              currency: transferRequest.currency,
              description: description,
              fromAccountNumber: transferRequest.fromAccount,
              toAccountNumber: transferRequest.toAccount,
              toBankCode: transferRequest.bankCode || null,
              toBankName: bankName,
              initiatedByUserId: context.userId ? parseInt(context.userId) : null,
              workflowExecutionId: context.executionId,
              t24Reference: holdReference,
              t24Response: holdResult as any,
              completedAt: new Date()
            }
          });
          console.log(`[WorkflowExecutor] FdhTransaction saved: ${transaction.id}`);
          await this.cachePopAccountMapping(holdReference, transferRequest.fromAccount);

          // Emit transaction completed event to trigger balance sync
          if (context.userId) {
            accountEvents.emit(AccountEvent.TRANSACTION_COMPLETED, {
              userId: parseInt(context.userId),
              transactionId: transaction.id,
              accountNumber: transferRequest.fromAccount,
              metadata: {
                amount: transferRequest.amount,
                currency: transferRequest.currency,
                type: "DEBIT",
                description: transferRequest.description,
              },
            });

            await enqueueBalanceSync(transferRequest.fromAccount, parseInt(context.userId), 'Workflow:External');
          }
        }

        return {
          success: true,
          output: {
            t24Reference: holdReference,
            transactionId: transaction.id,
            status: 'COMPLETED',
            message: 'Transfer completed successfully',
            transaction: transaction
          },
          shouldProceed: true
        };
      } catch (e) {
        console.error('[WorkflowExecutor] Failed external transfer:', e);
        // For wallet source, processWalletToAccountTransfer already re-credits the wallet on T24 failure.
        // For mobile banking source, release funds from general suspense if we managed to hold them.
        if (!isWalletSource && holdReference) {
          const generalSuspense = await ConfigurationService.getOutboundSuspenseAccount();
          await FundReservationService.releaseFunds(
            amount,
            transferRequest.fromAccount,
            holdReference,
            `Reversal: DB Failure - ${description}`,
            generalSuspense
          );
        }
        return {
          success: false,
          error: 'System error: Could not record transaction',
          structuredError: {
            title: 'System Error',
            message: 'Could not record transaction. Funds have been returned.',
            code: 'DB_ERROR',
            type: 'POPUP'
          },
          shouldProceed: false
        };
      }
    } catch (error: any) {
      console.error('Transfer execution failed:', error);
      return {
        success: false,
        error: error.message || 'Transfer failed',
        shouldProceed: false
      };
    }
  }

  /**
   * Handle BILL_TRANSACTION step with atomic idempotency.
   */
  private async handleBillTransactionStep(
    step: WorkflowStep,
    context: ExecutionContext,
    input: any
  ): Promise<StepExecutionResponse> {
    const idempotencyKey = `workflow:idempotency:bill:${context.executionId}:${step.id}`;
    const cachedOrLock = await this.acquireIdempotencyLock(idempotencyKey);
    if (cachedOrLock) {
      return cachedOrLock;
    }

    try {
      const result = await this.executeBillTransactionCore(step, context, input);
      if (result.success) {
        await this.cacheIdempotencyResult(idempotencyKey, result);
      } else {
        await this.clearIdempotencyKey(idempotencyKey);
      }
      return result;
    } catch (error) {
      await this.clearIdempotencyKey(idempotencyKey);
      throw error;
    }
  }

  private async executeBillTransactionCore(
    step: WorkflowStep,
    context: ExecutionContext,
    input: any
  ): Promise<StepExecutionResponse> {
    console.log(`[WorkflowExecutor] handleBillTransactionStep input:`, JSON.stringify(input, null, 2));
    const config = (step.config as any) || {};
    const mapping = config.parameterMapping || {};
    const billerType = config.billerType;

    if (!billerType) {
      return {
        success: false,
        error: 'Biller type not configured',
        shouldProceed: false
      };
    }

    if (Object.keys(mapping).length === 0) {
      return {
        success: false,
        error: 'Parameter mapping missing for bill transaction',
        shouldProceed: false
      };
    }

    // Resolve variables in mapping
    const resolvedParams: Record<string, any> = {};
    for (const [key, template] of Object.entries(mapping)) {
      if (typeof template === 'string') {
        resolvedParams[key] = this.resolveVariables(template, context, input);
      } else {
        resolvedParams[key] = template;
      }
    }

    // Check if source account is owned and active
    const debitAccountNumber = resolvedParams.debitAccount;
    if (debitAccountNumber) {
      const ownershipError = await this.assertOwnsSourceAccount(context, debitAccountNumber);
      if (ownershipError) {
        return ownershipError;
      }
    }

    console.log(`[WorkflowExecutor] Executing bill payment for ${billerType}`);

    // Hybrid Flow Logic:
    // 1. Airtime: Transactional Flow (Debit User -> Audit/Suspense -> Topup API -> [Fail? Reverse])
    //    Reason: Topup API is Agent-based and doesn't accept debitAccount override.
    //    Detect airtime by looking for an active Provider in the current region linked
    //    to the selected biller with hasAirtimeApi=true.
    // 2. Others (Water, Govt): Direct Flow (Debit User via API)
    //    Reason: API accepts debitAccount override.

    const region = await ConfigurationService.getRegion();
    const selectedBiller = billerType
      ? await BillerCacheService.getBySlug(billerType)
      : null;
    const airtimeProvider = selectedBiller
      ? await prisma.provider.findFirst({
          where: {
            billerId: selectedBiller.id,
            region,
            isActive: true,
            hasAirtimeApi: true,
          },
          include: { prefixes: true },
        })
      : null;

    if (airtimeProvider) {
      const msisdn = resolvedParams.phoneNumber || resolvedParams.accountNumber;
      const { validatePhoneAgainstPrefixes } = await import("@/lib/services/isp/provider-prefix-validation");
      const prefixValidation = validatePhoneAgainstPrefixes(msisdn, airtimeProvider.prefixes);
      if (!prefixValidation.valid) {
        return {
          success: false,
          error: prefixValidation.error,
          shouldProceed: false,
        };
      }
    }

    let result: StepExecutionResponse;
    if (airtimeProvider) {
      result = await this.handleAirtimeTransaction(
        airtimeProvider.id,
        billerType,
        airtimeProvider.postEndpointId || config.endpointId,
        resolvedParams,
        context
      );
    } else {
      result = await this.handleDirectBillerTransaction(billerType, resolvedParams, context, config.endpointId);
    }

    return result;
  }

  /**
  /**
   * Handle Airtime Transaction (Hold -> Topup -> [Reverse])
   */
  public async handleAirtimeTransaction(
    providerId: string,
    billerType: string,
    postEndpointId: string,
    params: any,
    context: ExecutionContext
  ): Promise<StepExecutionResponse> {
    const amount = this.parseAmountString(params.amount);
    const sourceAccountNumber = params.debitAccount;
    const msisdn = params.phoneNumber || params.accountNumber;

    if (!sourceAccountNumber) {
      return { success: false, error: "Debit account required for Airtime", shouldProceed: false };
    }

    if (!postEndpointId) {
      return { success: false, error: "No payment endpoint configured for provider", shouldProceed: false };
    }

    let transaction: any; // FDH Transaction (Financial)
    let billerTransaction: any; // Biller Audit Transaction
    let reference = '';
    let description = '';
    let walletAccount: any = null;
    let isWalletSource = false;
    let sourceAccountRecord: any = null;
    let holdResult: any;

    const region = await ConfigurationService.getRegion();
    const regionCurrency = getRegionCurrency(region);

    // Load biller name from DB for description (slug = billerType)
    const airtimeBillerConfig = await BillerCacheService.getBySlug(billerType);
    const billerTypeName = airtimeBillerConfig?.name ||
      billerType.split('_').map((word: string) =>
        word.charAt(0) + word.slice(1).toLowerCase()
      ).join(' ');
    description = `${billerTypeName} - ${regionCurrency} ${amount.toLocaleString()} to ${msisdn} from ${sourceAccountNumber}`;

    const airtimeSuspense = (airtimeBillerConfig?.suspenseAccount?.trim() || await ConfigurationService.getOutboundSuspenseAccount());

    // Verify source account ownership and status
    const ownershipError = await this.assertOwnsSourceAccount(context, sourceAccountNumber);
    if (ownershipError) {
      return ownershipError;
    }

    // 1. Reserve funds
    console.log(`[WorkflowExecutor] Reserving funds for airtime: ${amount} from ${sourceAccountNumber}`);
    const reserveResult = await reserveBillerFunds({
      sourceAccountNumber,
      amount,
      currency: regionCurrency,
      description,
      suspenseAccount: airtimeSuspense,
    });

    if (!reserveResult.success) {
      return {
        success: false,
        error: `Failed to debit account: ${reserveResult.error}`,
        shouldProceed: false
      };
    }

    reference = reserveResult.reference || '';
    isWalletSource = reserveResult.isWalletSource;
    sourceAccountRecord = reserveResult.sourceAccountRecord;
    holdResult = { success: true, transactionReference: reference };

    // Create transaction records
    try {
      billerTransaction = await billerTransactionService.createTransaction({
        billerType,
        billerName: billerTypeName,
        accountNumber: msisdn,
        amount: amount,
        currency: regionCurrency,
        transactionType: 'AIRTIME',
        debitAccount: sourceAccountNumber,
        debitAccountType: params.debitAccountType,
        initiatedBy: context.userId,
        ourTransactionId: reference,
        workflowExecutionId: context.executionId,
        metadata: {
          context: 'WORKFLOW_AIRTIME',
          t24HoldReference: reference
        }
      });

      if (isWalletSource) {
        transaction = await prisma.fdhTransaction.findUnique({
          where: { reference }
        });
        if (!transaction) {
          throw new Error(`Reserved transaction record not found for reference ${reference}`);
        }
      } else {
        transaction = await prisma.fdhTransaction.create({
          data: {
            type: 'BILL_PAYMENT',
            source: (context.source || 'MOBILE_BANKING') as any,
            reference,
            status: AuditStatus.PENDING,
            transferContext: (context.transferContext || 'MOBILE_BANKING') as any,
            amount: amount,
            currency: regionCurrency,
            description,
            fromAccountNumber: sourceAccountNumber,
            toAccountNumber: msisdn,
            initiatedByUserId: context.userId ? parseInt(context.userId) : null,
            workflowExecutionId: context.executionId,
            t24Reference: reference
          }
        });
        await this.cachePopAccountMapping(reference, sourceAccountNumber);
      }
    } catch (e: any) {
      console.error("Failed to create transaction record after fund hold:", e);
      await releaseBillerFunds({
        sourceAccountNumber,
        amount,
        reference,
        currency: regionCurrency,
        description: isWalletSource ? `DB Failure - ${description}` : `Reversal: DB Failure - ${description}`,
        suspenseAccount: airtimeSuspense,
        isWalletSource,
        sourceAccountRecord
      });
      return { success: false, error: "System error: Could not record transaction", shouldProceed: false };
    }

    // 2. Execute Topup using the provider's configured payment endpoint
    console.log(`[WorkflowExecutor] Executing Airtime Topup for ${msisdn} via ${billerType}`);
    const airtimeParams = {
      msisdn,
      amount,
      externalTxnId: reference,
      // TNM's SOAP bodyTemplate has {senderMsisdn}/{senderUserId} placeholders with
      // no caller-supplied source today (matches the old tnmRecharge() defaults
      // exactly). Harmless no-op for Airtel's template, which doesn't reference
      // these keys.
      senderMsisdn: "265888800900",
      senderUserId: "5761974728",
    };
    let topupResult: any = { ok: false, error: "Unsupported biller type" };
    try {
      topupResult = await billerService.executeById(postEndpointId, airtimeParams);

      console.log(`[WorkflowExecutor] Topup result for ${billerType}:`, {
        ok: topupResult.ok,
        reference,
        response: JSON.stringify(topupResult, null, 2)
      });
    } catch (e: any) {
      topupResult = { ok: false, error: e.message };
    }

    // 3. Handle Result
    if (topupResult.ok) {
      console.log(`[WorkflowExecutor] Airtime Topup Successful: ${holdResult.transactionReference}`);

      const updatePromises: Promise<any>[] = [
        prisma.fdhTransaction.update({
          where: { id: transaction.id },
          data: {
            status: 'COMPLETED',
            t24Reference: holdResult.transactionReference,
            t24Response: topupResult.data,
            completedAt: new Date()
          }
        })
      ];

      if (billerTransaction) {
        updatePromises.push(
          billerTransactionService.completeTransaction(
            billerTransaction.id,
            topupResult.data,
            airtimeParams.externalTxnId
          )
        );
      }

      const [updatedTransaction] = await Promise.all(updatePromises);
      transaction = updatedTransaction;

      if (context.userId) {
        accountEvents.emit(AccountEvent.TRANSACTION_COMPLETED, {
          userId: parseInt(context.userId),
          transactionId: transaction.id,
          accountNumber: sourceAccountNumber,
          metadata: {
            amount: transaction.amount?.toString(),
            currency: transaction.currency,
            type: "DEBIT",
            description: transaction.description,
          },
        });

        if (!isWalletSource) {
          await enqueueBalanceSync(sourceAccountNumber, parseInt(context.userId), 'Workflow:Airtime');
        }
      }

      return {
        success: true,
        output: {
          transactionId: holdResult.transactionReference,
          message: "Airtime purchase successful",
          ...topupResult.data,
          transaction: transaction,
          billerTransaction: billerTransaction,
        },
        shouldProceed: true
      };
    } else {
      console.error(`[WorkflowExecutor] Airtime Topup Failed. Reversing funds for ${sourceAccountNumber}`);
      const errorMsg = topupResult.error || topupResult.statusText || 'Unknown error';
      const failurePromises: Promise<any>[] = [];

      if (billerTransaction) {
        failurePromises.push(
          billerTransactionService.failTransaction(billerTransaction.id, errorMsg || "Topup Exception", String(topupResult.status || 'UNKNOWN'))
            .catch(e => console.error("Failed to update biller transaction status:", e))
        );
      }

      let refundRes: any;
      refundRes = await releaseBillerFunds({
        sourceAccountNumber,
        amount,
        reference,
        currency: regionCurrency,
        description: `Refund for failed Airtime: ${msisdn}`,
        suspenseAccount: airtimeSuspense,
        isWalletSource,
        sourceAccountRecord
      });

      const errorMessage = `Airtime failed: ${errorMsg}. Refund status: ${refundRes.success ? 'Success' : 'Failed'}`;

      const finalFdhTx = await prisma.fdhTransaction.update({
        where: { id: transaction.id },
        data: {
          status: 'FAILED',
          errorMessage: errorMessage,
          errorCode: topupResult.code || 'PROVIDER_ERROR'
        }
      });

      return {
        success: false,
        error: errorMessage,
        output: {
          transactionId: reference,
          transaction: finalFdhTx,
          billerTransaction: billerTransaction
        },
        shouldProceed: false
      };
    }
  }

  /**
   * Handle Direct Biller Transaction (Water, Govt, etc.) with Conditional Hold-Execute-Release Pattern
   */
  private async handleDirectBillerTransaction(
    billerType: string,
    resolvedParams: any,
    context: ExecutionContext,
    endpointId?: string
  ): Promise<StepExecutionResponse> {
    const amount = this.parseAmountString(resolvedParams.amount);
    const sourceAccountNumber = resolvedParams.debitAccount;
    const billerAccountNumber = String(resolvedParams.accountNumber || resolvedParams.account || resolvedParams.invoiceNumber || resolvedParams.meterNumber || resolvedParams.customerId || "N/A");
    const region = await ConfigurationService.getRegion();
    const regionCurrency = getRegionCurrency(region);

    if (!sourceAccountNumber) {
      return { success: false, error: "Debit account required for bill payment", shouldProceed: false };
    }

    const [billerConfig, endpoint, sourceAccountRecord] = await Promise.all([
      BillerCacheService.getBySlug(billerType),
      endpointId ? prisma.billerEndpoint.findUnique({ where: { id: endpointId } }) : Promise.resolve(null),
      prisma.mobileUserAccount.findFirst({ where: { accountNumber: sourceAccountNumber } }),
    ]);

    let isWalletSource = sourceAccountRecord?.context === 'WALLET';

    // Verify source account ownership and status
    const ownershipError = await this.assertOwnsSourceAccount(context, sourceAccountNumber);
    if (ownershipError) {
      return ownershipError;
    }
    let shouldReserve = endpoint ? endpoint.reserveAmount : true;
    if (isWalletSource) {
      // Wallet-funded bill payments must reserve funds via suspense accounts
      shouldReserve = true;
    }

    let billerTransaction: any;
    let fdhTransaction: any;
    let reference = '';
    let description = '';

    const billerTypeName = billerConfig?.name ||
      billerType.split('_').map((word: string) =>
        word.charAt(0) + word.slice(1).toLowerCase()
      ).join(' ');
    description = `${billerTypeName} - ${billerAccountNumber}`;

    const billerSuspense = await resolveBillerSuspenseAccount(billerConfig?.id);

    const t24ReserveCfg = billerConfig?.reserveTransactionType
      ? {
          transactionType: billerConfig.reserveTransactionType,
          commissionType: billerConfig.reserveCommissionType || undefined,
          commissionCode: billerConfig.reserveCommissionCode || undefined,
        }
      : undefined;

    let reservation: { success: boolean; reference?: string; error?: string; isWalletSource: boolean; sourceAccountRecord?: any } = { success: true, isWalletSource };
    if (shouldReserve) {
      console.log(`[WorkflowExecutor] Reserving funds for bill payment: ${amount} from ${sourceAccountNumber}`);
      reservation = await reserveBillerFunds({
        sourceAccountNumber,
        amount,
        currency: resolvedParams.currency || regionCurrency,
        description,
        suspenseAccount: billerSuspense,
        ...t24ReserveCfg,
      });

      if (!reservation.success) {
        return { success: false, error: reservation.error || "Failed to reserve funds", shouldProceed: false };
      }

      reference = reservation.reference || '';
      isWalletSource = reservation.isWalletSource;
      console.log(`[WorkflowExecutor] Funds reserved with reference: ${reference}`);
    } else {
      const { generateTransactionReference } = await import("@/lib/utils/reference-generator");
      reference = generateTransactionReference();
      console.log(`[WorkflowExecutor] Skipping hold (Direct Execution). Reference: ${reference}`);
    }

    const apiDebitAccount = shouldReserve ? billerSuspense : sourceAccountNumber;
    const apiDebitAccountType = shouldReserve ? 'SUSPENSE' : resolvedParams.debitAccountType || 'SAVINGS';

    console.log(`[WorkflowExecutor] Execution Mode: ${shouldReserve ? 'HOLD-EXECUTE' : 'DIRECT'}`);
    console.log(`[WorkflowExecutor] Using debit account: ${apiDebitAccount} (${apiDebitAccountType})`);

    // Create transaction records
    try {
      billerTransaction = await billerTransactionService.createTransaction({
        billerType,
        billerName: billerTypeName,
        accountNumber: billerAccountNumber,
        amount: amount,
        currency: resolvedParams.currency || regionCurrency,
        transactionType: 'POST_TRANSACTION',
        debitAccount: sourceAccountNumber,
        debitAccountType: resolvedParams.debitAccountType,
        initiatedBy: context.userId,
        ourTransactionId: reference,
        invoiceNumber: resolvedParams.invoiceNumber,
        meterNumber: resolvedParams.meterNumber,
        bundleId: resolvedParams.bundleId,
        workflowExecutionId: context.executionId,
        metadata: {
          context: 'WORKFLOW_BILL_PAYMENT',
          reserved: shouldReserve,
          t24HoldReference: shouldReserve ? reference : undefined
        },
        status: AuditStatus.PENDING
      });

      if (isWalletSource) {
        // reserveBillerFunds already created the FdhTransaction (via
        // prepareWalletToBillerTransfer) with reference = t24Reference; look
        // it up instead of creating a second one, matching handleAirtimeTransaction.
        fdhTransaction = await prisma.fdhTransaction.findUnique({
          where: { reference }
        });
        if (!fdhTransaction) {
          throw new Error(`Reserved transaction record not found for reference ${reference}`);
        }
      } else {
        fdhTransaction = await prisma.fdhTransaction.create({
          data: {
            type: 'BILL_PAYMENT',
            source: (context.source || 'MOBILE_BANKING') as any,
            reference,
            status: AuditStatus.PENDING,
            transferContext: (context.transferContext || 'MOBILE_BANKING') as any,
            amount: amount,
            currency: resolvedParams.currency || regionCurrency,
            description,
            fromAccountNumber: sourceAccountNumber,
            toAccountNumber: billerAccountNumber,
            initiatedByUserId: context.userId ? parseInt(context.userId) : null,
            workflowExecutionId: context.executionId,
            t24Reference: shouldReserve ? reference : undefined
          }
        });
        await this.cachePopAccountMapping(reference, sourceAccountNumber);
      }
    } catch (e: any) {
      console.error("Failed to create transaction record:", e);
      if (shouldReserve && reference) {
        await releaseBillerFunds({
          sourceAccountNumber,
          amount,
          reference,
          currency: resolvedParams.currency || regionCurrency,
          description: reservation.isWalletSource ? `DB Failure - ${description}` : `Reversal: DB Failure - ${description}`,
          suspenseAccount: billerSuspense,
          isWalletSource: reservation.isWalletSource,
          sourceAccountRecord: reservation.sourceAccountRecord,
        });
      }
      return { success: false, error: "System error: Could not record transaction", shouldProceed: false };
    }

    // Call biller API
    console.log(`[WorkflowExecutor] Executing Bill Payment for ${billerAccountNumber} via ${billerType}`);
    const paymentParams: any = {
      accountNumber: resolvedParams.accountNumber || resolvedParams.meterNumber || resolvedParams.invoiceNumber,
      amount: amount,
      phoneNumber: resolvedParams.phoneNumber,
      invoiceNumber: resolvedParams.invoiceNumber,
      bundleId: resolvedParams.bundleId,
      currency: resolvedParams.currency || regionCurrency,
      customerNumber: resolvedParams.customerNumber,
      debitAccount: apiDebitAccount,
      debitAccountType: apiDebitAccountType,
      externalTxnId: reference,
      customerAccountNumber: resolvedParams.customerAccountNumber || sourceAccountNumber,
      customerAccountName: resolvedParams.customerAccountName,
      creditAccount: resolvedParams.creditAccount || billerAccountNumber,
      creditAccountType: resolvedParams.creditAccountType || 'account'
    };

    let billerResult: any = { ok: false, error: "Unknown error" };
    try {
      if (endpointId) {
        billerResult = await billerService.executeById(endpointId, paymentParams);
      } else {
        billerResult = await billerService.processPayment(billerType, paymentParams);
      }
    } catch (e: any) {
      billerResult = { ok: false, error: e.message };
    }

    console.log(`[WorkflowExecutor] Biller payment result for ${billerType}:`, {
      ok: billerResult.ok,
      reference,
      response: JSON.stringify(billerResult, null, 2)
    });

    // Handle Result
    if (billerResult.ok) {
      console.log(`[WorkflowExecutor] Bill Payment Successful: ${reference}`);

      // Funds remain in the biller suspense account as settlement. Do NOT release
      // them here; releasing on success would refund the customer after the biller
      // has already accepted the payment.

      const updatePromises: Promise<any>[] = [
        prisma.fdhTransaction.update({
          where: { id: fdhTransaction.id },
          data: {
            status: 'COMPLETED',
            t24Response: billerResult.data,
            completedAt: new Date()
          }
        })
      ];

      if (billerTransaction) {
        updatePromises.push(
          billerTransactionService.completeTransaction(
            billerTransaction.id,
            billerResult.data,
            billerResult.data?.externalReference || billerResult.data?.id
          )
        );
      }

      const [updatedTransaction] = await Promise.all(updatePromises);
      fdhTransaction = updatedTransaction;

      if (context.userId) {
        accountEvents.emit(AccountEvent.TRANSACTION_COMPLETED, {
          userId: parseInt(context.userId),
          transactionId: fdhTransaction.id,
          accountNumber: sourceAccountNumber,
          metadata: {
            amount: fdhTransaction.amount?.toString(),
            currency: fdhTransaction.currency,
            type: "DEBIT",
            description: fdhTransaction.description,
          },
        });
        if (!isWalletSource) {
          await enqueueBalanceSync(sourceAccountNumber, parseInt(context.userId), 'Workflow:BillPayment');
        }
      }

      return {
        success: true,
        output: {
          transactionId: reference,
          message: billerResult.data?.message || 'Payment successful',
          ...billerResult.data,
          transaction: fdhTransaction,
          billerTransaction: billerTransaction,
        },
        shouldProceed: true
      };
    } else {
      console.error(`[WorkflowExecutor] Bill Payment Failed. ${shouldReserve ? 'Reversing funds' : 'Direct failure'}`);
      const errorMsg = billerResult.error || billerResult.statusText || 'Unknown error';

      const failurePromises: Promise<any>[] = [];

      if (billerTransaction) {
        failurePromises.push(
          billerTransactionService.failTransaction(billerTransaction.id, errorMsg || "Bill payment exception", String(billerResult.status || 'UNKNOWN'))
            .catch(e => console.error("Failed to update biller transaction status:", e))
        );
      }

      if (shouldReserve) {
        const refundRes = await releaseBillerFunds({
          sourceAccountNumber,
          amount,
          reference,
          currency: resolvedParams.currency || regionCurrency,
          description: `Refund for failed bill payment: ${billerAccountNumber}`,
          suspenseAccount: billerSuspense,
          isWalletSource: reservation.isWalletSource,
          sourceAccountRecord: reservation.sourceAccountRecord,
        });

        const errorMessage = `Bill payment failed: ${errorMsg}. Refund status: ${refundRes.success ? 'Success' : 'Failed'}`;
        const finalFdhTx = await prisma.fdhTransaction.update({
          where: { id: fdhTransaction.id },
          data: {
            status: 'FAILED',
            errorMessage: errorMessage,
            errorCode: billerResult.status?.toString() || 'BILLER_ERROR'
          }
        });

        if (context.userId) {
          accountEvents.emit(AccountEvent.TRANSACTION_FAILED, {
            userId: parseInt(context.userId),
            transactionId: fdhTransaction.id,
            accountNumber: sourceAccountNumber,
            metadata: {
              amount: fdhTransaction.amount?.toString(),
              currency: fdhTransaction.currency,
              errorCode: billerResult.status?.toString() || 'BILLER_ERROR',
              failureReason: errorMessage,
            },
          });
        }

        return {
          success: false,
          error: errorMessage,
          output: { transactionId: reference, transaction: finalFdhTx, billerTransaction },
          shouldProceed: false
        };
      } else {
        await Promise.all(failurePromises);
        const finalFdhTx = await prisma.fdhTransaction.update({
          where: { id: fdhTransaction.id },
          data: {
            status: 'FAILED',
            errorMessage: errorMsg,
            errorCode: billerResult.status?.toString() || 'BILLER_ERROR'
          }
        });

        if (context.userId) {
          accountEvents.emit(AccountEvent.TRANSACTION_FAILED, {
            userId: parseInt(context.userId),
            transactionId: fdhTransaction.id,
            accountNumber: sourceAccountNumber,
            metadata: {
              amount: fdhTransaction.amount?.toString(),
              currency: fdhTransaction.currency,
              errorCode: billerResult.status?.toString() || 'BILLER_ERROR',
              failureReason: errorMsg,
            },
          });
        }

        return {
          success: false,
          error: errorMsg,
          output: { transactionId: reference, transaction: finalFdhTx, billerTransaction },
          shouldProceed: false
        };
      }
    }
  }
  /**
   * Make API call to trigger endpoint
   */
  private async makeAPICall(
    endpoint: string,
    config: any,
    context: ExecutionContext,
    input: any,
    timeoutMs: number
  ): Promise<{ success: boolean; data?: any; error?: string }> {
    try {
      // Resolve variables in endpoint
      const resolvedEndpoint = this.resolveVariables(endpoint, context, input);

      // Parse config
      const triggerConfig = config || {};

      // Build request body from parameter mapping if configured
      let requestBody = input;
      if (triggerConfig.parameterMapping && Object.keys(triggerConfig.parameterMapping).length > 0) {
        requestBody = this.buildRequestFromMapping(
          triggerConfig.parameterMapping,
          context.variables
        );
      }

      // Make request
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const response = await fetch(resolvedEndpoint, {
          method: triggerConfig.method || 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-User-Id': context.userId,
            'X-Session-Id': context.sessionId,
            ...triggerConfig.headers
          },
          body: requestBody ? JSON.stringify(requestBody) : undefined,
          signal: controller.signal
        });

        clearTimeout(timeout);

        const responseData = await response.json();

        if (!response.ok) {
          return {
            success: false,
            error: responseData.error || responseData.message || `HTTP ${response.status}`
          };
        }

        return {
          success: true,
          data: responseData
        };

      } catch (fetchError: any) {
        clearTimeout(timeout);
        throw fetchError;
      }

    } catch (error: any) {
      return {
        success: false,
        error: error.name === 'AbortError' ? 'Request timeout' : error.message
      };
    }
  }

  /**
   * Build request body from parameter mapping
   */
  private buildRequestFromMapping(
    mapping: Record<string, string>,
    contextData: any
  ): any {
    const result: any = {};

    for (const [paramPath, dataPath] of Object.entries(mapping)) {
      if (!dataPath) continue; // Skip empty mappings

      const value = getNestedValue(contextData, dataPath);
      if (value !== undefined) {
        this.setNestedValue(result, paramPath, value);
      }
    }

    return result;
  }

  /**
   * Set nested value in object using dot notation
   */
  private setNestedValue(obj: any, path: string, value: any): void {
    const keys = path.split('.');
    let current = obj;

    for (let i = 0; i < keys.length - 1; i++) {
      if (!current[keys[i]]) {
        current[keys[i]] = {};
      }
      current = current[keys[i]];
    }

    current[keys[keys.length - 1]] = value;
  }

  /**
   * Submit final data to API
   */
  private async submitToAPI(step: WorkflowStep, data: any): Promise<any> {
    if (!step.triggerEndpoint) {
      throw new Error('API endpoint not configured');
    }

    const config = step.triggerConfig as any || {};

    const response = await fetch(step.triggerEndpoint, {
      method: config.method || 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...config.headers
      },
      body: JSON.stringify(data),
      signal: AbortSignal.timeout(step.timeoutMs || 30000)
    });

    const responseData = await response.json();

    if (!response.ok) {
      throw new Error(responseData.error || responseData.message || 'API submission failed');
    }

    return responseData;
  }

  /**
   * Map context data to API format
   */
  private mapContextToAPI(workflow: any, context: any): any {
    const mapping = workflow.config?.apiMapping || {};

    if (Object.keys(mapping).length === 0) {
      // No mapping configured, return context as-is
      return context;
    }

    const mapped: any = {};

    for (const [targetField, sourcePath] of Object.entries(mapping)) {
      const value = getNestedValue(context, sourcePath as string);
      if (value !== undefined) {
        mapped[targetField] = value;
      }
    }

    return mapped;
  }

  /**
   * Get step key for storing data in context
   */
  private getStepKey(step: WorkflowStep): string {
    const config = step.config as any;
    return config?.dataKey || `step_${step.order}`;
  }

  /**
   * Extract human-readable error message from T24 response
   */
  private extractT24ErrorMessage(result: { message?: any; error?: string }): string {
    let errorMessage = 'Transaction failed';

    if (typeof result.message === 'string') {
      errorMessage = result.message;
    } else if (result.message && typeof result.message === 'object') {
      // Handle T24 business error format: { type: 'BUSINESS', errorDetails: [...] }
      const errorDetails = (result.message as any).errorDetails;
      if (Array.isArray(errorDetails) && errorDetails.length > 0) {
        errorMessage = errorDetails[0].message || errorDetails[0].errorMessage || errorMessage;
      } else if ((result.message as any).message) {
        errorMessage = (result.message as any).message;
      }
    } else if (result.error) {
      errorMessage = result.error;
    }

    return errorMessage;
  }

  /**
   * Resolve variables in template string.
   * Delegates to the shared workflow variable resolver (utils/variable-resolver.ts)
   * so this stays consistent with every other workflow-variable consumer
   * instead of keeping its own copy of the same resolution chain.
   */
  public resolveVariables(
    template: string,
    context: ExecutionContext,
    input: any
  ): string {
    if (!template) return template;
    return resolveTemplateVariables(template, context, input);
  }
}

export const workflowExecutor = new WorkflowExecutor();

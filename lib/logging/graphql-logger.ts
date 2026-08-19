import type { Plugin } from 'graphql-yoga';
import { logger } from './logger';
import type { GraphQLContext } from '@/lib/graphql/context';

export const graphqlLoggerPlugin: Plugin<GraphQLContext> = {
  onExecute({ args }) {
    const start = Date.now();
    const ctx = args.contextValue as GraphQLContext | undefined;
    const requestId = ctx?.requestId;

    const childLogger = logger.child({
      service: 'graphql',
      requestId,
      adminId: ctx?.adminId,
      userId: ctx?.userId,
      ipAddress: ctx?.clientIp,
      path: args.operationName || 'anonymous',
      method: 'graphql',
    });

    return {
      onExecuteDone({ result }) {
        const duration = Date.now() - start;

        // Subscriptions return an async iterable; we only log initial setup.
        if (result && typeof (result as AsyncIterable<unknown>)[Symbol.asyncIterator] === 'function') {
          childLogger.info(`GraphQL subscription started`, { durationMs: duration });
          return;
        }

        const executionResult = result as { errors?: Array<{ message: string }> } | undefined;
        const errorCount = executionResult?.errors?.length ?? 0;
        const errorMessages =
          errorCount > 0
            ? executionResult!.errors!.map(e => e.message).join('; ')
            : undefined;

        const meta: Record<string, unknown> = {
          durationMs: duration,
          errorCount,
        };
        if (errorMessages) {
          meta.errors = errorMessages;
        }

        if (errorCount > 0) {
          childLogger.warn(`GraphQL operation completed with errors`, meta);
        } else {
          childLogger.info(`GraphQL operation completed`, meta);
        }
      },
    };
  },
};

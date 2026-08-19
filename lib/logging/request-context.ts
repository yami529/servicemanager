import { AsyncLocalStorage } from 'async_hooks';
import type { LogContext } from './types';

const logContextStore = new AsyncLocalStorage<LogContext>();

export function getLogContext(): LogContext {
  return logContextStore.getStore() ?? {};
}

export function withLogContext<T>(context: LogContext, fn: () => T): T {
  return logContextStore.run(context, fn);
}

export function runWithLogContext<T>(context: LogContext, fn: () => Promise<T>): Promise<T> {
  return logContextStore.run(context, fn);
}

import { logger } from './logger';
import { logQueue } from './log-queue';
import type { AppLogLevel } from './types';

let isPatched = false;
let patchDepth = 0;

const originalConsole = {
  log: console.log,
  info: console.info,
  warn: console.warn,
  error: console.error,
  debug: console.debug,
};

function safeStringify(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value instanceof Error) return value.stack || value.message;
  try {
    return JSON.stringify(value, getCircularReplacer());
  } catch {
    return String(value);
  }
}

function getCircularReplacer(): (key: string, value: unknown) => unknown {
  const seen = new WeakSet();
  return (_key: string, value: unknown) => {
    if (typeof value === 'object' && value !== null) {
      if (seen.has(value)) {
        return '[Circular]';
      }
      seen.add(value);
    }
    return value;
  };
}

function extractError(args: unknown[]): Error | undefined {
  if (args.length > 0 && args[0] instanceof Error) return args[0];
  for (const arg of args) {
    if (arg instanceof Error) return arg;
  }
  return undefined;
}

function buildMessage(args: unknown[]): string {
  if (args.length === 0) return '';
  // If the first arg is a string with format placeholders, keep it as-is and let the
  // original console handle formatting. For the structured log message we concatenate.
  return args.map(safeStringify).join(' ');
}

function makePatch(method: keyof typeof originalConsole, level: AppLogLevel) {
  return function (...args: unknown[]) {
    // Always preserve native console behavior.
    originalConsole[method].apply(console, args as any);

    // Avoid recursion when the logger/queue itself logs.
    if (patchDepth > 0) return;

    patchDepth++;
    try {
      const error = level === 'error' ? extractError(args) : undefined;
      const message = buildMessage(args);
      if (!message && !error) return;

      const finalMessage = message || error?.message || 'console error';
      if (level === 'error' && error) {
        logger.error(finalMessage, error);
      } else if (level === 'error') {
        logger.error(finalMessage);
      } else {
        logger[level](finalMessage);
      }
    } finally {
      patchDepth--;
    }
  };
}

export function patchConsole(): void {
  if (isPatched) return;

  // Don't patch during static builds to avoid polluting MongoDB with build output
  // and to prevent potential issues with Next.js build-time rendering.
  if (process.env.NEXT_PHASE === 'phase-production-build') {
    return;
  }

  console.log = makePatch('log', 'info');
  console.info = makePatch('info', 'info');
  console.warn = makePatch('warn', 'warn');
  console.error = makePatch('error', 'error');
  console.debug = makePatch('debug', 'debug');

  isPatched = true;
}

export async function flushConsoleLogs(): Promise<void> {
  await logQueue.flush();
}

export function unpatchConsole(): void {
  if (!isPatched) return;
  console.log = originalConsole.log;
  console.info = originalConsole.info;
  console.warn = originalConsole.warn;
  console.error = originalConsole.error;
  console.debug = originalConsole.debug;
  isPatched = false;
}

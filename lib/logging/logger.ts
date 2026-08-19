import pino from 'pino';
import crypto from 'crypto';
import { logQueue } from './log-queue';
import { getLogContext } from './request-context';
import type { AppLogEntry, AppLogLevel, LoggerBindings, LogContext } from './types';

const LOG_LEVEL = (process.env.LOG_LEVEL as AppLogLevel) || 'info';
const NODE_ENV = process.env.NODE_ENV || 'development';

// Global pino logger for stdout/stderr output.
const rootPino = pino({
  level: LOG_LEVEL,
  base: {
    pid: process.pid,
    env: NODE_ENV,
  },
  timestamp: pino.stdTimeFunctions.isoTime,
  redact: {
    paths: [
      '*.password',
      '*.passwordHash',
      '*.token',
      '*.admin_token',
      '*.authorization',
      '*.apiKey',
      '*.api_key',
      '*.secret',
      '*.privateKey',
      '*.creditCard',
      '*.otp',
      '*.pin',
    ],
    censor: '[REDACTED]',
  },
});

const levelWeights: Record<AppLogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
  fatal: 50,
};

function isLevelEnabled(level: AppLogLevel): boolean {
  return levelWeights[level] >= levelWeights[LOG_LEVEL];
}

function sanitizeMessage(message: unknown): string {
  if (message === undefined || message === null) return '';
  if (typeof message === 'string') return message;
  if (message instanceof Error) return message.message;
  try {
    return JSON.stringify(message);
  } catch {
    return String(message);
  }
}

function buildStack(error?: Error): string | undefined {
  if (!error) return undefined;
  return error.stack || error.message;
}

function redactMeta(meta: Record<string, unknown> | undefined): Record<string, unknown> | undefined {
  if (!meta) return undefined;
  // pino already redacts known paths when logging to stdout; for MongoDB we do a shallow
  // pass on primitive values to avoid storing obvious secrets.
  const redacted: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(meta)) {
    const lower = key.toLowerCase();
    if (
      lower.includes('password') ||
      lower.includes('token') ||
      lower.includes('secret') ||
      lower.includes('apikey') ||
      lower.includes('api_key') ||
      lower.includes('privatekey') ||
      lower.includes('authorization') ||
      lower.includes('otp') ||
      lower.includes('pin')
    ) {
      redacted[key] = typeof value === 'string' && value.length > 6 ? `${value.slice(0, 2)}***${value.slice(-2)}` : '[REDACTED]';
    } else {
      redacted[key] = value;
    }
  }
  return redacted;
}

function createEntry(
  level: AppLogLevel,
  message: string,
  error?: Error,
  meta?: Record<string, unknown>,
  bindings?: LoggerBindings
): AppLogEntry {
  const context = getLogContext();
  const now = new Date();

  return {
    timestamp: now,
    level,
    message,
    service: bindings?.service ?? meta?.service as string | undefined,
    component: bindings?.component ?? meta?.component as string | undefined,
    requestId: bindings?.requestId ?? context.requestId,
    userId: bindings?.userId ?? context.userId,
    adminId: bindings?.adminId ?? context.adminId,
    ipAddress: bindings?.ipAddress ?? context.ipAddress,
    path: bindings?.path ?? context.path,
    method: bindings?.method ?? context.method,
    durationMs: meta?.durationMs as number | undefined,
    meta: redactMeta(meta),
    stack: buildStack(error),
    createdAt: now,
  };
}

function dispatch(level: AppLogLevel, message: string, error?: Error, meta?: Record<string, unknown>, bindings?: LoggerBindings): void {
  if (!isLevelEnabled(level)) return;

  const entry = createEntry(level, message, error, meta, bindings);

  // Write structured output to stdout/stderr.
  const pinoMeta: Record<string, unknown> = {};
  if (entry.service) pinoMeta.service = entry.service;
  if (entry.component) pinoMeta.component = entry.component;
  if (entry.requestId) pinoMeta.requestId = entry.requestId;
  if (entry.userId) pinoMeta.userId = entry.userId;
  if (entry.adminId) pinoMeta.adminId = entry.adminId;
  if (entry.ipAddress) pinoMeta.ipAddress = entry.ipAddress;
  if (entry.path) pinoMeta.path = entry.path;
  if (entry.method) pinoMeta.method = entry.method;
  if (entry.durationMs !== undefined) pinoMeta.durationMs = entry.durationMs;
  if (entry.stack) pinoMeta.stack = entry.stack;
  if (meta) Object.assign(pinoMeta, meta);

  if (error) {
    rootPino[level]({ ...pinoMeta, err: error }, message);
  } else {
    rootPino[level](pinoMeta, message);
  }

  // Persist to MongoDB via the Redis-backed queue.
  logQueue.add(entry);
}

export interface Logger {
  debug(message: string, meta?: Record<string, unknown>): void;
  info(message: string, meta?: Record<string, unknown>): void;
  warn(message: string, meta?: Record<string, unknown>): void;
  error(message: string, error?: Error | unknown, meta?: Record<string, unknown>): void;
  fatal(message: string, error?: Error | unknown, meta?: Record<string, unknown>): void;
  child(bindings: LoggerBindings): Logger;
}

function createLogger(bindings?: LoggerBindings): Logger {
  return {
    debug: (message, meta?) => dispatch('debug', message, undefined, meta, bindings),
    info: (message, meta?) => dispatch('info', message, undefined, meta, bindings),
    warn: (message, meta?) => dispatch('warn', message, undefined, meta, bindings),
    error: (message, error?, meta?) => {
      const err = error instanceof Error ? error : error ? new Error(String(error)) : undefined;
      dispatch('error', message, err, meta, bindings);
    },
    fatal: (message, error?, meta?) => {
      const err = error instanceof Error ? error : error ? new Error(String(error)) : undefined;
      dispatch('fatal', message, err, meta, bindings);
    },
    child: (childBindings) => createLogger({ ...bindings, ...childBindings }),
  };
}

export const logger = createLogger();

export function generateRequestId(): string {
  return crypto.randomUUID();
}

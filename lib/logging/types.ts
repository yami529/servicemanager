import type { ObjectId } from 'mongodb';

export type AppLogLevel = 'debug' | 'info' | 'warn' | 'error' | 'fatal';

export interface AppLogEntry {
  _id?: ObjectId;
  timestamp: Date;
  level: AppLogLevel;
  message: string;
  service?: string;
  component?: string;
  requestId?: string;
  userId?: number;
  adminId?: number;
  ipAddress?: string;
  path?: string;
  method?: string;
  durationMs?: number;
  meta?: Record<string, unknown>;
  stack?: string;
  createdAt: Date;
}

export interface LogContext {
  requestId?: string;
  userId?: number;
  adminId?: number;
  ipAddress?: string;
  path?: string;
  method?: string;
}

export interface LoggerBindings extends Partial<LogContext> {
  service?: string;
  component?: string;
}

import { logsPubSub } from "@/lib/redis/logs-pubsub";
import { logger } from "@/lib/logging/logger";

export type LogLevel = "info" | "error" | "warn" | "debug";

export interface ProcessStage {
  stage: string;
  status: "started" | "completed" | "failed" | "pending" | "success";
  timestamp: string;
  duration?: number;
  details?: string;
  error?: string;
}

export interface ProcessLogOptions {
  service: string;
  userId?: number;
  entityId?: string | number;
  meta?: Record<string, any>;
  publishToRedis?: boolean;
  onStageUpdate?: (stage: string, status: string, message?: string) => Promise<void>;
}

/**
 * Unified logger for long-running processes (registrations, transactions, etc.)
 * Supports stateful stage tracking for database persistence.
 */
export class ProcessLogger {
  private service: string;
  private userId?: number;
  private entityId?: string | number;
  private meta: Record<string, any>;
  private publishToRedis: boolean;
  private onStageUpdate?: (stage: string, status: string, message?: string) => Promise<void>;
  private stages: ProcessStage[] = [];
  private stageStartTimes: Record<string, number> = {};

  constructor(options: ProcessLogOptions) {
    this.service = options.service;
    this.userId = options.userId;
    this.entityId = options.entityId;
    this.meta = options.meta || {};
    this.publishToRedis = options.publishToRedis ?? true;
    this.onStageUpdate = options.onStageUpdate;
  }

  /**
   * Log a general message or event
   */
  async log(message: string, level: LogLevel = "info", extraMeta?: Record<string, any>): Promise<void> {
    const timestamp = Date.now();
    const combinedMeta = { ...this.meta, ...extraMeta, entityId: this.entityId };

    // 1. Log to structured logger (persists to MongoDB and stdout)
    const serviceLogger = logger.child({
      service: this.service,
      userId: this.userId,
    });
    serviceLogger[level](message, combinedMeta);

    // 2. Publish to Redis for real-time dashboard logs
    if (this.publishToRedis) {
      void logsPubSub.publishLog({
        service: this.service,
        level,
        message,
        timestamp,
        meta: {
          ...combinedMeta,
          userId: this.userId,
        },
      });
    }
  }

  /**
   * Log a stage transition and track it in the internal stages array
   */
  async logStage(
    stage: string,
    status: "started" | "completed" | "failed",
    details?: string,
    error?: string
  ): Promise<void> {
    const timestamp = new Date().toISOString();
    const now = Date.now();
    let duration: number | undefined;

    if (status === "started") {
      this.stageStartTimes[stage] = now;
    } else if (this.stageStartTimes[stage]) {
      duration = now - this.stageStartTimes[stage];
    }

    const stageObj: ProcessStage = {
      stage,
      status,
      timestamp,
      duration,
      details,
      error,
    };

    this.stages.push(stageObj);

    const level: LogLevel = status === "failed" ? "error" : "info";
    const message = `Stage [${stage}]: ${status}${details ? ` - ${details}` : ""}${error ? ` (Error: ${error})` : ""}`;
    
    await this.log(message, level, { stage, status, duration });

    // 3. Optional specific callback (e.g., for registration-specific PubSub)
    if (this.onStageUpdate) {
      await this.onStageUpdate(stage, status, details || error);
    }
  }

  /**
   * Get all tracked stages for database persistence
   */
  getStages(): ProcessStage[] {
    return this.stages;
  }

  /**
   * Clear all stages
   */
  clearStages(): void {
    this.stages = [];
    this.stageStartTimes = {};
  }
}

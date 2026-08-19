import { redisClient } from '@/lib/redis/client';
import { mongoClient } from '@/lib/db/mongodb-client';
import type { AppLogEntry } from './types';

const REDIS_LOG_QUEUE = 'logs:queue';
const BUFFER_SIZE = parseInt(process.env.LOG_BUFFER_SIZE || '100', 10);
const FLUSH_INTERVAL = parseInt(process.env.LOG_FLUSH_INTERVAL || '5000', 10);
const MAX_RETRIES = 3;

class LogQueue {
  private buffer: AppLogEntry[] = [];
  private flushTimer: NodeJS.Timeout | null = null;
  private isProcessing = false;

  /**
   * Add a log entry to the queue (fire-and-forget).
   * Tries Redis first; falls back to an in-memory buffer.
   */
  add(entry: AppLogEntry): void {
    try {
      const redis = redisClient.getPublisher();
      if (redis.status === 'ready') {
        // Fire-and-forget: don't await so we never block the caller.
        redis.rpush(REDIS_LOG_QUEUE, JSON.stringify(entry)).catch(() => {
          // Ignore Redis push errors; fallback buffer is handled only on immediate failure below.
        });
        return;
      }
    } catch {
      // Redis not ready; fall through to in-memory buffer.
    }

    this.buffer.push(entry);
    this.scheduleFlush();
  }

  /**
   * Flush any pending in-memory entries to MongoDB.
   * Useful for graceful shutdown.
   */
  async flush(): Promise<void> {
    if (this.buffer.length === 0) return;
    await this.flushBuffer();
  }

  private scheduleFlush(): void {
    if (this.flushTimer) return;

    this.flushTimer = setTimeout(() => {
      this.flushTimer = null;
      this.flushBuffer().catch(() => {
        // Errors are already logged to the original console inside flushBuffer.
      });
    }, FLUSH_INTERVAL);
  }

  private async flushBuffer(): Promise<void> {
    if (this.isProcessing || this.buffer.length === 0) return;

    this.isProcessing = true;
    const batch = this.buffer.splice(0, BUFFER_SIZE);

    try {
      await this.writeBatch(batch);
    } finally {
      this.isProcessing = false;
      if (this.buffer.length > 0) {
        this.scheduleFlush();
      }
    }
  }

  private async writeBatch(entries: AppLogEntry[]): Promise<void> {
    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
      try {
        await mongoClient.initialize();
        const collection = mongoClient.getCollection<AppLogEntry>('app_logs');
        if (!collection) {
          throw new Error('MongoDB app_logs collection not available');
        }

        await collection.insertMany(entries, { ordered: false });
        return;
      } catch (err) {
        if (attempt === MAX_RETRIES) {
          // Last resort: original console will not be monkey-patched yet in most cases,
          // and using process.stderr avoids recursion after patching.
          process.stderr.write(
            `❌ Failed to write log batch after ${MAX_RETRIES} attempts: ${err instanceof Error ? err.message : String(err)}\n`
          );
          // Re-queue entries so they are retried on next flush.
          this.buffer.unshift(...entries);
          return;
        }
        await this.delay(100 * attempt);
      }
    }
  }

  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

export const logQueue = new LogQueue();

import { redisClient } from '@/lib/redis/client';
import { mongoClient } from '@/lib/db/mongodb-client';
import type { AppLogEntry } from '@/lib/logging/types';

const REDIS_LOG_QUEUE = 'logs:queue';
const BATCH_SIZE = 100;
const POLL_INTERVAL = 1000; // 1 second
const MAX_RETRIES = 3;

interface LogConsumerStats {
  processed: number;
  batches: number;
  errors: number;
  lastProcessedAt: Date | null;
  isRunning: boolean;
}

class LogConsumer {
  private isRunning = false;
  private pollTimer: NodeJS.Timeout | null = null;
  private stats: LogConsumerStats = {
    processed: 0,
    batches: 0,
    errors: 0,
    lastProcessedAt: null,
    isRunning: false,
  };

  async start(): Promise<void> {
    if (this.isRunning) {
      console.log('📋 Log consumer already running');
      return;
    }

    await mongoClient.initialize();

    if (!mongoClient.isReady()) {
      console.warn('⚠️ MongoDB not available - log consumer will retry');
    }

    this.isRunning = true;
    this.stats.isRunning = true;

    console.log('📋 Log consumer started - processing events from Redis queue');
    this.poll();
  }

  stop(): void {
    this.isRunning = false;
    this.stats.isRunning = false;

    if (this.pollTimer) {
      clearTimeout(this.pollTimer);
      this.pollTimer = null;
    }

    console.log('📋 Log consumer stopped');
  }

  private poll(): void {
    if (!this.isRunning) return;

    this.processBatch()
      .catch(err => {
        process.stderr.write(`❌ Log consumer batch error: ${err instanceof Error ? err.message : String(err)}\n`);
        this.stats.errors++;
      })
      .finally(() => {
        this.pollTimer = setTimeout(() => this.poll(), POLL_INTERVAL);
      });
  }

  private async processBatch(): Promise<void> {
    const redis = redisClient.getPublisher();

    if (redis.status !== 'ready') {
      return;
    }

    const queueLength = await redis.llen(REDIS_LOG_QUEUE);
    if (queueLength === 0) {
      return;
    }

    const items = await redis.lrange(REDIS_LOG_QUEUE, 0, BATCH_SIZE - 1);
    if (items.length === 0) return;

    const entries: AppLogEntry[] = [];
    for (const item of items) {
      try {
        const parsed = JSON.parse(item);
        entries.push({
          ...parsed,
          timestamp: new Date(parsed.timestamp),
          createdAt: new Date(parsed.createdAt),
        });
      } catch (err) {
        process.stderr.write(`⚠️ Failed to parse log entry: ${err instanceof Error ? err.message : String(err)}\n`);
      }
    }

    if (entries.length === 0) {
      await redis.ltrim(REDIS_LOG_QUEUE, items.length, -1);
      return;
    }

    let success = false;
    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
      try {
        await mongoClient.initialize();
        const collection = mongoClient.getCollection<AppLogEntry>('app_logs');
        if (!collection) {
          throw new Error('MongoDB app_logs collection not available');
        }

        await collection.insertMany(entries, { ordered: false });
        success = true;
        break;
      } catch (err) {
        if (attempt === MAX_RETRIES) {
          process.stderr.write(
            `❌ Failed to write log batch after ${MAX_RETRIES} attempts: ${err instanceof Error ? err.message : String(err)}\n`
          );
          this.stats.errors++;
          return;
        }
        await this.delay(100 * attempt);
      }
    }

    if (success) {
      await redis.ltrim(REDIS_LOG_QUEUE, items.length, -1);
      this.stats.processed += entries.length;
      this.stats.batches++;
      this.stats.lastProcessedAt = new Date();
      console.log(`📋 Log consumer: wrote ${entries.length} events (total: ${this.stats.processed})`);
    }
  }

  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  getStats(): LogConsumerStats {
    return { ...this.stats };
  }

  async getQueueDepth(): Promise<number> {
    try {
      const redis = redisClient.getPublisher();
      if (redis.status !== 'ready') return -1;
      return await redis.llen(REDIS_LOG_QUEUE);
    } catch {
      return -1;
    }
  }

  isHealthy(): boolean {
    if (!this.isRunning) return false;
    if (!mongoClient.isReady()) return false;
    return true;
  }
}

export const logConsumer = new LogConsumer();

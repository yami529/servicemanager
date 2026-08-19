/**
 * Audit Consumer Background Service
 * 
 * This service runs in the background and:
 * - Consumes audit events from the Redis queue
 * - Batches events for efficient MongoDB writes
 * - Handles failures with retry logic
 * - Provides health status for monitoring
 * 
 * The consumer ensures that audit logging doesn't affect
 * the main application performance by processing events asynchronously.
 */

import { redisClient } from '@/lib/redis/client';
import { mongoClient } from '@/lib/db/mongodb-client';
import { AuditLogEntry } from '@/lib/audit/audit-types';

const REDIS_AUDIT_QUEUE = 'audit:queue';
const BATCH_SIZE = 100;
const POLL_INTERVAL = 1000;  // 1 second
const MAX_RETRIES = 3;

interface ConsumerStats {
    processed: number;
    batches: number;
    errors: number;
    lastProcessedAt: Date | null;
    isRunning: boolean;
}

class AuditConsumer {
    private isRunning = false;
    private pollTimer: NodeJS.Timeout | null = null;
    private stats: ConsumerStats = {
        processed: 0,
        batches: 0,
        errors: 0,
        lastProcessedAt: null,
        isRunning: false,
    };

    /**
     * Start the audit consumer service
     */
    async start(): Promise<void> {
        if (this.isRunning) {
            console.log('📝 Audit consumer already running');
            return;
        }

        // Initialize MongoDB connection
        await mongoClient.initialize();

        if (!mongoClient.isReady()) {
            console.warn('⚠️ MongoDB not available - audit consumer will retry');
        }

        this.isRunning = true;
        this.stats.isRunning = true;

        console.log('📝 Audit consumer started - processing events from Redis queue');
        this.poll();
    }

    /**
     * Stop the audit consumer service
     */
    stop(): void {
        this.isRunning = false;
        this.stats.isRunning = false;

        if (this.pollTimer) {
            clearTimeout(this.pollTimer);
            this.pollTimer = null;
        }

        console.log('📝 Audit consumer stopped');
    }

    /**
     * Poll for events and process them
     */
    private poll(): void {
        if (!this.isRunning) return;

        this.processBatch()
            .catch(err => {
                console.error('❌ Audit consumer batch error:', err);
                this.stats.errors++;
            })
            .finally(() => {
                // Schedule next poll
                this.pollTimer = setTimeout(() => this.poll(), POLL_INTERVAL);
            });
    }

    /**
     * Process a batch of events from the Redis queue
     */
    private async processBatch(): Promise<void> {
        const redis = redisClient.getPublisher();

        // Check if Redis is ready
        if (redis.status !== 'ready') {
            return;
        }

        // Check queue length first
        const queueLength = await redis.llen(REDIS_AUDIT_QUEUE);
        if (queueLength === 0) {
            return;
        }

        // Get batch from Redis (peek without removing)
        const items = await redis.lrange(REDIS_AUDIT_QUEUE, 0, BATCH_SIZE - 1);
        if (items.length === 0) return;

        // Parse entries
        const entries: AuditLogEntry[] = [];
        for (const item of items) {
            try {
                const parsed = JSON.parse(item);
                entries.push({
                    ...parsed,
                    timestamp: new Date(parsed.timestamp),
                    createdAt: new Date(parsed.createdAt),
                });
            } catch (err) {
                console.warn('⚠️ Failed to parse audit entry:', err);
                // Still count as processed to remove from queue
            }
        }

        if (entries.length === 0) {
            // Remove unparseable items from queue
            await redis.ltrim(REDIS_AUDIT_QUEUE, items.length, -1);
            return;
        }

        // Try to write to MongoDB
        let success = false;
        for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
            try {
                await mongoClient.initialize();
                const collection = mongoClient.getCollection<AuditLogEntry>('audit_logs');

                if (!collection) {
                    throw new Error('MongoDB collection not available');
                }

                // Use insertMany with ordered: false for best performance
                // This allows partial success if some documents fail
                await collection.insertMany(entries, { ordered: false });
                success = true;
                break;
            } catch (err) {
                if (attempt === MAX_RETRIES) {
                    console.error(`❌ Failed to write audit batch after ${MAX_RETRIES} attempts:`, err);
                    this.stats.errors++;
                    // Don't remove from queue - will retry on next poll
                    return;
                }
                // Wait before retry
                await this.delay(100 * attempt);
            }
        }

        if (success) {
            // Remove processed items from Redis
            await redis.ltrim(REDIS_AUDIT_QUEUE, items.length, -1);

            this.stats.processed += entries.length;
            this.stats.batches++;
            this.stats.lastProcessedAt = new Date();

            console.log(`📝 Audit consumer: wrote ${entries.length} events (total: ${this.stats.processed})`);
        }
    }

    /**
     * Helper: delay for retry logic
     */
    private delay(ms: number): Promise<void> {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    /**
     * Get consumer statistics for health checks
     */
    getStats(): ConsumerStats {
        return { ...this.stats };
    }

    /**
     * Get queue depth for monitoring
     */
    async getQueueDepth(): Promise<number> {
        try {
            const redis = redisClient.getPublisher();
            if (redis.status !== 'ready') return -1;
            return await redis.llen(REDIS_AUDIT_QUEUE);
        } catch {
            return -1;
        }
    }

    /**
     * Check if consumer is healthy
     */
    isHealthy(): boolean {
        // Consider unhealthy if not running or too many recent errors
        if (!this.isRunning) return false;

        // Check if MongoDB is reachable
        if (!mongoClient.isReady()) return false;

        return true;
    }
}

// Singleton instance
export const auditConsumer = new AuditConsumer();

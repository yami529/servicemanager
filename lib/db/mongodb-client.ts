/**
 * MongoDB Client for Audit Logging
 * 
 * This module provides a singleton MongoDB client optimized for audit logging.
 * Features:
 * - Connection pooling for efficiency
 * - Automatic retry on connection failures
 * - TTL indexes for automatic log cleanup (90 days)
 * - Graceful degradation when MongoDB is unavailable
 */

import { MongoClient, Db, Collection, Document } from 'mongodb';

class MongoDBClient {
    private client: MongoClient | null = null;
    private db: Db | null = null;
    private isConnected = false;
    private initPromise: Promise<void> | null = null;

    /**
     * Initialize the MongoDB connection
     * Uses a singleton pattern to ensure only one connection attempt runs at a time
     */
    async initialize(): Promise<void> {
        if (this.isConnected) return;
        if (this.initPromise) return this.initPromise;

        this.initPromise = this.connect();
        await this.initPromise;
        this.initPromise = null;
    }

    private async connect(): Promise<void> {
        const uri = process.env.MONGO_URI;
        if (!uri) {
            console.warn('⚠️ MongoDB URI not configured - audit logging disabled');
            return;
        }

        try {
            this.client = new MongoClient(uri, {
                // Connection pool settings
                maxPoolSize: 10,
                minPoolSize: 2,
                maxIdleTimeMS: 60000,

                // Timeouts
                connectTimeoutMS: 5000,
                socketTimeoutMS: 30000,
                serverSelectionTimeoutMS: 5000,

                // Write concern for audit reliability
                writeConcern: {
                    w: 1,
                    journal: true,
                },
            });

            await this.client.connect();
            this.db = this.client.db();
            this.isConnected = true;

            console.log('✅ MongoDB client connected for audit logging');

            // Create indexes for efficient querying
            await this.createIndexes();
            await this.createAppLogIndexes();
        } catch (error) {
            console.error('❌ MongoDB connection failed:', error instanceof Error ? error.message : error);
            this.isConnected = false;
            this.client = null;
            this.db = null;
        }
    }

    /**
     * Create indexes for the audit_logs collection
     * Includes TTL index for automatic cleanup
     */
    private async createIndexes(): Promise<void> {
        if (!this.db) return;

        try {
            const collection = this.db.collection('audit_logs');

            await collection.createIndexes([
                // Primary query patterns
                { key: { timestamp: -1 }, name: 'idx_timestamp' },
                { key: { userId: 1, timestamp: -1 }, name: 'idx_user_timestamp' },
                { key: { eventType: 1, timestamp: -1 }, name: 'idx_event_timestamp' },
                { key: { entityType: 1, entityId: 1 }, name: 'idx_entity' },
                { key: { sessionId: 1 }, name: 'idx_session' },
                { key: { status: 1, timestamp: -1 }, name: 'idx_status_timestamp' },

                // TTL index for automatic cleanup (90 days = 7776000 seconds)
                { key: { createdAt: 1 }, expireAfterSeconds: 7776000, name: 'idx_ttl' },
            ]);

            console.log('✅ MongoDB audit indexes created');
        } catch (error) {
            // Indexes may already exist, log as warning
            console.warn('⚠️ MongoDB index creation:', error instanceof Error ? error.message : error);
        }
    }

    /**
     * Create indexes for the app_logs collection
     * Includes TTL index for automatic cleanup (default 30 days)
     */
    private async createAppLogIndexes(): Promise<void> {
        if (!this.db) return;

        try {
            const collection = this.db.collection('app_logs');
            const retentionDays = parseInt(process.env.LOG_RETENTION_DAYS || '30', 10);
            const retentionSeconds = retentionDays * 24 * 60 * 60;

            await collection.createIndexes([
                { key: { timestamp: -1 }, name: 'idx_app_logs_timestamp' },
                { key: { level: 1, timestamp: -1 }, name: 'idx_app_logs_level_timestamp' },
                { key: { service: 1, timestamp: -1 }, name: 'idx_app_logs_service_timestamp' },
                { key: { component: 1, timestamp: -1 }, name: 'idx_app_logs_component_timestamp' },
                { key: { requestId: 1 }, name: 'idx_app_logs_request_id' },
                { key: { userId: 1, timestamp: -1 }, name: 'idx_app_logs_user_timestamp' },
                { key: { adminId: 1, timestamp: -1 }, name: 'idx_app_logs_admin_timestamp' },
                { key: { message: 'text' }, name: 'idx_app_logs_message_text' },

                // TTL index for automatic cleanup
                { key: { createdAt: 1 }, expireAfterSeconds: retentionSeconds, name: 'idx_app_logs_ttl' },
            ]);

            console.log('✅ MongoDB app log indexes created');
        } catch (error) {
            console.warn('⚠️ MongoDB app log index creation:', error instanceof Error ? error.message : error);
        }
    }

    /**
     * Get a collection from the database
     * Returns null if not connected (graceful degradation)
     */
    getCollection<T extends Document = Document>(name: string): Collection<T> | null {
        if (!this.isConnected || !this.db) return null;
        return this.db.collection<T>(name);
    }

    /**
     * Check if MongoDB is ready for operations
     */
    isReady(): boolean {
        return this.isConnected && this.db !== null;
    }

    /**
     * Get connection status for health checks
     */
    getStatus(): { connected: boolean; database: string | null } {
        return {
            connected: this.isConnected,
            database: this.db?.databaseName ?? null,
        };
    }

    /**
     * Close the MongoDB connection gracefully
     */
    async close(): Promise<void> {
        if (this.client) {
            try {
                await this.client.close();
                console.log('✅ MongoDB connection closed');
            } catch (error) {
                console.error('❌ Error closing MongoDB:', error);
            } finally {
                this.client = null;
                this.db = null;
                this.isConnected = false;
            }
        }
    }

    /**
     * Attempt to reconnect if disconnected
     */
    async reconnect(): Promise<void> {
        if (this.isConnected) return;

        console.log('🔄 Attempting MongoDB reconnection...');
        await this.connect();
    }
}

// Singleton instance
export const mongoClient = new MongoDBClient();

// Initialize on module load (non-blocking)
mongoClient.initialize().catch(() => {
    console.warn('⚠️ MongoDB initialization deferred - will retry on first use');
});

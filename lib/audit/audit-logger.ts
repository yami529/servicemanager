/**
 * Audit Logger Service
 * 
 * High-performance, non-blocking audit logging service that:
 * - Uses fire-and-forget pattern (never blocks the caller)
 * - Buffers events in Redis for distributed processing
 * - Falls back to in-memory buffer if Redis is unavailable
 * - Provides convenient methods for common audit events
 * 
 * Usage:
 *   auditLogger.log({ eventType: 'user.login', userId: 123, action: 'User logged in' });
 *   auditLogger.logTransaction({ userId, transactionId, type, amount, status });
 */

import { redisClient } from '@/lib/redis/client';
import { mongoClient } from '@/lib/db/mongodb-client';
import {
    AuditLogEntry,
    AuditEventType,
    CreateAuditLogEntry,
    AuditStatus,
    AuditUserType
} from './audit-types';
import { DEFAULT_REGION, getRegionCurrency } from '@/lib/config/region-config';

const REDIS_AUDIT_QUEUE = 'audit:queue';
const BUFFER_SIZE = parseInt(process.env.AUDIT_LOG_BUFFER_SIZE || '100');
const FLUSH_INTERVAL = parseInt(process.env.AUDIT_LOG_FLUSH_INTERVAL || '5000');

class AuditLogger {
    private buffer: AuditLogEntry[] = [];
    private flushTimer: NodeJS.Timeout | null = null;
    private isProcessing = false;
    private enabled = true;
    private stats = {
        logged: 0,
        buffered: 0,
        written: 0,
        errors: 0,
    };

    /**
     * Log an audit event (fire-and-forget, non-blocking)
     * This method returns immediately and processes the event asynchronously.
     */
    log(entry: Partial<CreateAuditLogEntry>): void {
        if (!this.enabled) return;

        // Use setImmediate (or setTimeout fallback for Edge Runtime) to never block the caller
        const schedule = typeof setImmediate !== 'undefined' ? setImmediate : (fn: () => void) => setTimeout(fn, 0);
        schedule(() => {
            this.queueEvent(entry).catch(err => {
                console.error('❌ Audit log queue error:', err);
                this.stats.errors++;
            });
        });

        // Notify real-time subscribers (non-blocking, dynamic import avoids circular dep)
        void import('@/lib/graphql/pubsub').then(({ pubsub, EVENTS }) =>
            pubsub.publish(EVENTS.AUDIT_LOG_CREATED, {})
        );

        this.stats.logged++;
    }

    /**
     * Queue an event for processing
     */
    private async queueEvent(entry: Partial<CreateAuditLogEntry>): Promise<void> {
        const now = new Date();
        const fullEntry: AuditLogEntry = {
            timestamp: entry.timestamp || now,
            createdAt: now,
            status: entry.status || AuditStatus.SUCCESS,
            action: entry.action || 'Unknown action',
            eventType: entry.eventType || 'unknown',
            ...entry,
        } as AuditLogEntry;

        // Try Redis first for distributed buffering
        try {
            const redis = redisClient.getPublisher();
            if (redis.status === 'ready') {
                await redis.rpush(REDIS_AUDIT_QUEUE, JSON.stringify(fullEntry));
                return;
            }
        } catch {
            // Redis unavailable, fall through to local buffer
        }

        // Fallback to in-memory buffer
        this.buffer.push(fullEntry);
        this.stats.buffered++;
        this.scheduleFlush();
    }

    /**
     * Schedule a buffer flush
     */
    private scheduleFlush(): void {
        if (this.flushTimer) return;

        this.flushTimer = setTimeout(() => {
            this.flushTimer = null;
            this.flushBuffer().catch(err => {
                console.error('❌ Audit buffer flush error:', err);
            });
        }, FLUSH_INTERVAL);
    }

    /**
     * Flush the in-memory buffer to MongoDB
     */
    private async flushBuffer(): Promise<void> {
        if (this.isProcessing || this.buffer.length === 0) return;

        this.isProcessing = true;
        const batch = this.buffer.splice(0, BUFFER_SIZE);

        try {
            await this.writeBatch(batch);
            this.stats.written += batch.length;
        } catch (error) {
            console.error('❌ Failed to flush audit buffer:', error);
            // Put events back at the front of the buffer
            this.buffer.unshift(...batch);
            this.stats.errors++;
        } finally {
            this.isProcessing = false;

            // If there are still items in buffer, schedule another flush
            if (this.buffer.length > 0) {
                this.scheduleFlush();
            }
        }
    }

    /**
     * Write a batch of entries to MongoDB
     */
    private async writeBatch(entries: AuditLogEntry[]): Promise<void> {
        await mongoClient.initialize();
        const collection = mongoClient.getCollection<AuditLogEntry>('audit_logs');

        if (!collection) {
            console.warn('⚠️ MongoDB not available - audit logs will be retried');
            throw new Error('MongoDB not available');
        }

        await collection.insertMany(entries, { ordered: false });
        console.log(`📝 Audit: wrote ${entries.length} entries to MongoDB`);
    }

    // ==========================================
    // Convenience Methods for Common Events
    // ==========================================

    /**
     * Log a transaction event
     */
    logTransaction(data: {
        userId: number;
        transactionId: string;
        type: string;
        amount: number | string;
        currency?: string;
        status: AuditStatus;
        fromAccount?: string;
        toAccount?: string;
        reference?: string;
        t24Reference?: string;
        errorMessage?: string;
        durationMs?: number;
        details?: Record<string, unknown>;
    }): void {
        const eventType = data.status === AuditStatus.SUCCESS
            ? AuditEventType.TRANSACTION_COMPLETED
            : data.status === AuditStatus.FAILURE
                ? AuditEventType.TRANSACTION_FAILED
                : AuditEventType.TRANSACTION_PENDING;

        this.log({
            eventType,
            userId: data.userId,
            userType: AuditUserType.MOBILE_USER,
            entityType: 'Transaction',
            entityId: data.transactionId,
            action: `${data.type} transaction - ${data.amount} ${data.currency || getRegionCurrency(DEFAULT_REGION)}`,
            status: data.status,
            durationMs: data.durationMs,
            errorMessage: data.errorMessage,
            details: {
                fromAccount: data.fromAccount,
                toAccount: data.toAccount,
                amount: data.amount,
                currency: data.currency || getRegionCurrency(DEFAULT_REGION),
                type: data.type,
                reference: data.reference,
                t24Reference: data.t24Reference,
                ...data.details,
            },
            source: 'mobile-api',
        });
    }

    /**
     * Log a login attempt
     */
    logLogin(data: {
        userId?: number;
        username?: string;
        success: boolean;
        method: string;
        ipAddress?: string;
        deviceId?: string;
        deviceInfo?: { platform?: string; model?: string; os?: string };
        errorMessage?: string;
        userType?: AuditUserType;
    }): void {
        const isAdmin = data.userType === AuditUserType.ADMIN;
        const eventType = data.success
            ? (isAdmin ? AuditEventType.ADMIN_LOGIN : AuditEventType.USER_LOGIN)
            : (isAdmin ? AuditEventType.ADMIN_LOGIN_FAILED : AuditEventType.USER_LOGIN_FAILED);

        this.log({
            eventType,
            userId: data.userId,
            username: data.username,
            userType: data.userType || AuditUserType.MOBILE_USER,
            action: `${isAdmin ? 'Admin' : 'User'} login attempt via ${data.method}`,
            status: data.success ? AuditStatus.SUCCESS : AuditStatus.FAILURE,
            ipAddress: data.ipAddress,
            deviceId: data.deviceId,
            deviceInfo: data.deviceInfo,
            errorMessage: data.errorMessage,
            source: isAdmin ? 'admin-panel' : 'mobile-api',
        });
    }

    /**
     * Log an OTP event
     */
    logOTP(data: {
        userId: number;
        action: 'sent' | 'verified' | 'failed' | 'expired';
        destination?: string;
        method?: 'SMS' | 'EMAIL' | 'BOTH';
        errorMessage?: string;
    }): void {
        const eventTypeMap: Record<string, AuditEventType> = {
            sent: AuditEventType.OTP_SENT,
            verified: AuditEventType.OTP_VERIFIED,
            failed: AuditEventType.OTP_FAILED,
            expired: AuditEventType.OTP_EXPIRED,
        };

        this.log({
            eventType: eventTypeMap[data.action],
            userId: data.userId,
            userType: AuditUserType.MOBILE_USER,
            action: `OTP ${data.action}${data.method ? ` via ${data.method}` : ''}`,
            status: data.action === 'verified' ? AuditStatus.SUCCESS : data.action === 'sent' ? AuditStatus.SUCCESS : AuditStatus.FAILURE,
            errorMessage: data.errorMessage,
            details: {
                destination: data.destination ? this.maskSensitive(data.destination) : undefined,
                method: data.method,
            },
            source: 'mobile-api',
        });
    }

    /**
     * Log an admin action
     */
    logAdminAction(data: {
        adminId: number;
        adminUsername?: string;
        action: string;
        entityType: string;
        entityId: string;
        entityName?: string;
        details?: Record<string, unknown>;
        ipAddress?: string;
    }): void {
        this.log({
            eventType: AuditEventType.ADMIN_USER_UPDATED,
            userId: data.adminId,
            username: data.adminUsername,
            userType: AuditUserType.ADMIN,
            action: data.action,
            entityType: data.entityType,
            entityId: data.entityId,
            entityName: data.entityName,
            status: AuditStatus.SUCCESS,
            details: data.details,
            ipAddress: data.ipAddress,
            source: 'admin-panel',
        });
    }

    /**
     * Log a workflow event
     */
    logWorkflow(data: {
        userId: number;
        workflowId: string;
        workflowName?: string;
        executionId: string;
        action: 'started' | 'step_executed' | 'completed' | 'failed' | 'cancelled';
        stepId?: string;
        stepName?: string;
        status: AuditStatus;
        errorMessage?: string;
        durationMs?: number;
    }): void {
        const eventTypeMap: Record<string, AuditEventType> = {
            started: AuditEventType.WORKFLOW_STARTED,
            step_executed: AuditEventType.WORKFLOW_STEP_EXECUTED,
            completed: AuditEventType.WORKFLOW_COMPLETED,
            failed: AuditEventType.WORKFLOW_FAILED,
            cancelled: AuditEventType.WORKFLOW_CANCELLED,
        };

        this.log({
            eventType: eventTypeMap[data.action],
            userId: data.userId,
            userType: AuditUserType.MOBILE_USER,
            entityType: 'Workflow',
            entityId: data.executionId,
            entityName: data.workflowName,
            action: `Workflow ${data.action}${data.stepName ? `: ${data.stepName}` : ''}`,
            status: data.status,
            errorMessage: data.errorMessage,
            durationMs: data.durationMs,
            details: {
                workflowId: data.workflowId,
                stepId: data.stepId,
                stepName: data.stepName,
            },
            source: 'mobile-api',
        });
    }

    /**
     * Log an account action
     */
    logAccountAction(data: {
        userId: number;
        accountNumber: string;
        action: 'balance_viewed' | 'statement_viewed' | 'linked' | 'unlinked' | 'frozen' | 'unfrozen';
        details?: Record<string, unknown>;
    }): void {
        const eventTypeMap: Record<string, AuditEventType> = {
            balance_viewed: AuditEventType.ACCOUNT_BALANCE_VIEWED,
            statement_viewed: AuditEventType.ACCOUNT_STATEMENT_VIEWED,
            linked: AuditEventType.ACCOUNT_LINKED,
            unlinked: AuditEventType.ACCOUNT_UNLINKED,
            frozen: AuditEventType.ACCOUNT_FROZEN,
            unfrozen: AuditEventType.ACCOUNT_UNFROZEN,
        };

        this.log({
            eventType: eventTypeMap[data.action],
            userId: data.userId,
            userType: AuditUserType.MOBILE_USER,
            entityType: 'Account',
            entityId: data.accountNumber,
            action: `Account ${data.action.replace('_', ' ')}`,
            status: AuditStatus.SUCCESS,
            details: data.details,
            source: 'mobile-api',
        });
    }

    /**
     * Log a beneficiary action
     */
    logBeneficiaryAction(data: {
        userId: number;
        beneficiaryId: string | number;
        beneficiaryName?: string;
        action: 'added' | 'updated' | 'removed';
        beneficiaryType?: string;
        details?: Record<string, unknown>;
    }): void {
        const eventTypeMap: Record<string, AuditEventType> = {
            added: AuditEventType.BENEFICIARY_ADDED,
            updated: AuditEventType.BENEFICIARY_UPDATED,
            removed: AuditEventType.BENEFICIARY_REMOVED,
        };

        this.log({
            eventType: eventTypeMap[data.action],
            userId: data.userId,
            userType: AuditUserType.MOBILE_USER,
            entityType: 'Beneficiary',
            entityId: String(data.beneficiaryId),
            entityName: data.beneficiaryName,
            action: `Beneficiary ${data.action}`,
            status: AuditStatus.SUCCESS,
            details: {
                beneficiaryType: data.beneficiaryType,
                ...data.details,
            },
            source: 'mobile-api',
        });
    }

    // ==========================================
    // Utility Methods
    // ==========================================

    /**
     * Mask sensitive data for logging
     */
    private maskSensitive(value: string): string {
        if (!value) return value;

        // Email: show first 2 chars and domain
        if (value.includes('@')) {
            const [local, domain] = value.split('@');
            return `${local.slice(0, 2)}***@${domain}`;
        }

        // Phone: show last 4 digits
        if (value.length >= 8 && /^\d+$/.test(value.replace(/[+\s-]/g, ''))) {
            return `***${value.slice(-4)}`;
        }

        // Default: show first 3 and last 2
        if (value.length > 6) {
            return `${value.slice(0, 3)}***${value.slice(-2)}`;
        }

        return '***';
    }

    /**
     * Enable or disable audit logging
     */
    setEnabled(enabled: boolean): void {
        this.enabled = enabled;
        console.log(`📝 Audit logging ${enabled ? 'enabled' : 'disabled'}`);
    }

    /**
     * Get logging statistics
     */
    getStats(): typeof this.stats & { bufferSize: number; enabled: boolean } {
        return {
            ...this.stats,
            bufferSize: this.buffer.length,
            enabled: this.enabled,
        };
    }

    /**
     * Force flush the buffer (for graceful shutdown)
     */
    async flush(): Promise<void> {
        if (this.flushTimer) {
            clearTimeout(this.flushTimer);
            this.flushTimer = null;
        }
        await this.flushBuffer();
    }
}

// Singleton instance
export const auditLogger = new AuditLogger();

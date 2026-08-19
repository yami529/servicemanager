/**
 * Audit Log Types and Interfaces
 * 
 * Defines the structure for audit log entries and event types.
 * These are designed to capture all meaningful system activities
 * for compliance and security auditing purposes.
 */

/**
 * Enumeration of all auditable event types in the system
 */
export enum AuditEventType {
    // ==========================================
    // Authentication & Authorization
    // ==========================================
    USER_LOGIN = 'user.login',
    USER_LOGOUT = 'user.logout',
    USER_LOGIN_FAILED = 'user.login_failed',
    USER_LOCKED = 'user.locked',
    USER_UNLOCKED = 'user.unlocked',
    USER_DEREGISTERED = 'user.deregistered',

    // OTP Events
    OTP_SENT = 'otp.sent',
    OTP_VERIFIED = 'otp.verified',
    OTP_FAILED = 'otp.failed',
    OTP_EXPIRED = 'otp.expired',

    // Passkey Events
    PASSKEY_REGISTERED = 'passkey.registered',
    PASSKEY_USED = 'passkey.used',
    PASSKEY_REMOVED = 'passkey.removed',

    // ==========================================
    // Transactions
    // ==========================================
    TRANSACTION_INITIATED = 'transaction.initiated',
    TRANSACTION_PENDING = 'transaction.pending',
    TRANSACTION_COMPLETED = 'transaction.completed',
    TRANSACTION_FAILED = 'transaction.failed',
    TRANSACTION_REVERSED = 'transaction.reversed',
    TRANSACTION_CANCELLED = 'transaction.cancelled',

    // Specific Transaction Types
    TRANSFER_INTERNAL = 'transfer.internal',
    TRANSFER_EXTERNAL = 'transfer.external',
    TRANSFER_WALLET = 'transfer.wallet',
    AIRTIME_PURCHASE = 'airtime.purchase',
    BILL_PAYMENT = 'bill.payment',

    // ==========================================
    // Account Operations
    // ==========================================
    ACCOUNT_BALANCE_VIEWED = 'account.balance_viewed',
    ACCOUNT_STATEMENT_VIEWED = 'account.statement_viewed',
    ACCOUNT_DETAILS_VIEWED = 'account.details_viewed',
    ACCOUNT_LINKED = 'account.linked',
    ACCOUNT_UNLINKED = 'account.unlinked',
    ACCOUNT_PRIMARY_CHANGED = 'account.primary_changed',
    ACCOUNT_FROZEN = 'account.frozen',
    ACCOUNT_UNFROZEN = 'account.unfrozen',

    // ==========================================
    // Beneficiary Management
    // ==========================================
    BENEFICIARY_ADDED = 'beneficiary.added',
    BENEFICIARY_UPDATED = 'beneficiary.updated',
    BENEFICIARY_REMOVED = 'beneficiary.removed',

    // ==========================================
    // User Profile
    // ==========================================
    PROFILE_UPDATED = 'profile.updated',
    PASSWORD_CHANGED = 'password.changed',
    PIN_CHANGED = 'pin.changed',
    NOTIFICATION_SETTINGS_CHANGED = 'notification.settings_changed',
    ALERT_SETTINGS_CHANGED = 'alert.settings_changed',

    // ==========================================
    // Wallet Operations
    // ==========================================
    WALLET_CREATED = 'wallet.created',
    WALLET_TOPUP = 'wallet.topup',
    WALLET_WITHDRAWAL = 'wallet.withdrawal',
    WALLET_TRANSFER = 'wallet.transfer',
    WALLET_TIER_UPGRADED = 'wallet.tier_upgraded',

    // ==========================================
    // Scheduled Operations
    // ==========================================
    SCHEDULED_PAYMENT_CREATED = 'scheduled.payment_created',
    SCHEDULED_PAYMENT_EXECUTED = 'scheduled.payment_executed',
    SCHEDULED_PAYMENT_FAILED = 'scheduled.payment_failed',
    SCHEDULED_PAYMENT_CANCELLED = 'scheduled.payment_cancelled',

    // ==========================================
    // Admin Actions
    // ==========================================
    ADMIN_LOGIN = 'admin.login',
    ADMIN_LOGOUT = 'admin.logout',
    ADMIN_LOGIN_FAILED = 'admin.login_failed',
    ADMIN_USER_CREATED = 'admin.user_created',
    ADMIN_USER_UPDATED = 'admin.user_updated',
    ADMIN_USER_DELETED = 'admin.user_deleted',
    ADMIN_USER_LOCKED = 'admin.user_locked',
    ADMIN_USER_UNLOCKED = 'admin.user_unlocked',
    ADMIN_CONFIG_CHANGED = 'admin.config_changed',
    ADMIN_REGISTRATION_APPROVED = 'admin.registration_approved',
    ADMIN_REGISTRATION_REJECTED = 'admin.registration_rejected',
    ADMIN_ACCOUNT_FROZEN = 'admin.account_frozen',
    ADMIN_ACCOUNT_UNFROZEN = 'admin.account_unfrozen',

    // ==========================================
    // Workflow Events
    // ==========================================
    WORKFLOW_STARTED = 'workflow.started',
    WORKFLOW_STEP_EXECUTED = 'workflow.step_executed',
    WORKFLOW_COMPLETED = 'workflow.completed',
    WORKFLOW_FAILED = 'workflow.failed',
    WORKFLOW_CANCELLED = 'workflow.cancelled',

    // ==========================================
    // System Events
    // ==========================================
    API_CALL = 'api.call',
    BACKGROUND_JOB_STARTED = 'background.job_started',
    BACKGROUND_JOB_COMPLETED = 'background.job_completed',
    BACKGROUND_JOB_FAILED = 'background.job_failed',
    SYSTEM_ERROR = 'system.error',
    SYSTEM_BACKUP_CREATE = 'system.backup_create',
    SYSTEM_BACKUP_RESTORE = 'system.backup_restore',
    SYSTEM_BACKUP_DELETE = 'system.backup_delete',
    SYSTEM_BACKUP_TEST = 'system.backup_test',

    // ==========================================
    // Role Management
    // ==========================================
    ROLE_CREATED = 'role.created',
    ROLE_UPDATED = 'role.updated',
    ROLE_DELETED = 'role.deleted',

    // ==========================================
    // Cardless Withdrawals
    // ==========================================
    CARDLESS_WITHDRAWAL_GENERATED = 'cardless_withdrawal.generated',
    CARDLESS_WITHDRAWAL_CLAIMED = 'cardless_withdrawal.claimed',
    CARDLESS_WITHDRAWAL_EXPIRED = 'cardless_withdrawal.expired',
    CARDLESS_WITHDRAWAL_CANCELLED = 'cardless_withdrawal.cancelled',

    // ==========================================
    // Multi-Approval (Maker-Checker) Events
    // ==========================================
    APPROVAL_REQUESTED = 'approval.requested',
    APPROVAL_GRANTED = 'approval.granted',
    APPROVAL_DENIED = 'approval.denied',
    APPROVAL_EXECUTED = 'approval.executed',
    APPROVAL_CANCELLED = 'approval.cancelled',
    APPROVAL_EXPIRED = 'approval.expired',
}

/**
 * User types for identifying the actor
 */
export enum AuditUserType {
    MOBILE_USER = 'MOBILE_USER',
    ADMIN = 'ADMIN',
    SYSTEM = 'SYSTEM',
    API = 'API',
    CRON = 'CRON',
}

/**
 * Status of the audited action
 */
export enum AuditStatus {
    SUCCESS = 'SUCCESS',
    FAILURE = 'FAILURE',
    PENDING = 'PENDING',
    PARTIAL = 'PARTIAL',
}

/**
 * Main audit log entry structure
 */
export interface AuditLogEntry {
    // Unique identifier (auto-generated by MongoDB)
    _id?: string;

    // Timestamp of the event
    timestamp: Date;

    // Type of event (from AuditEventType enum or custom string)
    eventType: AuditEventType | string;

    // ==========================================
    // Actor Information (Who performed the action)
    // ==========================================
    userId?: number;
    userType?: AuditUserType;
    username?: string;
    sessionId?: string;

    // ==========================================
    // Entity Information (What was acted upon)
    // ==========================================
    entityType?: string;  // e.g., 'Transaction', 'Account', 'User', 'Beneficiary'
    entityId?: string;    // ID of the entity
    entityName?: string;  // Human-readable name if applicable

    // ==========================================
    // Action Details
    // ==========================================
    action: string;       // Human-readable action description
    details?: Record<string, unknown>;  // Additional structured data

    // ==========================================
    // Request Context
    // ==========================================
    ipAddress?: string;
    userAgent?: string;
    deviceId?: string;
    deviceInfo?: {
        platform?: string;
        model?: string;
        os?: string;
    };

    // ==========================================
    // Outcome
    // ==========================================
    status: AuditStatus;
    errorCode?: string;
    errorMessage?: string;

    // ==========================================
    // Performance Metrics
    // ==========================================
    durationMs?: number;

    // ==========================================
    // Metadata
    // ==========================================
    createdAt: Date;      // Used for TTL index
    source?: string;      // e.g., 'mobile-api', 'admin-panel', 'background-service', 'graphql'
    correlationId?: string;  // For tracing related events
    metadata?: Record<string, unknown>;  // Any additional context
}

/**
 * Convenience type for creating new audit entries
 * All required fields except timestamps are expected
 */
export type CreateAuditLogEntry = Omit<AuditLogEntry, '_id' | 'timestamp' | 'createdAt'> & {
    timestamp?: Date;
    createdAt?: Date;
};

/**
 * Query options for retrieving audit logs
 */
export interface AuditLogQuery {
    userId?: number;
    eventType?: AuditEventType | string;
    entityType?: string;
    entityId?: string;
    status?: AuditStatus;
    startDate?: Date;
    endDate?: Date;
    sessionId?: string;
    limit?: number;
    skip?: number;
}

/**
 * Audit Module Index
 * 
 * This module provides comprehensive audit logging capabilities.
 * 
 * Usage:
 *   import { auditLogger, AuditEventType } from '@/lib/audit';
 *   
 *   // Simple logging
 *   auditLogger.log({
 *     eventType: AuditEventType.USER_LOGIN,
 *     userId: 123,
 *     action: 'User logged in',
 *   });
 *
 *   // Convenience methods
 *   auditLogger.logTransaction({ userId, transactionId, type, amount, status });
 *   auditLogger.logLogin({ userId, success: true, method: 'PASSWORD' });
 */

// Export types (using 'export type' for isolatedModules compatibility)
export type {
    AuditLogEntry,
    CreateAuditLogEntry,
    AuditLogQuery,
} from './audit-types';

// Export enums
export { AuditEventType, AuditStatus, AuditUserType } from './audit-types';

// Export logger
export { auditLogger } from './audit-logger';

// Re-export MongoDB client status for health checks
export { mongoClient } from '@/lib/db/mongodb-client';

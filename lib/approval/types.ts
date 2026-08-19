/**
 * Multi-Approval System — Core Types
 *
 * Defines the type system for the maker-checker approval flow.
 * All approval data lives in MongoDB; PostgreSQL stays clean.
 */

export enum ApprovalRequestStatus {
  PENDING = "PENDING",
  FULLY_APPROVED = "FULLY_APPROVED",
  REJECTED = "REJECTED",
  EXPIRED = "EXPIRED",
  CANCELLED = "CANCELLED",
  FAILED = "FAILED",
}

export enum ApprovalRequestType {
  ADMIN_USER_CREATE = "ADMIN_USER_CREATE",
  ADMIN_USER_UPDATE = "ADMIN_USER_UPDATE",
  ADMIN_USER_DELETE = "ADMIN_USER_DELETE",
  ADMIN_USER_BRANCH_ASSIGN = "ADMIN_USER_BRANCH_ASSIGN",
  ADMIN_USER_UNLOCK = "ADMIN_USER_UNLOCK",
  BRANCH_ADMIN_ASSIGN = "BRANCH_ADMIN_ASSIGN",
  ROLE_CREATE = "ROLE_CREATE",
  ROLE_UPDATE = "ROLE_UPDATE",
  ROLE_DELETE = "ROLE_DELETE",
  CHECKBOOK_APPROVE = "CHECKBOOK_APPROVE",
  REGISTRATION_APPROVE = "REGISTRATION_APPROVE",
  ADMIN_REGISTRATION_CREATE = "ADMIN_REGISTRATION_CREATE",
  TRANSACTION_CREATE = "TRANSACTION_CREATE",
  WALLET_TIER_CREATE = "WALLET_TIER_CREATE",
  WALLET_TIER_UPDATE = "WALLET_TIER_UPDATE",
  WALLET_TIER_DELETE = "WALLET_TIER_DELETE",
  KYC_VERIFY = "KYC_VERIFY",
  APP_SCREEN_CREATE = "APP_SCREEN_CREATE",
  APP_SCREEN_DELETE = "APP_SCREEN_DELETE",
  WORKFLOW_CREATE = "WORKFLOW_CREATE",
  WORKFLOW_DELETE = "WORKFLOW_DELETE",
  WORKFLOW_STEP_CREATE = "WORKFLOW_STEP_CREATE",
  WORKFLOW_STEP_UPDATE = "WORKFLOW_STEP_UPDATE",
  WORKFLOW_STEP_DELETE = "WORKFLOW_STEP_DELETE",
  FORM_CREATE = "FORM_CREATE",
  FORM_DELETE = "FORM_DELETE",
  TRANSLATION_CREATE = "TRANSLATION_CREATE",
  TRANSLATION_UPDATE = "TRANSLATION_UPDATE",
  TRANSLATION_DELETE = "TRANSLATION_DELETE",
  CARDLESS_WITHDRAWAL_APPROVE = "CARDLESS_WITHDRAWAL_APPROVE",
  SYSTEM_SETTINGS_UPDATE = "SYSTEM_SETTINGS_UPDATE",
  EXCHANGE_RATE_CREATE = "EXCHANGE_RATE_CREATE",
  EXCHANGE_RATE_UPDATE = "EXCHANGE_RATE_UPDATE",
  EXCHANGE_RATE_DELETE = "EXCHANGE_RATE_DELETE",
  EXTERNAL_BANK_CREATE = "EXTERNAL_BANK_CREATE",
  EXTERNAL_BANK_UPDATE = "EXTERNAL_BANK_UPDATE",
  EXTERNAL_BANK_DELETE = "EXTERNAL_BANK_DELETE",
  DATABASE_MIGRATION = "DATABASE_MIGRATION",
  BACKUP_RESTORE = "BACKUP_RESTORE",
  APP_SCREEN_UPDATE = "APP_SCREEN_UPDATE",
  WORKFLOW_UPDATE = "WORKFLOW_UPDATE",
  FORM_UPDATE = "FORM_UPDATE",
  MOBILE_USER_BLOCK = "MOBILE_USER_BLOCK",
  MOBILE_USER_UNBLOCK = "MOBILE_USER_UNBLOCK",
  MOBILE_USER_DELETE = "MOBILE_USER_DELETE",
  MOBILE_USER_DEREGISTER = "MOBILE_USER_DEREGISTER",
  MOBILE_USER_REACTIVATE = "MOBILE_USER_REACTIVATE",
  MOBILE_USER_ACCOUNT_LINK = "MOBILE_USER_ACCOUNT_LINK",
  MOBILE_USER_ACCOUNT_UNLINK = "MOBILE_USER_ACCOUNT_UNLINK",
  MOBILE_USER_ACCOUNT_SET_PRIMARY = "MOBILE_USER_ACCOUNT_SET_PRIMARY",
  DEVICE_APPROVE = "DEVICE_APPROVE",
  DEVICE_REVOKE = "DEVICE_REVOKE",
  DEVICE_DELETE = "DEVICE_DELETE",
  BENEFICIARY_CREATE = "BENEFICIARY_CREATE",
  BENEFICIARY_UPDATE = "BENEFICIARY_UPDATE",
  BENEFICIARY_DELETE = "BENEFICIARY_DELETE",
  BENEFICIARY_TOGGLE_STATUS = "BENEFICIARY_TOGGLE_STATUS",
  CHECKBOOK_REQUEST_UPDATE = "CHECKBOOK_REQUEST_UPDATE",
  MOBILE_USER_CREATE = "MOBILE_USER_CREATE",
  MOBILE_USER_UPDATE = "MOBILE_USER_UPDATE",
  MOBILE_USER_ACCOUNT_FREEZE = "MOBILE_USER_ACCOUNT_FREEZE",
  MOBILE_USER_ACCOUNT_UNFREEZE = "MOBILE_USER_ACCOUNT_UNFREEZE",
  MOBILE_USER_PROFILE_CREATE = "MOBILE_USER_PROFILE_CREATE",
  MOBILE_USER_PROFILE_UPDATE = "MOBILE_USER_PROFILE_UPDATE",
  MOBILE_USER_PROFILE_DELETE = "MOBILE_USER_PROFILE_DELETE",
  MOBILE_USER_PASSWORD_RESET = "MOBILE_USER_PASSWORD_RESET",
  BILLER_CREATE = "BILLER_CREATE",
  BILLER_UPDATE = "BILLER_UPDATE",
  BILLER_DELETE = "BILLER_DELETE",
  BULK_OPERATION = "BULK_OPERATION",
  THIRD_PARTY_UPDATE = "THIRD_PARTY_UPDATE",
  SUPPORT_TICKET_CLOSE = "SUPPORT_TICKET_CLOSE",
  ACCOUNT_CATEGORY_CREATE = "ACCOUNT_CATEGORY_CREATE",
  ACCOUNT_CATEGORY_UPDATE = "ACCOUNT_CATEGORY_UPDATE",
  ACCOUNT_CATEGORY_DELETE = "ACCOUNT_CATEGORY_DELETE",
  TRANSACTION_TYPE_LIMIT_UPDATE = "TRANSACTION_TYPE_LIMIT_UPDATE",
  NOTIFICATION_CHANNEL_CONFIG_UPDATE = "NOTIFICATION_CHANNEL_CONFIG_UPDATE",
  APPROVAL_CONFIG_UPDATE = "APPROVAL_CONFIG_UPDATE",
  MERCHANT_CREATE = "MERCHANT_CREATE",
  MERCHANT_UPDATE = "MERCHANT_UPDATE",
  MERCHANT_DELETE = "MERCHANT_DELETE",
  MERCHANT_KYC_VERIFY = "MERCHANT_KYC_VERIFY",
  CONTACT_INFORMATION_UPDATE = "CONTACT_INFORMATION_UPDATE",
  THIRD_PARTY_USER_CREATE = "THIRD_PARTY_USER_CREATE",
  THIRD_PARTY_USER_UPDATE = "THIRD_PARTY_USER_UPDATE",
  THIRD_PARTY_USER_DEACTIVATE = "THIRD_PARTY_USER_DEACTIVATE",
  THIRD_PARTY_USER_BLOCK = "THIRD_PARTY_USER_BLOCK",
  THIRD_PARTY_USER_DEREGISTER = "THIRD_PARTY_USER_DEREGISTER",
  THIRD_PARTY_USER_REACTIVATE = "THIRD_PARTY_USER_REACTIVATE",
  THIRD_PARTY_MERCHANT_CREATE = "THIRD_PARTY_MERCHANT_CREATE",
  THIRD_PARTY_MERCHANT_UPDATE = "THIRD_PARTY_MERCHANT_UPDATE",
  THIRD_PARTY_MERCHANT_DELETE = "THIRD_PARTY_MERCHANT_DELETE",
  THIRD_PARTY_MERCHANT_USER_ASSIGN = "THIRD_PARTY_MERCHANT_USER_ASSIGN",
  THIRD_PARTY_MERCHANT_USER_REMOVE = "THIRD_PARTY_MERCHANT_USER_REMOVE",
  THIRD_PARTY_FOREX_CREATE = "THIRD_PARTY_FOREX_CREATE",
  THIRD_PARTY_FOREX_UPDATE = "THIRD_PARTY_FOREX_UPDATE",
  THIRD_PARTY_FOREX_DELETE = "THIRD_PARTY_FOREX_DELETE",
  THIRD_PARTY_ADMIN_USER_CREATE = "THIRD_PARTY_ADMIN_USER_CREATE",
  THIRD_PARTY_USER_PASSWORD_RESET = "THIRD_PARTY_USER_PASSWORD_RESET",
}

export enum ApprovalVoteAction {
  APPROVE = "APPROVE",
  REJECT = "REJECT",
}

export interface ApprovalConfig {
  _id?: import("mongodb").ObjectId;
  type: ApprovalRequestType;
  requiredLevels: number;
  expiryHours: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface ApprovalVote {
  _id: import("mongodb").ObjectId;
  approverId: string;
  approver: { name: string | null; email: string };
  level: number;
  action: ApprovalVoteAction;
  note: string | null;
  createdAt: Date;
}

export interface ApprovalRequestHistoryEntry {
  _id: import("mongodb").ObjectId;
  fromStatus: ApprovalRequestStatus;
  toStatus: ApprovalRequestStatus;
  actorId: string;
  action?: ApprovalVoteAction;
  level?: number;
  reason: string | null;
  createdAt: Date;
}

export interface ApprovalRequest {
  _id: import("mongodb").ObjectId;
  type: ApprovalRequestType;
  status: ApprovalRequestStatus;
  targetEntityType: string | null;
  targetEntityId: string | null;
  payload: unknown;
  payloadHash: string;

  requestedById: string;
  requestedBy: { name: string | null; email: string };
  requestedAt: Date;

  currentLevel: number;
  requiredLevels: number;

  expiresAt: Date;

  votes: ApprovalVote[];
  history: ApprovalRequestHistoryEntry[];

  executedAt: Date | null;
  executionResult: unknown | null;
  executionError: string | null;

  createdAt: Date;
  updatedAt: Date;
}

export interface CreateApprovalRequestInput {
  type: ApprovalRequestType;
  targetEntityType?: string | null;
  targetEntityId?: string | null;
  payload: unknown;
  requestedById: string;
  requestedBy: { name: string | null; email: string };
}

export interface CastVoteInput {
  approvalRequestId: string;
  approverId: string;
  approver: { name: string | null; email: string };
  level: number;
  action: ApprovalVoteAction;
  note?: string | null;
}

export interface EntityLockKey {
  entityType: string;
  entityId: string;
}

export interface LockMetadata {
  requestId: string;
  type: ApprovalRequestType;
  currentLevel: number;
  requiredLevels: number;
  requestedBy: { name: string | null; email: string };
  payloadHash: string;
  status: "PENDING";
  lockedAt: string;   // ISO 8601 — when the lock was acquired
  expiresAt: string;  // ISO 8601 — when the approval request expires
}

export interface ApprovalStats {
  pendingMyApprovalCount: number;
  myRequestsPendingCount: number;
  approvedTodayCount: number;
  rejectedTodayCount: number;
}

export interface ApprovalRequestConnection {
  requests: ApprovalRequest[];
  total: number;
  limit: number;
  offset: number;
}

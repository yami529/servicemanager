/**
 * Multi-Approval System — Public API
 *
 * Re-exports all public-facing functions and types.
 */

// Types
export {
  ApprovalRequestStatus,
  ApprovalRequestType,
  ApprovalVoteAction,
  type ApprovalRequest,
  type ApprovalConfig,
  type ApprovalVote,
  type ApprovalRequestHistoryEntry,
  type CreateApprovalRequestInput,
  type CastVoteInput,
  type EntityLockKey,
  type ApprovalStats,
  type ApprovalRequestConnection,
} from "./types";

// Config
export {
  getApprovalConfig,
  getAllApprovalConfigs,
  updateApprovalConfig,
  invalidateConfigCache,
  seedApprovalConfigs,
} from "./config";

// MongoDB Store
export {
  ensureApprovalIndexes,
  findApprovalRequestById,
  findApprovalRequests,
  findPendingApprovalRequests,
  findExpiredApprovalRequests,
  findPendingRequestByEntity,
  findPendingRequestsByEntities,
  getApprovalStats,
  updateApprovalConfigInDb,
  findApprovalConfig,
  findAllApprovalConfigs,
} from "./mongo-store";

// Redis Lock
export {
  checkEntityLock,
  getEntityLockMetadata,
  batchCheckEntityLocks,
  setEntityLock,
  updateEntityLockLevel,
  releaseEntityLock,
  setGlobalLock,
  releaseGlobalLock,
  incrementPendingCount,
  decrementPendingCount,
  incrementAwaitingCount,
  decrementAwaitingCount,
  getUserApprovalStats,
  releaseAllLocksForRequest,
  rebuildLocksFromPendingRequests,
} from "./redis-lock";

// Validators
export {
  ApprovalValidationError,
  validateCanCreateRequest,
  validateCanVote,
  validateVoteLevel,
  validateCanCancel,
  isFullyApprovedAfterVote,
  getNextLevel,
  isRejected,
  isPending,
  isExpired,
} from "./validators";

// Dispatcher
export {
  registerDispatcher,
  executeApprovalRequest,
  hasDispatcher,
} from "./dispatcher";

// Guard
export {
  withApprovalGuard,
  checkEntityPendingApproval,
} from "./guard";

// Lock Check
export {
  checkEntityApprovalLock,
  assertEntityNotLocked,
  type LockCheckResult,
} from "./check-lock";

// Service
export {
  createRequest,
  approveRequest,
  rejectRequest,
  cancelRequest,
  expireRequests,
  type CreateRequestParams,
  type ApproveRequestParams,
  type RejectRequestParams,
  type CancelRequestParams,
} from "./service";

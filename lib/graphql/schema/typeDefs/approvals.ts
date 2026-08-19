import { ApprovalRequestType } from "@/lib/approval/types";

// Derived at module load — TypeScript enum is the single source of truth.
// Add/remove values only in lib/approval/types.ts; this stays in sync automatically.
const approvalRequestTypeValues = Object.values(ApprovalRequestType)
  .map((v) => `    ${v}`)
  .join("\n");

export const approvalsTypeDefs = `#graphql
  # ============================================
  # Enums
  # ============================================

  enum ApprovalRequestStatus {
    PENDING
    FULLY_APPROVED
    REJECTED
    EXPIRED
    CANCELLED
    FAILED
  }

  enum ApprovalRequestType {
${approvalRequestTypeValues}
  }

  enum ApprovalVoteAction {
    APPROVE
    REJECT
  }

  # ============================================
  # Types
  # ============================================

  type ApprovalConfig {
    id: ID!
    type: ApprovalRequestType!
    requiredLevels: Int!
    expiryHours: Int!
    isActive: Boolean!
    createdAt: DateTime!
    updatedAt: DateTime!
  }

  type ApprovalRequestUser {
    name: String
    email: String!
  }

  type ApprovalVote {
    id: ID!
    approverId: ID!
    approver: ApprovalRequestUser!
    level: Int!
    action: ApprovalVoteAction!
    note: String
    createdAt: DateTime!
  }

  type ApprovalRequestHistoryEntry {
    id: ID!
    fromStatus: ApprovalRequestStatus!
    toStatus: ApprovalRequestStatus!
    actorId: ID!
    action: ApprovalVoteAction
    level: Int
    reason: String
    createdAt: DateTime!
  }

  type ApprovalRequest {
    id: ID!
    type: ApprovalRequestType!
    status: ApprovalRequestStatus!
    targetEntityType: String
    targetEntityId: String
    payload: JSON!
    payloadHash: String!

    requestedById: ID!
    requestedBy: ApprovalRequestUser!
    requestedAt: DateTime!

    currentLevel: Int!
    requiredLevels: Int!

    expiresAt: DateTime!
    executedAt: DateTime
    executionResult: JSON
    executionError: String

    votes: [ApprovalVote!]!
    history: [ApprovalRequestHistoryEntry!]!

    createdAt: DateTime!
    updatedAt: DateTime!
  }

  type ApprovalRequestConnection {
    requests: [ApprovalRequest!]!
    total: Int!
    limit: Int!
    offset: Int!
  }

  type ApprovalStats {
    pendingMyApprovalCount: Int!
    myRequestsPendingCount: Int!
    approvedTodayCount: Int!
    rejectedTodayCount: Int!
  }

  type EntityLock {
    requestId: ID!
    type: String!
    status: String!
    currentLevel: Int!
    requiredLevels: Int!
    payloadHash: String!
    requestedBy: ApprovalRequestUser!
    lockedAt: String!
    expiresAt: String!
  }

  type EntityLockEvent {
    entityId: ID!
    lock: EntityLock
  }

  # ============================================
  # Queries
  # ============================================

  extend type Query {
    approvalRequests(
      status: ApprovalRequestStatus
      type: ApprovalRequestType
      limit: Int
      offset: Int
    ): ApprovalRequestConnection! @auth(type: ADMIN, resource: "approval_requests", action: "read")

    approvalRequest(id: ID!): ApprovalRequest @auth(type: ADMIN, resource: "approval_requests", action: "read")

    myPendingApprovals: [ApprovalRequest!]! @auth(type: ADMIN, resource: "approval_requests", action: "approve")

    myApprovalRequests: [ApprovalRequest!]! @auth(type: ADMIN, resource: "approval_requests", action: "read")

    approvalStats: ApprovalStats! @auth(type: ADMIN, resource: "approval_requests", action: "read")

    entityPendingApproval(
      entityType: String!
      entityId: String!
    ): ApprovalRequest @auth(type: ADMIN, resource: "approval_requests", action: "read")

    approvalConfig(type: ApprovalRequestType!): ApprovalConfig! @auth(type: ADMIN, resource: "approval_config", action: "read")

    approvalConfigs: [ApprovalConfig!]! @auth(type: ADMIN, resource: "approval_config", action: "read")
  }

  # ============================================
  # Mutations
  # ============================================

  extend type Mutation {
    createApprovalRequest(
      type: ApprovalRequestType!
      targetEntityType: String
      targetEntityId: String
      payload: JSON!
    ): ApprovalRequest! @auth(type: ADMIN, resource: "approval_requests", action: "read")

    approveRequest(id: ID!, note: String): ApprovalRequest! @auth(type: ADMIN, resource: "approval_requests", action: "approve")

    rejectApprovalRequest(id: ID!, reason: String!): ApprovalRequest! @auth(type: ADMIN, resource: "approval_requests", action: "approve")

    cancelApprovalRequest(id: ID!): ApprovalRequest! @auth(type: ADMIN, resource: "approval_requests", action: "cancel")

    updateApprovalConfig(
      type: ApprovalRequestType!
      requiredLevels: Int
      expiryHours: Int
      isActive: Boolean
    ): ApprovalConfig! @auth(type: ADMIN, resource: "approval_config", action: "update")
  }

  # ============================================
  # Subscriptions
  # ============================================

  extend type Subscription {
    approvalRequestUpdated: ApprovalRequest! @auth(type: ADMIN, resource: "approval_requests", action: "read")
    myApprovalStatsUpdated: ApprovalStats! @auth(type: ADMIN, resource: "approval_requests", action: "read")
    entityApprovalUpdated(entityType: String!, entityId: String!): ApprovalRequest @auth(type: ADMIN, resource: "approval_requests", action: "read")
    entityTypeLocksUpdated(entityType: String!): EntityLockEvent! @auth(type: ADMIN, resource: "approval_requests", action: "read")
  }
`;

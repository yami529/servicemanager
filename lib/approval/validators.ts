/**
 * Multi-Approval System — Validators
 *
 * Business logic validation for approval requests.
 * All rules are enforced here before any state mutation.
 */

import { GraphQLError } from "graphql";
import {
  ApprovalRequestStatus,
  ApprovalVoteAction,
  type ApprovalRequest,
  type ApprovalConfig,
} from "./types";

export class ApprovalValidationError extends GraphQLError {
  constructor(message: string) {
    super(message, { extensions: { code: "BAD_USER_INPUT" } });
  }
}

/**
 * Validate that a user can create an approval request.
 */
export function validateCanCreateRequest(
  config: ApprovalConfig,
  userHasPermission: boolean
): void {
  if (!config.isActive) {
    throw new ApprovalValidationError(
      `Approval system is disabled for ${config.type}`
    );
  }

  if (!userHasPermission) {
    throw new ApprovalValidationError(
      "You do not have permission to create this approval request"
    );
  }
}

/**
 * Validate that a user can cast a vote on an approval request.
 */
export function validateCanVote(
  request: ApprovalRequest,
  approverId: string,
  approverHasPermission: boolean
): void {
  // 1. Request must be pending
  if (request.status !== ApprovalRequestStatus.PENDING) {
    throw new ApprovalValidationError(
      `This request has already been ${request.status.toLowerCase()}`
    );
  }

  // 2. Approver must have permission
  if (!approverHasPermission) {
    throw new ApprovalValidationError(
      "You do not have permission to approve requests"
    );
  }

  // 3. Maker cannot approve their own request
  if (request.requestedById === approverId) {
    throw new ApprovalValidationError(
      "You cannot approve your own request"
    );
  }

  // 4. Approver cannot vote twice on the same request
  const existingVote = request.votes.find((v) => v.approverId === approverId);
  if (existingVote) {
    throw new ApprovalValidationError(
      "You have already voted on this request"
    );
  }

  // 5. Request must not be expired
  if (new Date() > request.expiresAt) {
    throw new ApprovalValidationError(
      "This request has expired"
    );
  }
}

/**
 * Validate that a vote is at the correct next level.
 */
export function validateVoteLevel(
  request: ApprovalRequest,
  proposedLevel: number
): void {
  const expectedLevel = request.currentLevel + 1;

  if (proposedLevel !== expectedLevel) {
    throw new ApprovalValidationError(
      `This request is awaiting level ${expectedLevel} approval, not level ${proposedLevel}`
    );
  }

  if (proposedLevel > request.requiredLevels) {
    throw new ApprovalValidationError(
      `This request only requires ${request.requiredLevels} approval levels`
    );
  }
}

/**
 * Validate that a user can cancel an approval request.
 */
export function validateCanCancel(
  request: ApprovalRequest,
  userId: string
): void {
  if (request.status !== ApprovalRequestStatus.PENDING) {
    throw new ApprovalValidationError(
      "Only pending requests can be cancelled"
    );
  }

  if (request.requestedById !== userId) {
    throw new ApprovalValidationError(
      "Only the request creator can cancel this request"
    );
  }
}

/**
 * Determine if casting an APPROVE vote will fully approve the request.
 */
export function isFullyApprovedAfterVote(request: ApprovalRequest): boolean {
  return request.currentLevel >= request.requiredLevels;
}

/**
 * Determine the next approval level for a request.
 */
export function getNextLevel(request: ApprovalRequest): number {
  return request.currentLevel + 1;
}

/**
 * Check if a request has been rejected.
 */
export function isRejected(request: ApprovalRequest): boolean {
  return request.status === ApprovalRequestStatus.REJECTED;
}

/**
 * Check if a request is pending.
 */
export function isPending(request: ApprovalRequest): boolean {
  return request.status === ApprovalRequestStatus.PENDING;
}

/**
 * Check if a request is expired.
 */
export function isExpired(request: ApprovalRequest): boolean {
  return (
    request.status === ApprovalRequestStatus.PENDING &&
    new Date() > request.expiresAt
  );
}

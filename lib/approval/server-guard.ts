/**
 * Multi-Approval System — Server-Side Guard
 *
 * Helper for Next.js Server Actions and API routes.
 * Checks if approval is required and creates an approval request instead of executing.
 * Lock creation, Redis pub/sub, and audit logging are handled centrally by createRequest.
 */

import { getApprovalConfig } from "./config";
import { createRequest } from "./service";
import { ApprovalRequestType } from "./types";

export interface ApprovalCheckResult {
  approvalRequired: boolean;
  approvalRequest?: any;
  message?: string;
}

/**
 * Check if an action requires approval, and if so, create an approval request.
 * Call this at the start of a Server Action or API route.
 */
export async function checkApprovalRequired(
  type: ApprovalRequestType,
  payload: unknown,
  requestedById: string,
  requestedByName: string | null,
  requestedByEmail: string,
  targetEntityType?: string,
  targetEntityId?: string
): Promise<ApprovalCheckResult> {
  const config = await getApprovalConfig(type);

  if (!config.isActive) {
    return { approvalRequired: false };
  }

  const request = await createRequest({
    type,
    targetEntityType: targetEntityType ?? null,
    targetEntityId: targetEntityId ?? null,
    payload,
    requestedById,
    requestedBy: {
      name: requestedByName,
      email: requestedByEmail,
    },
    userHasPermission: true,
  });

  return {
    approvalRequired: true,
    approvalRequest: request,
    message: `This action requires ${config.requiredLevels} approval level(s) and has been submitted for review. It will expire in ${config.expiryHours} hours.`,
  };
}

/**
 * Multi-Approval System — Guard Wrapper
 *
 * Higher-order function that wraps existing GraphQL mutations.
 * Instead of executing the mutation directly, it creates an approval request
 * via the centralized createRequest service (which handles locking and pub/sub).
 *
 * Usage:
 *   createAdminUser: withApprovalGuard(
 *     ApprovalRequestType.ADMIN_USER_CREATE,
 *     (args) => null, // no entity lock for create
 *     async (args) => prisma.adminWebUser.create({ data: args.input })
 *   )
 */

import { getApprovalConfig } from "./config";
import { createRequest } from "./service";
import { findPendingRequestByEntity } from "./mongo-store";
import {
  ApprovalRequestType,
  type EntityLockKey,
  type ApprovalRequest,
} from "./types";

/**
 * Wrap a mutation so it creates an approval request instead of executing directly.
 *
 * @param type           The approval request type
 * @param getEntityKey   Function to extract entity type/id from args (null for global actions)
 * @param execute        The actual execution function (called after full approval)
 */
export function withApprovalGuard<TArgs, TResult>(
  type: ApprovalRequestType,
  getEntityKey: (args: TArgs) => EntityLockKey | null,
  execute: (args: TArgs) => Promise<TResult>
) {
  return async (
    args: TArgs,
    context: { adminUserId?: string; adminUser?: { name?: string | null; email?: string } }
  ): Promise<ApprovalRequest | TResult> => {
    const userId = context.adminUserId;
    if (!userId) {
      throw new Error("Authentication required");
    }

    const config = await getApprovalConfig(type);

    // Approval disabled for this type — execute the mutation directly
    if (!config.isActive) {
      return execute(args);
    }

    const entityKey = getEntityKey(args);

    // Delegate to the centralized service: creates MongoDB doc, acquires Redis lock,
    // publishes both APPROVAL_REQUEST_UPDATED and ENTITY_TYPE_LOCKS_UPDATED.
    return createRequest({
      type,
      targetEntityType: entityKey?.entityType ?? null,
      targetEntityId: entityKey?.entityId ?? null,
      payload: args,
      requestedById: userId,
      requestedBy: {
        name: context.adminUser?.name ?? null,
        email: context.adminUser?.email ?? "",
      },
      userHasPermission: true,
    });
  };
}

/**
 * Check if an entity is locked without creating a request.
 * Used by UI to show pending indicators.
 */
export async function checkEntityPendingApproval(
  entityType: string,
  entityId: string
): Promise<ApprovalRequest | null> {
  return findPendingRequestByEntity(entityType, entityId);
}

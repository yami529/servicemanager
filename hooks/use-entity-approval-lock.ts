"use client";

import { gql, useQuery, useSubscription } from "@apollo/client";

export const ENTITY_PENDING_APPROVAL_QUERY = gql`
  query EntityPendingApproval($entityType: String!, $entityId: String!) {
    entityPendingApproval(entityType: $entityType, entityId: $entityId) {
      id
      type
      status
      currentLevel
      requiredLevels
      requestedBy {
        name
        email
      }
    }
  }
`;

const ENTITY_APPROVAL_UPDATED_SUBSCRIPTION = gql`
  subscription EntityApprovalUpdated($entityType: String!, $entityId: String!) {
    entityApprovalUpdated(entityType: $entityType, entityId: $entityId) {
      id
      type
      status
      currentLevel
      requiredLevels
      requestedBy {
        name
        email
      }
    }
  }
`;

interface ApprovalRequest {
  id: string;
  type: string;
  status: string;
  currentLevel: number;
  requiredLevels: number;
  requestedBy: {
    name: string | null;
    email: string;
  };
}

interface UseEntityApprovalLockResult {
  isPending: boolean;
  request: ApprovalRequest | null;
  loading: boolean;
}

/**
 * Hook to check if an entity has a pending approval request.
 * Used by UI components to show badges, disable actions, or replace controls.
 */
export function useEntityApprovalLock(
  entityType: string | undefined,
  entityId: string | number | undefined
): UseEntityApprovalLockResult {
  const skip = !entityType || !entityId;

  const { data, loading, refetch } = useQuery(ENTITY_PENDING_APPROVAL_QUERY, {
    variables: { entityType: entityType ?? "", entityId: String(entityId ?? "") },
    skip,
    fetchPolicy: "cache-first",
    pollInterval: 10000, // Fallback polling every 10 seconds
  });

  // Subscribe to real-time updates for this specific entity
  useSubscription(ENTITY_APPROVAL_UPDATED_SUBSCRIPTION, {
    variables: { entityType: entityType ?? "", entityId: String(entityId ?? "") },
    skip,
    onData: () => {
      refetch();
    },
  });

  const request = data?.entityPendingApproval ?? null;
  const isPending = request?.status === "PENDING";

  return { isPending, request, loading };
}

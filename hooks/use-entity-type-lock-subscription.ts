"use client";

import { gql, useSubscription, useApolloClient } from "@apollo/client";

const ENTITY_TYPE_LOCKS_UPDATED = gql`
  subscription EntityTypeLocksUpdated($entityType: String!) {
    entityTypeLocksUpdated(entityType: $entityType) {
      entityId
      lock {
        requestId
        type
        currentLevel
        requiredLevels
        requestedBy { name email }
      }
    }
  }
`;

/**
 * Subscribes to lock events for an entity type and writes the new lock state
 * directly into the Apollo cache — no refetch, no server round-trip.
 *
 * Apollo automatically re-renders every component that reads the modified
 * cache entry, so all N rows update simultaneously when any lock changes.
 *
 * @param entityType  The approval entity type string (e.g. "AccountCategory")
 * @param typename    The GraphQL __typename of the table rows (e.g. "AccountCategory")
 */
export function useEntityTypeLockSubscription(
  entityType: string,
  typename: string,
) {
  const client = useApolloClient();

  useSubscription(ENTITY_TYPE_LOCKS_UPDATED, {
    variables: { entityType },
    onData: ({ data }) => {
      const event = data.data?.entityTypeLocksUpdated;
      if (!event) return;

      const cacheId = client.cache.identify({ __typename: typename, id: event.entityId });
      if (!cacheId) return;

      client.cache.modify({
        id: cacheId,
        fields: {
          approvalLock: () =>
            event.lock ? { ...event.lock, __typename: "EntityLock" } : null,
        },
        broadcast: true,
      });
    },
  });
}

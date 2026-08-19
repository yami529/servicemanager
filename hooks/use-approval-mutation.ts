"use client";

import { useMutation, useApolloClient } from "@apollo/client";
import type { DocumentNode, MutationHookOptions, MutationFunctionOptions } from "@apollo/client";
import type { ApolloError } from "@apollo/client";
import { useRef, useCallback } from "react";
import { toast } from "sonner";
import { useI18n } from "@/components/providers/i18n-provider";
import { handleApprovalError } from "@/lib/approval/handle-approval-error";
import { ENTITY_PENDING_APPROVAL_QUERY } from "@/hooks/use-entity-approval-lock";

export interface UseApprovalMutationOptions<TData = any, TVariables = any>
  extends Omit<MutationHookOptions<TData, TVariables>, "onCompleted" | "onError"> {
  /**
   * Check if the mutation returned real data (not null from an approval-required
   * response). When a resolver throws APPROVAL_REQUIRED, Apollo still calls
   * onCompleted with `{ mutationField: null }` because errorPolicy is "all".
   *
   * Example: `(data) => !!data?.createWorkflowStep`
   */
  checkSuccess?: (data: TData) => boolean;
  /** Toast message on actual success. Set to `false` to disable.
   *  Can be a translation key — the hook calls translate() automatically. */
  successMessage?: string | false;
  /** Called when the mutation actually succeeds (checkSuccess returned true). */
  onSuccess?: (data: TData) => void;
  /** Called when approval is required. */
  onApprovalRequired?: (message: string) => void;
  /** Called when entity is locked. */
  onEntityLocked?: (message: string) => void;
  /** Called on any other error (validation, not found, server crash, etc.). */
  onError?: (message: string) => void;
  /**
   * Entity type for the target of this mutation (e.g. "Beneficiary", "Role").
   * When provided together with getEntityId, the hook refetches the entity's
   * pending approval state immediately when APPROVAL_REQUIRED is returned,
   * so the lock badge appears without waiting for the subscription or poll.
   */
  entityType?: string;
  /**
   * Extract the entity ID from the mutation variables.
   * Example: `(vars) => String(vars.id)` or `(vars) => vars.input.id`
   */
  getEntityId?: (variables: TVariables) => string;
}

function defaultCheckSuccess<TData>(data: TData): boolean {
  if (data == null) return false;
  return Object.values(data as any).some((v) => v != null);
}

/**
 * Apollo useMutation wrapper with standard approval-aware error handling.
 *
 * Automatically handles the four approval outcomes:
 *   1. Actual success          → toast.success + onSuccess
 *   2. APPROVAL_REQUIRED       → toast.info + onApprovalRequired + immediate lock badge refresh
 *   3. ENTITY_LOCKED           → toast.warning + onEntityLocked
 *   4. Any other error         → toast.error + onError
 *
 * Also guards onCompleted so that side-effects (close dialog, refetch,
 * navigate) only run when there is real data, not when the field is null
 * because approval is required.
 *
 * successMessage is automatically translated via useI18n().
 *
 * Usage:
 *   const [toggleStatus] = useApprovalMutation(TOGGLE_STATUS, {
 *     entityType: "Beneficiary",
 *     getEntityId: (vars) => String(vars.id),
 *     checkSuccess: (data) => !!data?.toggleBeneficiaryStatus,
 *     successMessage: "common.messages.updatedSuccessfully",
 *     onSuccess: () => refetch(),
 *     onApprovalRequired: () => refetch(),
 *   });
 */
export function useApprovalMutation<TData = any, TVariables = any>(
  mutation: DocumentNode,
  options: UseApprovalMutationOptions<TData, TVariables> = {}
) {
  const {
    checkSuccess,
    successMessage,
    onSuccess,
    onApprovalRequired,
    onEntityLocked,
    onError: userOnError,
    entityType,
    getEntityId,
    ...apolloOptions
  } = options;

  const { translate } = useI18n();
  const client = useApolloClient();
  const lastVariablesRef = useRef<TVariables | null>(null);

  function t(key: string | false | undefined): string | false {
    if (key === false) return false;
    if (!key) return "";
    return translate(key);
  }

  const [mutate, result] = useMutation<TData, TVariables>(mutation, {
    ...apolloOptions,
    onCompleted: (data) => {
      const isSuccess = checkSuccess ? checkSuccess(data) : defaultCheckSuccess(data);

      if (isSuccess) {
        const msg = t(successMessage);
        if (msg) {
          toast.success(msg);
        }
        onSuccess?.(data);
      }
    },
    onError: (error) => {
      const approvalResult = handleApprovalError(error as ApolloError, { silent: true });

      if (approvalResult.isApprovalRequired) {
        // Immediately refetch entity lock state so the badge appears without waiting for subscription/poll
        if (entityType && getEntityId && lastVariablesRef.current) {
          const entityId = getEntityId(lastVariablesRef.current);
          void client.query({
            query: ENTITY_PENDING_APPROVAL_QUERY,
            variables: { entityType, entityId },
            fetchPolicy: "network-only",
          });
        }
        const msg = t("common.messages.approvalRequired") || approvalResult.message;
        toast.info(msg);
        onApprovalRequired?.(msg);
      } else if (approvalResult.isEntityLocked) {
        const msg = t("common.messages.entityLocked") || approvalResult.message;
        toast.warning(msg);
        onEntityLocked?.(msg);
      } else if (approvalResult.message) {
        toast.error(approvalResult.message);
        userOnError?.(approvalResult.message);
      }
    },
  });

  // Wrap mutate to capture the variables used, so onError can derive the entity ID
  const wrappedMutate = useCallback(
    (mutateOptions?: MutationFunctionOptions<TData, TVariables>) => {
      if (mutateOptions?.variables) {
        lastVariablesRef.current = mutateOptions.variables;
      }
      return mutate(mutateOptions);
    },
    [mutate]
  );

  return [wrappedMutate, result] as const;
}

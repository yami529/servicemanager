"use client";

import { gql, useMutation } from "@apollo/client";
import { toast } from "sonner";
import { useI18n } from "@/components/providers/i18n-provider";

const APPROVE_REQUEST_MUTATION = gql`
  mutation ApproveRequest($id: ID!, $note: String) {
    approveRequest(id: $id, note: $note) {
      id
      status
      currentLevel
      requiredLevels
    }
  }
`;

const REJECT_REQUEST_MUTATION = gql`
  mutation RejectApprovalRequest($id: ID!, $reason: String!) {
    rejectApprovalRequest(id: $id, reason: $reason) {
      id
      status
      currentLevel
      requiredLevels
    }
  }
`;

const CANCEL_REQUEST_MUTATION = gql`
  mutation CancelApprovalRequest($id: ID!) {
    cancelApprovalRequest(id: $id) {
      id
      status
    }
  }
`;

export function formatApprovalType(type: string): string {
  return type
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/\b\w/g, (l) => l.toUpperCase());
}

export interface UseApprovalActionsOptions {
  /** Optional translate function. Uses useI18n() if not provided. */
  translate?: (key: string) => string;
  /** Called after any successful action (legacy convenience). */
  onRefetch?: () => void | Promise<void>;
  /** Called after approve succeeds. */
  onApproveSuccess?: () => void | Promise<void>;
  /** Called after reject succeeds. */
  onRejectSuccess?: () => void | Promise<void>;
  /** Called after cancel succeeds. */
  onCancelSuccess?: () => void | Promise<void>;
  /** Called when any action fails. Receives the error message. */
  onError?: (message: string) => void;
  /** Whether to show toast notifications. Defaults to true. */
  showToast?: boolean;
}

export function useApprovalActions({
  translate: translateProp,
  onRefetch,
  onApproveSuccess,
  onRejectSuccess,
  onCancelSuccess,
  onError,
  showToast = true,
}: UseApprovalActionsOptions = {}) {
  const { translate: translateI18n } = useI18n();
  const translate = translateProp ?? translateI18n;

  const [approveRequest, { loading: isApproving }] = useMutation(
    APPROVE_REQUEST_MUTATION
  );
  const [rejectRequest, { loading: isRejecting }] = useMutation(
    REJECT_REQUEST_MUTATION
  );
  const [cancelRequest, { loading: isCanceling }] = useMutation(
    CANCEL_REQUEST_MUTATION
  );

  async function handleApprove(id: string, typeLabel: string, note?: string) {
    try {
      const result = await approveRequest({ variables: { id, note } });
      if (result.errors && result.errors.length > 0) {
        throw result.errors[0];
      }
      if (showToast) {
        toast.success(
          `${typeLabel} ${translate("approvals.messages.approved")}`
        );
      }
      await onRefetch?.();
      await onApproveSuccess?.();
      return true;
    } catch (error: any) {
      const msg =
        error.message ||
        `${translate("approvals.messages.failedToApprove")} ${typeLabel.toLowerCase()}`;
      if (showToast) toast.error(msg);
      onError?.(msg);
      return false;
    }
  }

  async function handleReject(id: string, typeLabel: string, reason: string) {
    try {
      const result = await rejectRequest({ variables: { id, reason } });
      if (result.errors && result.errors.length > 0) {
        throw result.errors[0];
      }
      if (showToast) {
        toast.success(
          `${typeLabel} ${translate("approvals.messages.rejected")}`
        );
      }
      await onRefetch?.();
      await onRejectSuccess?.();
      return true;
    } catch (error: any) {
      const msg =
        error.message ||
        `${translate("approvals.messages.failedToReject")} ${typeLabel.toLowerCase()}`;
      if (showToast) toast.error(msg);
      onError?.(msg);
      return false;
    }
  }

  async function handleCancel(id: string, typeLabel: string) {
    try {
      const result = await cancelRequest({ variables: { id } });
      if (result.errors && result.errors.length > 0) {
        throw result.errors[0];
      }
      if (showToast) {
        toast.success(
          `${typeLabel} ${translate("approvals.messages.cancelled")}`
        );
      }
      await onRefetch?.();
      await onCancelSuccess?.();
      return true;
    } catch (error: any) {
      const msg =
        error.message ||
        `${translate("approvals.messages.failedToCancel")} ${typeLabel.toLowerCase()}`;
      if (showToast) toast.error(msg);
      onError?.(msg);
      return false;
    }
  }

  return {
    handleApprove,
    handleReject,
    handleCancel,
    isApproving,
    isRejecting,
    isCanceling,
    isLoading: isApproving || isRejecting || isCanceling,
  };
}

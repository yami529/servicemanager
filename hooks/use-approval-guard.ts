"use client";

import { useState, useCallback } from "react";
import { gql, useQuery, useMutation } from "@apollo/client";
import { toast } from "sonner";
import { useI18n } from "@/components/providers/i18n-provider";
import type { ApprovalRequestType } from "@/lib/approval/types";

const APPROVAL_CONFIG_QUERY = gql`
  query ApprovalConfig($type: ApprovalRequestType!) {
    approvalConfig(type: $type) {
      id
      type
      requiredLevels
      expiryHours
      isActive
    }
  }
`;

const CREATE_APPROVAL_REQUEST_MUTATION = gql`
  mutation CreateApprovalRequest(
    $type: ApprovalRequestType!
    $targetEntityType: String
    $targetEntityId: String
    $payload: JSON!
  ) {
    createApprovalRequest(
      type: $type
      targetEntityType: $targetEntityType
      targetEntityId: $targetEntityId
      payload: $payload
    ) {
      id
      type
      status
      currentLevel
      requiredLevels
      expiresAt
      requestedBy {
        name
        email
      }
    }
  }
`;

interface ApprovalConfigData {
  approvalConfig: {
    id: string;
    type: string;
    requiredLevels: number;
    expiryHours: number;
    isActive: boolean;
  };
}

interface UseApprovalGuardResult {
  approvalRequired: boolean;
  requiredLevels: number;
  expiryHours: number;
  loading: boolean;
  submitForApproval: (payload: unknown, targetEntityType?: string, targetEntityId?: string) => Promise<boolean>;
  approvalDialogOpen: boolean;
  setApprovalDialogOpen: (open: boolean) => void;
  pendingPayload: unknown;
  setPendingPayload: (payload: unknown) => void;
}

export function useApprovalGuard(type: ApprovalRequestType): UseApprovalGuardResult {
  const { translate } = useI18n();
  const [approvalDialogOpen, setApprovalDialogOpen] = useState(false);
  const [pendingPayload, setPendingPayload] = useState<unknown>(null);

  const { data, loading } = useQuery<ApprovalConfigData>(APPROVAL_CONFIG_QUERY, {
    variables: { type },
    fetchPolicy: "cache-first",
  });

  const [createApprovalRequest] = useMutation(CREATE_APPROVAL_REQUEST_MUTATION);

  const config = data?.approvalConfig;
  const approvalRequired = config?.isActive ?? false;
  const requiredLevels = config?.requiredLevels ?? 1;
  const expiryHours = config?.expiryHours ?? 24;

  const submitForApproval = useCallback(
    async (payload: unknown, targetEntityType?: string, targetEntityId?: string): Promise<boolean> => {
      try {
        const result = await createApprovalRequest({
          variables: {
            type,
            targetEntityType: targetEntityType ?? null,
            targetEntityId: targetEntityId ?? null,
            payload,
          },
        });

        const request = result.data?.createApprovalRequest;
        if (request) {
          toast.success(translate("common.messages.approvalRequestSubmitted"), {
            description: `${translate("approvalLevels.dialogs.requiredLevelsLabel")}: ${request.requiredLevels}. ${translate("approvalLevels.dialogs.expiryHoursHint")}: ${Math.ceil(
              (new Date(request.expiresAt).getTime() - Date.now()) / (1000 * 60 * 60)
            )}h.`,
          });
          return true;
        }
        return false;
      } catch (err: any) {
        toast.error(err.message || translate("common.messages.approvalRequestSubmitFailed"));
        return false;
      }
    },
    [createApprovalRequest, type]
  );

  return {
    approvalRequired,
    requiredLevels,
    expiryHours,
    loading,
    submitForApproval,
    approvalDialogOpen,
    setApprovalDialogOpen,
    pendingPayload,
    setPendingPayload,
  };
}

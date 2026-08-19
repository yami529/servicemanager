"use client";

import { useEntityApprovalLock } from "@/hooks/use-entity-approval-lock";
import { useI18n } from "@/components/providers/i18n-provider";
import { getOperationKey, interpolateTemplate } from "@/lib/approval/operation-labels";
import { Badge } from "@/components/ui/badge";
import { FileCheck } from "lucide-react";

interface PendingApprovalBadgeProps {
  entityType: string;
  entityId: string;
}

export function PendingApprovalBadge({ entityType, entityId }: PendingApprovalBadgeProps) {
  const { isPending, request } = useEntityApprovalLock(entityType, entityId);
  const { translate } = useI18n();

  if (!isPending || !request) return null;

  const operationKey = getOperationKey(request.type);
  const operationLabel = translate(`approvals.guard.operations.${operationKey}`);
  const submitter = request.requestedBy?.name || request.requestedBy?.email || "Unknown";

  const badgeText = interpolateTemplate(translate("approvals.guard.pendingBadge"), {
    operation: operationLabel,
    level: String(request.currentLevel),
    total: String(request.requiredLevels),
  });

  const tooltipText = interpolateTemplate(translate("approvals.guard.pendingTooltip"), {
    submitter,
  });

  return (
    <Badge
      variant="outline"
      className="bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-400 text-xs"
      title={tooltipText}
    >
      <FileCheck className="mr-1 h-3 w-3" />
      {badgeText}
    </Badge>
  );
}

"use client";

import { Badge } from "@/components/ui/badge";
import { FileCheck } from "lucide-react";
import { useI18n } from "@/components/providers/i18n-provider";
import { getOperationKey, interpolateTemplate } from "@/lib/approval/operation-labels";

interface EntityLockData {
  requestId: string;
  type: string;
  currentLevel: number;
  requiredLevels: number;
  requestedBy: { name: string | null; email: string };
}

interface ApprovalLockBadgeProps {
  lock: EntityLockData | null | undefined;
}

/**
 * Renders the pending-approval badge from pre-fetched lock data.
 * Use this in table rows where lock state is fetched in batch at the table level.
 * For single-entity detail pages use PendingApprovalBadge instead.
 */
export function ApprovalLockBadge({ lock }: ApprovalLockBadgeProps) {
  const { translate } = useI18n();

  if (!lock) return null;

  const operationKey = getOperationKey(lock.type);
  const operationLabel = translate(`approvals.guard.operations.${operationKey}`);
  const submitter = lock.requestedBy.name || lock.requestedBy.email;

  const badgeText = interpolateTemplate(translate("approvals.guard.pendingBadge"), {
    operation: operationLabel,
    level: String(lock.currentLevel),
    total: String(lock.requiredLevels),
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

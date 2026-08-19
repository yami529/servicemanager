"use client";

import { useEntityApprovalLock } from "@/hooks/use-entity-approval-lock";
import { useI18n } from "@/components/providers/i18n-provider";
import { getOperationKey, interpolateTemplate } from "@/lib/approval/operation-labels";
import { Badge } from "@/components/ui/badge";
import { FileCheck } from "lucide-react";
import type { ReactNode } from "react";

interface ApprovalGuardProps {
  entityType: string;
  entityId: string | number | undefined;
  children: ReactNode;
  fallback?: ReactNode;
}

function usePendingBadge(request: { type: string; currentLevel: number; requiredLevels: number; requestedBy?: { name: string | null; email: string } } | null) {
  const { translate } = useI18n();
  if (!request) return { badgeText: "Pending", tooltipText: "Pending approval" };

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

  return { badgeText, tooltipText };
}

/**
 * Conditionally renders children or a pending-approval fallback.
 * When the entity has a pending approval request, the fallback is shown instead.
 */
export function ApprovalGuard({
  entityType,
  entityId,
  children,
  fallback,
}: ApprovalGuardProps) {
  const { isPending, request } = useEntityApprovalLock(entityType, entityId);
  const { badgeText, tooltipText } = usePendingBadge(request);

  if (isPending) {
    if (fallback) return <>{fallback}</>;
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

  return <>{children}</>;
}

// Minimal lock shape accepted as a pre-fetched prop (from table-level DataLoader batch).
// When provided, the internal per-entity hook is skipped entirely.
export interface PreFetchedLock {
  type: string;
  currentLevel: number;
  requiredLevels: number;
  requestedBy: { name: string | null; email: string };
}

interface ApprovalGuardedActionsProps {
  entityType: string;
  entityId: string | number | undefined;
  children: ReactNode;
  className?: string;
  /** Pass the row's approvalLock from a batch query to skip the per-row hook. */
  lock?: PreFetchedLock | null;
}

/**
 * Wraps action buttons (Edit, Delete, etc.) and replaces them with a
 * pending-approval badge when the entity is locked by an approval request.
 */
export function ApprovalGuardedActions({
  entityType,
  entityId,
  children,
  className = "flex flex-wrap justify-center gap-2",
  lock,
}: ApprovalGuardedActionsProps) {
  // When lock is explicitly passed (including null), skip the hook entirely.
  const hookResult = useEntityApprovalLock(
    lock !== undefined ? undefined : entityType,
    lock !== undefined ? undefined : entityId,
  );

  const isPending = lock !== undefined ? lock !== null : hookResult.isPending;
  const requestForBadge = lock !== undefined ? lock : hookResult.request;
  const { badgeText, tooltipText } = usePendingBadge(requestForBadge);

  if (isPending) {
    return (
      <div className="flex justify-center">
        <Badge
          variant="outline"
          className="bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-400 text-xs"
          title={tooltipText}
        >
          <FileCheck className="mr-1 h-3 w-3" />
          {badgeText}
        </Badge>
      </div>
    );
  }

  return <div className={className}>{children}</div>;
}

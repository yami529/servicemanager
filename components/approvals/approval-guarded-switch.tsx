"use client";

import { useEntityApprovalLock } from "@/hooks/use-entity-approval-lock";
import { Switch } from "@/components/ui/switch";
import { FileCheck } from "lucide-react";
import type { PreFetchedLock } from "./approval-guard";

interface ApprovalGuardedSwitchProps {
  entityType: string;
  entityId: string | number | undefined;
  checked: boolean;
  onCheckedChange: () => void;
  /** Pass the row's approvalLock from a batch query to skip the per-row hook. */
  lock?: PreFetchedLock | null;
}

/**
 * A toggle switch that is replaced by a "Locked" indicator
 * when the entity has a pending approval request.
 */
export function ApprovalGuardedSwitch({
  entityType,
  entityId,
  checked,
  onCheckedChange,
  lock,
}: ApprovalGuardedSwitchProps) {
  const hookResult = useEntityApprovalLock(
    lock !== undefined ? undefined : entityType,
    lock !== undefined ? undefined : entityId,
  );

  const isPending = lock !== undefined ? lock !== null : hookResult.isPending;

  if (isPending) {
    return (
      <span className="text-xs text-amber-600 inline-flex items-center gap-1">
        <FileCheck className="h-3 w-3" />
        Locked
      </span>
    );
  }

  return <Switch checked={checked} onCheckedChange={onCheckedChange} />;
}

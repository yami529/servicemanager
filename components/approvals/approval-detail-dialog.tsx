"use client";

import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { Textarea } from "@/components/ui/textarea";
import {
  CheckCircle,
  XCircle,
  Trash2,
  Clock,
  User,
  ArrowRight,
} from "lucide-react";
import { PayloadPreview } from "./payload-preview";
import { useI18n } from "@/components/providers/i18n-provider";
import { useAuth } from "@/components/providers/auth-provider";
import { formatApprovalType } from "./approval-table";
import { FdhActionButton } from "@/components/ui/fdh-action-button";

interface ApprovalVote {
  id: string;
  approver: { name?: string | null; email: string };
  level: number;
  action: string;
  note?: string | null;
  createdAt: string;
}

interface ApprovalRequest {
  id: string;
  type: string;
  status: string;
  targetEntityType?: string | null;
  targetEntityId?: string | null;
  payload?: any;
  requestedBy: { name?: string | null; email: string };
  requestedAt: string;
  currentLevel: number;
  requiredLevels: number;
  expiresAt: string;
  votes: ApprovalVote[];
  executedAt?: string | null;
  executionResult?: any;
  executionError?: string | null;
}

interface ApprovalDetailDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  request: ApprovalRequest;
  onApprove: (id: string, note?: string) => void;
  onReject: (id: string) => void;
  onCancel: (id: string) => void;
  isApproving?: boolean;
  isRejecting?: boolean;
  isCanceling?: boolean;
}

function formatDate(dateStr: string): string {
  const date = new Date(dateStr);
  return date.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getTimeRemaining(expiresAt: string): string {
  const now = new Date();
  const expiry = new Date(expiresAt);
  const diff = expiry.getTime() - now.getTime();

  if (diff <= 0) return "Expired";

  const hours = Math.floor(diff / (1000 * 60 * 60));
  const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));

  if (hours > 24) {
    const days = Math.floor(hours / 24);
    return `${days}d ${hours % 24}h left`;
  }
  return `${hours}h ${minutes}m left`;
}

export function ApprovalDetailDialog({
  open,
  onOpenChange,
  request,
  onApprove,
  onReject,
  onCancel,
  isApproving,
  isRejecting,
  isCanceling,
}: ApprovalDetailDialogProps) {
  const { translate } = useI18n();
  const { user } = useAuth();
  const [note, setNote] = useState("");
  const isPending = request.status === "PENDING";
  const isFullyApproved = request.status === "FULLY_APPROVED";
  const isRejected = request.status === "REJECTED";
  const isOwnRequest = request.requestedBy.email === user?.email;
  const hasVoted = request.votes.some((vote) => vote.approver.email === user?.email);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <DialogTitle>{formatApprovalType(request.type)}</DialogTitle>
            <StatusBadge status={request.status} />
          </div>
          <DialogDescription>
            {translate("approvals.detail.description")}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6 py-4">
          {/* Info Grid */}
          <div className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <span className="text-muted-foreground">{translate("approvals.detail.requestedBy")}</span>
              <div className="font-medium">
                {request.requestedBy.name || request.requestedBy.email}
              </div>
            </div>
            <div>
              <span className="text-muted-foreground">{translate("approvals.detail.requestedAt")}</span>
              <div className="font-medium">{formatDate(request.requestedAt)}</div>
            </div>
            {request.targetEntityType && (
              <div>
                <span className="text-muted-foreground">{translate("approvals.detail.target")}</span>
                <div className="font-medium">
                  {request.targetEntityType}: {request.targetEntityId}
                </div>
              </div>
            )}
            <div>
              <span className="text-muted-foreground">{translate("approvals.detail.expires")}</span>
              <div className="font-medium flex items-center gap-1">
                <Clock className="h-3 w-3" />
                {formatDate(request.expiresAt)} ({getTimeRemaining(request.expiresAt)})
              </div>
            </div>
            {request.executedAt && (
              <div>
                <span className="text-muted-foreground">{translate("approvals.detail.executedAt")}</span>
                <div className="font-medium">{formatDate(request.executedAt)}</div>
              </div>
            )}
          </div>

          {/* Progress */}
          <div className="space-y-2">
            <h4 className="text-sm font-medium">{translate("approvals.detail.approvalProgress")}</h4>
            <div className="flex items-center gap-2">
              {Array.from({ length: request.requiredLevels }).map((_, i) => (
                <div key={i} className="flex items-center gap-2">
                  <div
                    className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold ${
                      i < request.currentLevel
                        ? "bg-green-500 text-white"
                        : i === request.currentLevel && isPending
                        ? "bg-yellow-500 text-white ring-2 ring-yellow-200"
                        : "bg-muted text-muted-foreground"
                    }`}
                  >
                    {i < request.currentLevel ? (
                      <CheckCircle className="h-4 w-4" />
                    ) : (
                      i + 1
                    )}
                  </div>
                  {i < request.requiredLevels - 1 && (
                    <ArrowRight className="h-3 w-3 text-gray-400" />
                  )}
                </div>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              {isPending
                ? translate("approvals.detail.awaitingLevel").replace("{level}", String(request.currentLevel + 1))
                : isFullyApproved
                ? translate("approvals.detail.fullyApproved")
                : isRejected
                ? translate("approvals.detail.rejectedStatus")
                : `${translate("common.table.columns.status")}: ${request.status}`}
            </p>
          </div>

          {/* Vote Timeline */}
          {request.votes.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-sm font-medium">{translate("approvals.detail.approvalTimeline")}</h4>
              <div className="space-y-3">
                {request.votes.map((vote) => (
                  <div key={vote.id} className="flex items-start gap-3 rounded-lg border p-3">
                    <div
                      className={`mt-0.5 flex h-6 w-6 items-center justify-center rounded-full ${
                        vote.action === "APPROVE"
                          ? "bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400"
                          : "bg-red-100 dark:bg-red-900/30 text-destructive"
                      }`}
                    >
                      {vote.action === "APPROVE" ? (
                        <CheckCircle className="h-3.5 w-3.5" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5" />
                      )}
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-medium">
                          <User className="mr-1 inline h-3 w-3" />
                          {vote.approver.name || vote.approver.email}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          Level {vote.level} • {formatDate(vote.createdAt)}
                        </span>
                      </div>
                      {vote.note && (
                        <p className="mt-1 text-xs text-muted-foreground">{vote.note}</p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Payload Preview */}
          {request.payload && (
            <div className="space-y-2">
              <h4 className="text-sm font-medium">{translate("approvals.detail.payloadPreview")}</h4>
              <PayloadPreview type={request.type} payload={request.payload} />
            </div>
          )}

          {/* Execution Result */}
          {isFullyApproved && (
            <div className="space-y-2">
              <h4 className="text-sm font-medium">{translate("approvals.detail.executionResult")}</h4>
              {request.executionError ? (
                <div className="rounded-lg bg-red-50 dark:bg-red-900/20 p-3 text-sm text-destructive">
                  Error: {request.executionError}
                </div>
              ) : request.executionResult ? (
                <pre className="rounded-lg bg-green-50 dark:bg-green-900/20 p-3 text-xs overflow-x-auto">
                  {typeof request.executionResult === 'object' ? JSON.stringify(request.executionResult, null, 2) : String(request.executionResult ?? '')}
                </pre>
              ) : (
                <div className="text-sm text-muted-foreground">{translate("approvals.detail.noExecutionResult")}</div>
              )}
            </div>
          )}

          {/* Actions */}
          {isPending && !isOwnRequest && !hasVoted && (
            <div className="space-y-3 border-t pt-4">
              <Textarea
                placeholder={translate("approvals.detail.addNote")}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={2}
              />
              <div className="flex justify-end gap-2">
                <FdhActionButton variant="cancel" onClick={() => onOpenChange(false)}>
                  {translate("common.actions.close")}
                </FdhActionButton>
                <FdhActionButton
                  variant="reject"
                  onClick={() => onReject(request.id)}
                  disabled={isRejecting}
                >
                  {translate("common.actions.reject")}
                </FdhActionButton>
                <FdhActionButton
                  variant="approve"
                  onClick={() => onApprove(request.id, note)}
                  disabled={isApproving}
                >
                  {translate("common.actions.approve")}
                </FdhActionButton>
              </div>
            </div>
          )}

          {/* Cancel button for maker */}
          {isPending && isOwnRequest && (
            <div className="flex justify-end border-t pt-4">
              <FdhActionButton
                variant="delete"
                className="text-destructive hover:bg-destructive/10 border-none"
                onClick={async () => {
                  await onCancel(request.id);
                }}
                disabled={isCanceling}
              >
                {translate("approvals.detail.cancelRequest")}
              </FdhActionButton>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

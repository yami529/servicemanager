"use client";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
  import { Button } from "@/components/ui/button";
  import { StatusBadge } from "@/components/ui/status-badge";
  import { CheckCircle, XCircle, Eye, Trash2, Loader2 } from "lucide-react";
  import { useI18n } from "@/components/providers/i18n-provider";
  import { useAuth } from "@/components/providers/auth-provider";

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
  requestedBy: { name?: string | null; email: string };
  requestedAt: string;
  currentLevel: number;
  requiredLevels: number;
  expiresAt: string;
  votes?: ApprovalVote[];
}

interface ApprovalTableProps {
  requests: ApprovalRequest[];
  loading?: boolean;
  onView: (request: ApprovalRequest) => void;
  showApprove?: boolean;
  showReject?: boolean;
  showCancel?: boolean;
}

export function formatApprovalType(type: string): string {
  return type
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/\b\w/g, (l) => l.toUpperCase());
}

export function formatDate(dateStr: string): string {
  const date = new Date(dateStr);
  return date.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function getTimeRemaining(expiresAt: string): string {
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

export function LevelIndicator({ current, required }: { current: number; required: number }) {
  return (
    <div className="flex items-center gap-1">
      {Array.from({ length: required }).map((_, i) => (
        <div
          key={i}
          className={`h-2 w-2 rounded-full ${
            i < current ? "bg-green-500" : "bg-muted"
          }`}
        />
      ))}
      <span className="ml-1 text-xs text-muted-foreground">
        {current}/{required}
      </span>
    </div>
  );
}

export function ApprovalTable({
  requests,
  loading,
  onView,
  showApprove,
  showReject,
  showCancel,
}: ApprovalTableProps) {
  const { translate } = useI18n();
  const { user } = useAuth();

  const hasVoted = (request: ApprovalRequest) =>
    request.votes?.some((vote) => vote.approver.email === user?.email) ?? false;

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (requests.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
        <CheckCircle className="mb-2 h-8 w-8 opacity-50" />
        <p>{translate("approvals.table.noRequests")}</p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{translate("approvals.table.type")}</TableHead>
            <TableHead>{translate("approvals.table.requestedBy")}</TableHead>
            <TableHead>{translate("approvals.table.progress")}</TableHead>
            <TableHead>{translate("approvals.table.status")}</TableHead>
            <TableHead>{translate("approvals.table.expires")}</TableHead>
            <TableHead className="text-right">{translate("common.actions.actions")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {requests.map((request) => (
            <TableRow key={request.id}>
              <TableCell>
                <div className="font-medium">{formatApprovalType(request.type)}</div>
                {request.targetEntityType && (
                  <div className="text-xs text-muted-foreground">
                    {request.targetEntityType}: {request.targetEntityId}
                  </div>
                )}
              </TableCell>
              <TableCell>
                <div className="text-sm">{request.requestedBy.name || "—"}</div>
                <div className="text-xs text-muted-foreground">
                  {request.requestedBy.email}
                </div>
              </TableCell>
              <TableCell>
                <LevelIndicator
                  current={request.currentLevel}
                  required={request.requiredLevels}
                />
              </TableCell>
              <TableCell>
                <StatusBadge status={request.status} />
              </TableCell>
              <TableCell>
                <div className="text-sm">{formatDate(request.expiresAt)}</div>
                <div className="text-xs text-muted-foreground">
                  {getTimeRemaining(request.expiresAt)}
                </div>
              </TableCell>
              <TableCell className="text-right">
                <div className="flex items-center justify-end gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="text-primary"
                    onClick={() => onView(request)}
                    title={translate("common.actions.viewDetails")}
                  >
                    <Eye className="h-4 w-4" />
                  </Button>
                  {showApprove && request.status === "PENDING" && request.requestedBy.email !== user?.email && !hasVoted(request) && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="text-emerald-600 dark:text-emerald-400 hover:text-green-700 dark:hover:text-green-300 dark:text-green-400"
                      onClick={() => onView(request)}
                      title={translate("common.actions.approve")}
                    >
                      <CheckCircle className="h-4 w-4" />
                    </Button>
                  )}
                  {showReject && request.status === "PENDING" && request.requestedBy.email !== user?.email && !hasVoted(request) && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="text-destructive hover:text-destructive"
                      onClick={() => onView(request)}
                      title={translate("common.actions.reject")}
                    >
                      <XCircle className="h-4 w-4" />
                    </Button>
                  )}
                  {showCancel && request.status === "PENDING" && request.requestedBy.email === user?.email && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="text-muted-foreground hover:text-foreground"
                      onClick={() => onView(request)}
                      title={translate("common.actions.cancel")}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

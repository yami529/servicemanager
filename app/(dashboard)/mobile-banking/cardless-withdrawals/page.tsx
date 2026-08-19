"use client";
import { AuditStatus } from '@/types/enums';

import { useState, useMemo, useEffect } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { TablePageCard } from "@/components/ui/table-page-card";
import { Button } from "@/components/ui/button";
import { RowActionsMenu } from "@/components/ui/row-actions-menu";
import { Badge } from "@/components/ui/badge";
import { COMMON_TABLE_HEADERS, DataTable, type DataTableColumn } from "@/components/data-table";
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { Banknote, XCircle, Clock, CheckCircle, AlertCircle, RefreshCw } from "lucide-react";
import { Input } from "@/components/ui/input";
import { getCurrentMonthRange } from "@/lib/utils";
import { useQuery, useMutation, gql } from "@apollo/client";
import { formatDistanceToNow, format } from "date-fns";
import { useServerTable } from "@/hooks/use-server-table";
import { useDisplayData } from "@/hooks/use-display-data";

const CARDLESS_WITHDRAWALS_QUERY = gql`
  query CardlessWithdrawals(
    $status: CardlessWithdrawalStatus
    $page: Int
    $pageSize: Int
    $search: String
  ) {
    cardlessWithdrawals(status: $status, page: $page, pageSize: $pageSize, search: $search) {
      items {
        id
        reference
        mobileUserId
        accountNumber
        amount
        currency
        channel
        status
        expiresAt
        claimedAt
        claimedBy
        cancelledAt
        cancelledBy
        notes
        createdAt
        mobileUser {
          id
          username
          phoneNumber
          profile {
            firstName
            lastName
          }
        }
      }
      pagination {
        page
        pageSize
        total
        totalPages
      }
    }
  }
`;

const CANCEL_MUTATION = gql`
  mutation CancelCardlessWithdrawal($id: ID!, $notes: String) {
    cancelCardlessWithdrawal(id: $id, notes: $notes)
  }
`;

type WithdrawalStatus = AuditStatus.PENDING | "CLAIMED" | "EXPIRED" | "CANCELLED";
type WithdrawalChannel = "ATM" | "AGENT" | "BRANCH";

interface MobileUser {
    id: string;
    username?: string;
    phoneNumber?: string;
    profile?: { firstName?: string; lastName?: string };
}

interface CardlessWithdrawal {
    id: string;
    reference: string;
    mobileUserId: number;
    accountNumber: string;
    amount: string;
    currency: string;
    channel: WithdrawalChannel;
    status: WithdrawalStatus;
    expiresAt: string;
    claimedAt?: string;
    claimedBy?: string;
    cancelledAt?: string;
    cancelledBy?: string;
    notes?: string;
    createdAt: string;
    mobileUser?: MobileUser;
}

const statusConfig: Record<WithdrawalStatus, { label: string; variant: "default" | "secondary" | "destructive" | "outline"; icon: typeof Clock }> = {
    PENDING: { label: "Pending", variant: "secondary", icon: Clock },
    CLAIMED: { label: "Claimed", variant: "default", icon: CheckCircle },
    EXPIRED: { label: "Expired", variant: "outline", icon: AlertCircle },
    CANCELLED: { label: "Cancelled", variant: "destructive", icon: XCircle },
};

const channelLabels: Record<WithdrawalChannel, string> = {
    ATM: "ATM",
    AGENT: "Agent",
    BRANCH: "Branch",
};

function CardlessWithdrawalsTable() {
    const server = useServerTable();
    const [statusFilter, setStatusFilter] = useState<WithdrawalStatus | "ALL">("ALL");
    const [cancelTarget, setCancelTarget] = useState<CardlessWithdrawal | null>(null);

    const defaultRange = getCurrentMonthRange();
    const [dateFrom, setDateFrom] = useState(defaultRange.from);
    const [dateTo, setDateTo] = useState(defaultRange.to);

    const { data, loading, error, refetch } = useQuery(CARDLESS_WITHDRAWALS_QUERY, {
        variables: {
            ...server.vars,
            status: statusFilter === "ALL" ? undefined : statusFilter,
        },
    });

    const [cancelMutation, { loading: cancelling }] = useMutation(CANCEL_MUTATION, {
        onCompleted: () => {
            toast.success("Withdrawal cancelled successfully");
            setCancelTarget(null);
            void refetch();
        },
        onError: (err) => {
            toast.error(err.message || "Failed to cancel withdrawal");
        },
    });

    const rawWithdrawals = data?.cardlessWithdrawals?.items as CardlessWithdrawal[] | undefined;
    const { data: withdrawals, hasData } = useDisplayData(rawWithdrawals);
    const pagination = data?.cardlessWithdrawals?.pagination ?? { total: 0, totalPages: 1 };

    const filteredWithdrawals = useMemo(() => {
        if (!dateFrom && !dateTo) return withdrawals;
        const from = dateFrom ? new Date(dateFrom) : null;
        const to = dateTo ? new Date(dateTo) : null;
        if (to) to.setHours(23, 59, 59, 999);
        return withdrawals.filter((w) => {
            const d = new Date(w.createdAt);
            if (from && d < from) return false;
            if (to && d > to) return false;
            return true;
        });
    }, [withdrawals, dateFrom, dateTo]);

    const columns = useMemo<DataTableColumn<CardlessWithdrawal>[]>(
        () => [
            {
                id: "reference",
                header: "Reference",
                accessor: (row) => (
                    <div className="space-y-1">
                        <div className="font-mono text-sm font-medium">{row.reference}</div>
                        <div className="text-xs text-muted-foreground">
                            {format(new Date(row.createdAt), "dd MMM yyyy HH:mm")}
                        </div>
                    </div>
                ),
            },
            {
                id: "user",
                header: COMMON_TABLE_HEADERS.customerInfo,
                accessor: (row) => {
                    const profile = row.mobileUser?.profile;
                    const name = profile ? `${profile.firstName ?? ""} ${profile.lastName ?? ""}`.trim() : undefined;
                    return (
                        <div className="space-y-1">
                            {name && <div className="font-medium text-sm">{name}</div>}
                            <div className="text-xs text-muted-foreground">
                                {row.mobileUser?.phoneNumber ?? row.mobileUser?.username ?? `User #${row.mobileUserId}`}
                            </div>
                            <div className="font-mono text-xs text-muted-foreground">{row.accountNumber}</div>
                        </div>
                    );
                },
            },
            {
                id: "amount",
                header: "Amount",
                accessor: (row) => (
                    <div className="font-medium text-sm">
                        {parseFloat(row.amount).toLocaleString("en-MW", { minimumFractionDigits: 2 })} {row.currency}
                    </div>
                ),
            },
            {
                id: "channel",
                header: "Channel",
                accessor: (row) => (
                    <Badge variant="outline" className="text-xs">
                        {channelLabels[row.channel]}
                    </Badge>
                ),
            },
            {
                id: "status",
                header: COMMON_TABLE_HEADERS.status,
                accessor: (row) => {
                    const cfg = statusConfig[row.status];
                    const Icon = cfg.icon;
                    return (
                        <Badge variant={cfg.variant} className="gap-1 text-xs">
                            <Icon className="h-3 w-3" />
                            {cfg.label}
                        </Badge>
                    );
                },
            },
            {
                id: "expiry",
                header: "Expires",
                accessor: (row) => {
                    const expired = new Date(row.expiresAt) < new Date();
                    return (
                        <div className={`text-xs ${expired && row.status === AuditStatus.PENDING ? "text-destructive" : "text-muted-foreground"}`}>
                            {row.claimedAt
                                ? `Claimed ${formatDistanceToNow(new Date(row.claimedAt), { addSuffix: true })}`
                                : row.cancelledAt
                                    ? `Cancelled ${formatDistanceToNow(new Date(row.cancelledAt), { addSuffix: true })}`
                                    : expired
                                        ? "Expired"
                                        : `Expires ${formatDistanceToNow(new Date(row.expiresAt), { addSuffix: true })}`}
                        </div>
                    );
                },
            },
            {
                id: "claimedBy",
                header: "Claimed By",
                accessor: (row) => (
                    <span className="text-xs font-mono text-muted-foreground">
                        {row.claimedBy ?? "-"}
                    </span>
                ),
            },
            {
                id: "actions",
                header: COMMON_TABLE_HEADERS.actions,
                accessor: (row) => (
                    <RowActionsMenu actions={[
                        { label: "Cancel", onClick: () => setCancelTarget(row), hidden: row.status !== AuditStatus.PENDING },
                    ]} />
                ),
            },
        ],
        []
    );

    return (
        <>
            <TablePageCard
                title={
                    <div className="flex items-center gap-3">
                        <div className="p-2 rounded-lg bg-primary/10">
                            <Banknote className="h-5 w-5 text-primary" />
                        </div>
                        <div>
                            <div className="text-2xl font-bold tracking-tight">Cardless Withdrawals</div>
                            <p className="text-sm text-muted-foreground font-normal">
                                Monitor and manage cardless withdrawal requests
                            </p>
                        </div>
                    </div>
                }
                controls={
                    <Button variant="outline" size="sm" className="text-muted-foreground" onClick={() => void refetch()} disabled={loading}>
                        <RefreshCw className={`h-4 w-4 mr-2 ${loading ? "animate-spin" : ""}`} />
                        Refresh
                    </Button>
                }
                error={error?.message}
            >
                <>
                {/* Stats */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
                    {([AuditStatus.PENDING, "CLAIMED", "EXPIRED", "CANCELLED"] as WithdrawalStatus[]).map((s) => {
                        const cfg = statusConfig[s];
                        const Icon = cfg.icon;
                        const count = filteredWithdrawals.filter((w) => w.status === s).length;
                        return (
                            <Card key={s} className="cursor-pointer hover:bg-accent/50 transition-colors" onClick={() => setStatusFilter(statusFilter === s ? "ALL" : s)}>
                                <CardContent className="p-4 flex items-center gap-3">
                                    <Icon className="h-5 w-5 text-muted-foreground" />
                                    <div>
                                        <div className="text-2xl font-bold">{count}</div>
                                        <div className="text-xs text-muted-foreground">{cfg.label}</div>
                                    </div>
                                </CardContent>
                            </Card>
                        );
                    })}
                </div>

                <DataTable
                  columns={columns}
                  data={filteredWithdrawals}
                  {...server.tableProps}
                  search={server.search}
                  serverPage={pagination?.page ?? 1}
                  serverTotalPages={pagination?.totalPages ?? 1}
                  serverTotal={pagination?.total ?? 0}
                  serverLoading={loading && !hasData}
                  filters={
                    <div className="flex items-center gap-2 flex-wrap">
                        <label className="text-sm text-muted-foreground">From</label>
                        <Input
                            type="date"
                            value={dateFrom}
                            onChange={(e) => setDateFrom(e.target.value)}
                            className="h-9 w-auto text-sm"
                        />
                        <label className="text-sm text-muted-foreground">To</label>
                        <Input
                            type="date"
                            value={dateTo}
                            onChange={(e) => setDateTo(e.target.value)}
                            className="h-9 w-auto text-sm"
                        />
                        <Button
                            variant="outline"
                            size="sm"
                            className="h-9"
                            onClick={() => {
                                const range = getCurrentMonthRange();
                                setDateFrom(range.from);
                                setDateTo(range.to);
                            }}
                        >
                            This Month
                        </Button>
                        <Select value={statusFilter} onValueChange={(v) => {
                          setStatusFilter(v as WithdrawalStatus | "ALL");
                          server.tableProps.onPageChange(1);
                        }}>
                            <SelectTrigger className="w-40">
                                <SelectValue placeholder="All statuses" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="ALL">All statuses</SelectItem>
                                <SelectItem value={AuditStatus.PENDING}>Pending</SelectItem>
                                <SelectItem value="CLAIMED">Claimed</SelectItem>
                                <SelectItem value="EXPIRED">Expired</SelectItem>
                                <SelectItem value="CANCELLED">Cancelled</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
                  }
                />
                </>
            </TablePageCard>

            {/* Cancel Confirmation Dialog */}
            <AlertDialog open={!!cancelTarget} onOpenChange={(open) => !open && setCancelTarget(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Cancel Withdrawal</AlertDialogTitle>
                        <AlertDialogDescription asChild>
                            <div className="space-y-2 text-left">
                                <p>Are you sure you want to cancel this cardless withdrawal?</p>
                                {cancelTarget && (
                                    <div className="rounded-md bg-muted p-3 space-y-1 text-sm">
                                        <div><span className="font-medium">Reference:</span> {cancelTarget.reference}</div>
                                        <div><span className="font-medium">Amount:</span> {parseFloat(cancelTarget.amount).toLocaleString()} {cancelTarget.currency}</div>
                                        <div><span className="font-medium">Account:</span> {cancelTarget.accountNumber}</div>
                                    </div>
                                )}
                                <p className="text-muted-foreground text-xs">
                                    The held funds will be released back to the customer&apos;s account.
                                </p>
                            </div>
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Keep</AlertDialogCancel>
                        <AlertDialogAction
                            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                            disabled={cancelling}
                            onClick={() => {
                                if (cancelTarget) {
                                    void cancelMutation({
                                        variables: { id: cancelTarget.id, notes: "Cancelled by admin" },
                                    });
                                }
                            }}
                        >
                            {cancelling ? "Cancelling..." : "Cancel Withdrawal"}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </>
    );
}

export default function CardlessWithdrawalsPage() {
    return <CardlessWithdrawalsTable />;
}

"use client";
import { AuditStatus, AuditUserType } from '@/types/enums';

import { useMemo, useState } from "react";
import { gql, useQuery, useSubscription } from "@apollo/client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { TablePageCard } from "@/components/ui/table-page-card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
    COMMON_TABLE_HEADERS,
    DataTable,
    type DataTableColumn,
} from "@/components/data-table";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import {
    Calendar,
    RefreshCw,
    Activity,
    Shield,
    User,
    FileText,
    AlertTriangle,
    ClipboardList,
} from "lucide-react";
import { getCurrentMonthRange } from "@/lib/utils";
import { StatusBadge, type StatusTone } from "@/components/ui/status-badge";
import { useI18n } from "@/components/providers/i18n-provider";
import { useServerTable } from "@/hooks/use-server-table";
import { useDisplayData } from "@/hooks/use-display-data";

const GET_AUDIT_LOGS = gql`
  query GetAuditLogs(
    $limit: Int
    $offset: Int
    $eventType: String
    $status: String
    $search: String
    $startDate: String
    $endDate: String
  ) {
    auditLogs(
      limit: $limit
      offset: $offset
      eventType: $eventType
      status: $status
      search: $search
      startDate: $startDate
      endDate: $endDate
    ) {
      logs {
        id
        eventType
        timestamp
        userId
        username
        userType
        action
        entityType
        entityId
        entityName
        status
        details
        ipAddress
        source
      }
      total
    }
  }
`;

const GET_AUDIT_STATS = gql`
  query GetAuditStats {
    auditLogStats {
      totalLogs
      logsToday
      topEventTypes {
        eventType
        count
      }
    }
  }
`;

const AUDIT_LOG_SUBSCRIPTION = gql`
  subscription AuditLogCreated {
    auditLogCreated
  }
`;

type AuditLogRow = {
    id: string;
    eventType: string;
    timestamp: string;
    userId?: number;
    username?: string;
    userType?: string;
    action?: string;
    entityType?: string;
    entityId?: string;
    entityName?: string;
    status?: string;
    details?: string;
    ipAddress?: string;
    source?: string;
};

function mapAuditLogs(data: any): AuditLogRow[] {
    return (data?.auditLogs?.logs ?? []).map((log: any) => ({
        id: log.id,
        eventType: log.eventType,
        timestamp: log.timestamp,
        userId: log.userId,
        username: log.username,
        userType: log.userType,
        action: log.action,
        entityType: log.entityType,
        entityId: log.entityId,
        entityName: log.entityName,
        status: log.status,
        details: log.details,
        ipAddress: log.ipAddress,
        source: log.source,
    }));
}

const eventTypeLabels: Record<string, string> = {
    USER_LOGIN: "Login",
    USER_LOGOUT: "Logout",
    USER_LOCKED: "User Blocked",
    USER_UNLOCKED: "User Unblocked",
    TRANSACTION_INITIATED: "Transaction Started",
    TRANSACTION_COMPLETED: "Transaction Completed",
    TRANSACTION_FAILED: "Transaction Failed",
    ADMIN_LOGIN: "Admin Login",
    ADMIN_USER_CREATED: "Admin User Created",
    ACCOUNT_FROZEN: "Account Frozen",
    ACCOUNT_UNFROZEN: "Account Unfrozen",
};

function getEventTypeTone(eventType: string): StatusTone {
    switch (eventType) {
        case "USER_LOGIN":
        case "USER_UNLOCKED":
        case "TRANSACTION_COMPLETED":
        case "ACCOUNT_UNFROZEN":
            return "success";
        case "USER_LOCKED":
        case "TRANSACTION_FAILED":
            return "error";
        case "TRANSACTION_INITIATED":
        case "ADMIN_LOGIN":
        case "ADMIN_USER_CREATED":
            return "info";
        case "ACCOUNT_FROZEN":
            return "warning";
        case "USER_LOGOUT":
        default:
            return "neutral";
    }
}

function AuditLogsTable() {
    const { translate } = useI18n();
    const [eventTypeFilter, setEventTypeFilter] = useState<string>("ALL");
    const [statusFilter, setStatusFilter] = useState<string>("ALL");
    const [refreshing, setRefreshing] = useState(false);

    const defaultRange = getCurrentMonthRange();
    const [dateFrom, setDateFrom] = useState(defaultRange.from);
    const [dateTo, setDateTo] = useState(defaultRange.to);

    const server = useServerTable(50);
    const offset = (server.vars.page - 1) * server.vars.pageSize;

    const { data, loading, error, refetch } = useQuery(GET_AUDIT_LOGS, {
        variables: {
            limit: server.vars.pageSize,
            offset,
            eventType: eventTypeFilter === "ALL" ? undefined : eventTypeFilter,
            status: statusFilter === "ALL" ? undefined : statusFilter,
            search: server.vars.search,
            startDate: dateFrom || undefined,
            endDate: dateTo || undefined,
        },
    });

    const { data: statsData, refetch: refetchStats } = useQuery(GET_AUDIT_STATS);

    useSubscription(AUDIT_LOG_SUBSCRIPTION, {
        onData: () => {
            void refetch();
            void refetchStats();
        },
    });

    const rawRows = useMemo(() => (data ? mapAuditLogs(data) : undefined), [data]);
    const { data: rows, hasData } = useDisplayData(rawRows);
    const stats = statsData?.auditLogStats;

    const columns: DataTableColumn<AuditLogRow>[] = [
        {
            id: "timestamp",
            header: translate("common.table.columns.time"),
            accessor: (row) => {
                if (!row.timestamp) return "-";
                try {
                    const date = new Date(row.timestamp);
                    if (isNaN(date.getTime())) return row.timestamp;
                    return (
                        <div className="flex items-center gap-2 text-sm text-muted-foreground">
                            <Calendar size={14} />
                            {date.toLocaleString(undefined, {
                                month: "short",
                                day: "2-digit",
                                hour: "2-digit",
                                minute: "2-digit",
                                second: "2-digit",
                            })}
                        </div>
                    );
                } catch {
                    return row.timestamp;
                }
            },
            sortKey: "timestamp",
        },
        {
            id: "eventType",
            header: translate("common.table.columns.event"),
            accessor: (row) => {
                const label = translate(`auditLogs.eventTypes.${row.eventType}`) || row.eventType.replace(/_/g, " ");
                return <StatusBadge status={row.eventType} label={label} tone={getEventTypeTone(row.eventType)} />;
            },
            sortKey: "eventType",
        },
        {
            id: "user",
            header: translate("common.table.columns.user"),
            accessor: (row) => (
                <div className="space-y-1">
                    {row.username && (
                        <div className="font-medium text-sm">{row.username}</div>
                    )}
                    {row.userType && (
                        <Badge variant="outline" className="text-xs">
                            {row.userType}
                        </Badge>
                    )}
                </div>
            ),
        },
        {
            id: "action",
            header: translate("common.table.columns.action"),
            accessor: (row) => (
                <div className="max-w-xs">
                    <div className="text-sm truncate" title={row.action}>
                        {row.action || "-"}
                    </div>
                </div>
            ),
        },
        {
            id: "entity",
            header: translate("common.table.columns.entity"),
            accessor: (row) => (
                <div className="space-y-1">
                    {row.entityType && (
                        <Badge variant="secondary" className="text-xs">
                            {row.entityType}
                        </Badge>
                    )}
                    {row.entityName && (
                        <div className="text-xs text-muted-foreground truncate max-w-[150px]">
                            {row.entityName}
                        </div>
                    )}
                </div>
            ),
        },
        {
            id: "status",
            header: translate("common.table.columns.status"),
            accessor: (row) => {
                if (!row.status) return null;
                const label = row.status === AuditStatus.SUCCESS
                    ? translate("common.status.success")
                    : row.status === "FAILED" || row.status === "ERROR"
                        ? translate("common.status.failed")
                        : row.status;
                return <StatusBadge status={row.status} label={label} />;
            },
            alignCenter: true,
        },
        {
            id: "source",
            header: translate("common.table.columns.source"),
            accessor: (row) => (
                <span className="text-xs text-muted-foreground">
                    {row.source || "-"}
                </span>
            ),
        },
    ];

    const handleRefresh = async () => {
        setRefreshing(true);
        try {
            await refetch();
        } finally {
            setRefreshing(false);
        }
    };

    return (
        <>
            <div className="mb-6">
                <h1 className="text-3xl font-bold flex items-center gap-3">
                    <ClipboardList className="h-8 w-8 text-primary" />
                    {translate("auditLogs.title")}
                </h1>
                <p className="text-muted-foreground mt-2">
                    {translate("auditLogs.subtitle")}
                </p>
            </div>

            {/* Summary Cards */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
                <Card>
                    <CardContent className="pt-6">
                        <div className="flex items-center gap-4">
                            <div className="p-3 bg-blue-100 dark:bg-blue-900 rounded-full">
                                <Activity className="h-6 w-6 text-blue-600 dark:text-blue-400" />
                            </div>
                            <div>
                                <p className="text-sm text-muted-foreground">{translate("auditLogs.stats.total")}</p>
                                <p className="text-2xl font-bold">{stats?.totalLogs || 0}</p>
                            </div>
                        </div>
                    </CardContent>
                </Card>

                <Card>
                    <CardContent className="pt-6">
                        <div className="flex items-center gap-4">
                            <div className="p-3 bg-green-100 dark:bg-green-900/30 dark:bg-green-900 rounded-full">
                                <FileText className="h-6 w-6 text-emerald-600 dark:text-emerald-400 dark:text-green-400" />
                            </div>
                            <div>
                                <p className="text-sm text-muted-foreground">{translate("auditLogs.stats.today")}</p>
                                <p className="text-2xl font-bold">{stats?.logsToday || 0}</p>
                            </div>
                        </div>
                    </CardContent>
                </Card>

                <Card>
                    <CardContent className="pt-6">
                        <div className="flex items-center gap-4">
                            <div className="p-3 bg-purple-100 dark:bg-purple-900 rounded-full">
                                <Shield className="h-6 w-6 text-purple-600 dark:text-purple-400" />
                            </div>
                            <div>
                                <p className="text-sm text-muted-foreground">{translate("auditLogs.stats.shown")}</p>
                                <p className="text-2xl font-bold">{rows.length}</p>
                            </div>
                        </div>
                    </CardContent>
                </Card>

                <Card>
                    <CardContent className="pt-6">
                        <div className="flex items-center gap-4">
                            <div className="p-3 bg-orange-100 dark:bg-orange-900 rounded-full">
                                <AlertTriangle className="h-6 w-6 text-orange-600 dark:text-orange-400" />
                            </div>
                            <div>
                                <p className="text-sm text-muted-foreground">{translate("auditLogs.retention")}</p>
                                <p className="text-2xl font-bold">{translate("auditLogs.daysCount").replace("{count}", "90")}</p>
                            </div>
                        </div>
                    </CardContent>
                </Card>
            </div>

            {/* Main Table Card */}
            <TablePageCard
                title={translate("auditLogs.trail")}
                controls={
                    <Button
                        variant="outline"
                        size="sm"
                        onClick={handleRefresh}
                        disabled={refreshing}
                    >
                        <RefreshCw
                            className={`h-4 w-4 mr-2 ${refreshing ? "animate-spin" : ""}`}
                        />
                        {translate("common.actions.refresh")}
                    </Button>
                }
                error={error?.message}
            >
                <DataTable<AuditLogRow>
                    {...server.tableProps}
                    search={server.search}
                    data={rows}
                    columns={columns}
                    initialSortKey="timestamp"
                    searchPlaceholder={translate("auditLogs.searchPlaceholder")}
                    showRowNumbers
                    rowNumberHeader="#"
                    serverPage={server.vars.page}
                    serverTotalPages={Math.ceil((data?.auditLogs?.total ?? 0) / server.vars.pageSize)}
                    serverTotal={data?.auditLogs?.total ?? 0}
                    serverLoading={loading && !hasData}
                    filters={
                        <div className="flex gap-2 flex-wrap">
                            <div className="flex items-center gap-2">
                                <label className="text-sm text-muted-foreground whitespace-nowrap">{translate("common.date.from")}</label>
                                <Input
                                    type="date"
                                    value={dateFrom}
                                    onChange={(e) => setDateFrom(e.target.value)}
                                    className="h-9 w-auto text-sm"
                                />
                                <label className="text-sm text-muted-foreground whitespace-nowrap">{translate("common.date.to")}</label>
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
                                    {translate("common.date.thisMonth")}
                                </Button>
                            </div>

                            <Select value={eventTypeFilter} onValueChange={setEventTypeFilter}>
                                <SelectTrigger className="w-[180px]">
                                    <SelectValue placeholder={translate("auditLogs.filters.eventType")} />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="ALL">{translate("auditLogs.filters.allEvents")}</SelectItem>
                                    <SelectItem value="USER_LOGIN">{translate("auditLogs.eventTypes.USER_LOGIN")}</SelectItem>
                                    <SelectItem value="USER_LOCKED">{translate("auditLogs.eventTypes.USER_LOCKED")}</SelectItem>
                                    <SelectItem value="USER_UNLOCKED">{translate("auditLogs.eventTypes.USER_UNLOCKED")}</SelectItem>
                                    <SelectItem value="TRANSACTION_COMPLETED">
                                        {translate("auditLogs.eventTypes.TRANSACTION_COMPLETED")}
                                    </SelectItem>
                                    <SelectItem value="ADMIN_LOGIN">{translate("auditLogs.eventTypes.ADMIN_LOGIN")}</SelectItem>
                                    <SelectItem value="ACCOUNT_FROZEN">{translate("auditLogs.eventTypes.ACCOUNT_FROZEN")}</SelectItem>
                                </SelectContent>
                            </Select>

                            <Select value={statusFilter} onValueChange={setStatusFilter}>
                                <SelectTrigger className="w-[140px]">
                                    <SelectValue placeholder={translate("common.table.columns.status")} />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="ALL">{translate("auditLogs.filters.allStatus")}</SelectItem>
                                    <SelectItem value={AuditStatus.SUCCESS}>{translate("common.status.success")}</SelectItem>
                                    <SelectItem value="FAILED">{translate("common.status.failed")}</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                    }
                />
            </TablePageCard>
        </>
    );
}

export default function AuditLogsPage() {
    return (
        <div className="min-h-screen bg-background px-4 py-6">
            <AuditLogsTable />
        </div>
    );
}

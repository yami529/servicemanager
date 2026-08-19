"use client";

import { useEffect, useMemo, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { TablePageCard } from "@/components/ui/table-page-card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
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
  FileText,
  ScrollText,
  AlertTriangle,
} from "lucide-react";
import { useI18n } from "@/components/providers/i18n-provider";
import { useServerTable } from "@/hooks/use-server-table";
import { useDisplayData } from "@/hooks/use-display-data";
import { StatusBadge, type StatusTone } from "@/components/ui/status-badge";
import { getCurrentMonthRange } from "@/lib/utils";

type LogLevel = "debug" | "info" | "warn" | "error" | "fatal";

interface LogRow {
  _id: string;
  timestamp: string;
  level: LogLevel;
  message: string;
  service?: string;
  component?: string;
  requestId?: string;
  userId?: number;
  adminId?: number;
  ipAddress?: string;
  durationMs?: number;
  meta?: Record<string, unknown>;
  stack?: string;
}

function getLevelTone(level: LogLevel): StatusTone {
  switch (level) {
    case "debug":
      return "neutral";
    case "info":
      return "info";
    case "warn":
      return "warning";
    case "error":
      return "error";
    case "fatal":
      return "error";
    default:
      return "neutral";
  }
}

function buildQuery(params: Record<string, string | undefined>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value) query.set(key, value);
  }
  return query.toString();
}

function LogsTable() {
  const { translate } = useI18n();
  const [levelFilter, setLevelFilter] = useState<string>("ALL");
  const [serviceFilter, setServiceFilter] = useState<string>("");
  const [componentFilter, setComponentFilter] = useState<string>("");
  const [requestIdFilter, setRequestIdFilter] = useState<string>("");
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const defaultRange = getCurrentMonthRange();
  const [dateFrom, setDateFrom] = useState(defaultRange.from);
  const [dateTo, setDateTo] = useState(defaultRange.to);

  const server = useServerTable(50);
  const offset = (server.vars.page - 1) * server.vars.pageSize;

  const [data, setData] = useState<{ logs: LogRow[]; total: number } | null>(null);
  const [loading, setLoading] = useState(false);

  const query = useMemo(() => {
    return buildQuery({
      page: String(server.vars.page),
      pageSize: String(server.vars.pageSize),
      level: levelFilter === "ALL" ? undefined : levelFilter,
      service: serviceFilter || undefined,
      component: componentFilter || undefined,
      requestId: requestIdFilter || undefined,
      search: server.vars.search,
      startDate: dateFrom || undefined,
      endDate: dateTo || undefined,
    });
  }, [
    server.vars.page,
    server.vars.pageSize,
    server.vars.search,
    levelFilter,
    serviceFilter,
    componentFilter,
    requestIdFilter,
    dateFrom,
    dateTo,
  ]);

  const fetchLogs = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/logs?${query}`, { credentials: "include" });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const json = await res.json();
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchLogs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  // Reset to page 1 when filters (other than search) change.
  useEffect(() => {
    server.tableProps.onPageChange(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [levelFilter, serviceFilter, componentFilter, requestIdFilter, dateFrom, dateTo]);

  const rows = useMemo(() => data?.logs ?? [], [data]);
  const total = data?.total ?? 0;

  const handleRefresh = async () => {
    setRefreshing(true);
    await fetchLogs();
    setRefreshing(false);
  };

  const columns: DataTableColumn<LogRow>[] = [
    {
      id: "timestamp",
      header: translate("systemLogs.columns.timestamp"),
      accessor: (row) => {
        const date = new Date(row.timestamp);
        return (
          <div className="flex items-center gap-2 text-sm text-muted-foreground whitespace-nowrap">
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
      },
      sortKey: "timestamp",
    },
    {
      id: "level",
      header: translate("systemLogs.columns.level"),
      accessor: (row) => (
        <StatusBadge
          status={row.level}
          label={translate(`systemLogs.levels.${row.level}`) || row.level}
          tone={getLevelTone(row.level)}
        />
      ),
      sortKey: "level",
    },
    {
      id: "service",
      header: translate("systemLogs.columns.service"),
      accessor: (row) => (
        <div className="space-y-1">
          {row.service && (
            <Badge variant="secondary" className="text-xs">
              {row.service}
            </Badge>
          )}
          {row.component && (
            <div className="text-xs text-muted-foreground">{row.component}</div>
          )}
        </div>
      ),
    },
    {
      id: "message",
      header: translate("systemLogs.columns.message"),
      accessor: (row) => (
        <div className="max-w-md">
          <div className="text-sm truncate" title={row.message}>
            {row.message || translate("systemLogs.noMessage")}
          </div>
          {row.stack && (
            <div className="text-xs text-destructive truncate mt-1" title={row.stack}>
              {row.stack.split("\n")[0]}
            </div>
          )}
        </div>
      ),
    },
    {
      id: "user",
      header: translate("systemLogs.columns.user"),
      accessor: (row) => (
        <div className="text-xs text-muted-foreground">
          {row.adminId ? `admin:${row.adminId}` : row.userId ? `user:${row.userId}` : "-"}
        </div>
      ),
    },
    {
      id: "requestId",
      header: translate("systemLogs.columns.requestId"),
      accessor: (row) =>
        row.requestId ? (
          <span className="text-xs font-mono text-muted-foreground truncate max-w-[120px] block">
            {row.requestId}
          </span>
        ) : (
          "-"
        ),
    },
    {
      id: "ipAddress",
      header: translate("systemLogs.columns.ipAddress"),
      accessor: (row) => (
        <span className="text-xs text-muted-foreground">{row.ipAddress || "-"}</span>
      ),
    },
    {
      id: "duration",
      header: translate("systemLogs.columns.duration"),
      accessor: (row) =>
        row.durationMs !== undefined ? (
          <span className="text-xs text-muted-foreground">{row.durationMs}ms</span>
        ) : (
          "-"
        ),
    },
  ];

  const totalPages = Math.max(1, Math.ceil(total / server.vars.pageSize));

  return (
    <>
      <div className="mb-6">
        <h1 className="text-3xl font-bold flex items-center gap-3">
          <ScrollText className="h-8 w-8 text-primary" />
          {translate("systemLogs.title")}
        </h1>
        <p className="text-muted-foreground mt-2">{translate("systemLogs.subtitle")}</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-4">
              <div className="p-3 bg-blue-100 dark:bg-blue-900 rounded-full">
                <Activity className="h-6 w-6 text-blue-600 dark:text-blue-400" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">
                  {translate("systemLogs.stats.total")}
                </p>
                <p className="text-2xl font-bold">{total}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-4">
              <div className="p-3 bg-green-100 dark:bg-green-900 rounded-full">
                <FileText className="h-6 w-6 text-emerald-600 dark:text-emerald-400" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">
                  {translate("systemLogs.stats.shown")}
                </p>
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
                <p className="text-sm text-muted-foreground">
                  {translate("systemLogs.stats.retention")}
                </p>
                <p className="text-2xl font-bold">
                  {translate("systemLogs.daysCount").replace("{count}", "30")}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <TablePageCard
        title={translate("systemLogs.trail")}
        controls={
          <Button variant="outline" size="sm" onClick={handleRefresh} disabled={refreshing}>
            <RefreshCw className={`h-4 w-4 mr-2 ${refreshing ? "animate-spin" : ""}`} />
            {translate("common.actions.refresh")}
          </Button>
        }
        error={error ?? undefined}
      >
        <DataTable<LogRow>
          {...server.tableProps}
          search={server.search}
          data={rows}
          columns={columns}
          initialSortKey="timestamp"
          pageSize={server.vars.pageSize}
          searchPlaceholder={translate("systemLogs.searchPlaceholder")}
          showRowNumbers
          rowNumberHeader="#"
          serverPage={server.vars.page}
          serverTotalPages={totalPages}
          serverTotal={total}
          serverLoading={loading && rows.length === 0}
          filters={
            <div className="flex gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <label className="text-sm text-muted-foreground whitespace-nowrap">
                  {translate("common.date.from")}
                </label>
                <Input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="h-9 w-auto text-sm"
                />
                <label className="text-sm text-muted-foreground whitespace-nowrap">
                  {translate("common.date.to")}
                </label>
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

              <Select value={levelFilter} onValueChange={setLevelFilter}>
                <SelectTrigger className="w-[140px]">
                  <SelectValue placeholder={translate("systemLogs.filters.level")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">{translate("systemLogs.filters.allLevels")}</SelectItem>
                  <SelectItem value="debug">{translate("systemLogs.levels.debug")}</SelectItem>
                  <SelectItem value="info">{translate("systemLogs.levels.info")}</SelectItem>
                  <SelectItem value="warn">{translate("systemLogs.levels.warn")}</SelectItem>
                  <SelectItem value="error">{translate("systemLogs.levels.error")}</SelectItem>
                  <SelectItem value="fatal">{translate("systemLogs.levels.fatal")}</SelectItem>
                </SelectContent>
              </Select>

              <Input
                placeholder={translate("systemLogs.filters.service")}
                value={serviceFilter}
                onChange={(e) => setServiceFilter(e.target.value)}
                className="h-9 w-[160px] text-sm"
              />

              <Input
                placeholder={translate("systemLogs.filters.component")}
                value={componentFilter}
                onChange={(e) => setComponentFilter(e.target.value)}
                className="h-9 w-[160px] text-sm"
              />

              <Input
                placeholder={translate("systemLogs.filters.requestId")}
                value={requestIdFilter}
                onChange={(e) => setRequestIdFilter(e.target.value)}
                className="h-9 w-[200px] text-sm"
              />
            </div>
          }
        />
      </TablePageCard>
    </>
  );
}

export default function SystemLogsPage() {
  return (
    <div className="min-h-screen bg-background px-4 py-6">
      <LogsTable />
    </div>
  );
}

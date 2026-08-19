"use client";
import { AuditStatus } from '@/types/enums';

import { useState, useMemo } from "react";
import { gql, useQuery, useSubscription } from "@apollo/client";
import { useServerTable } from "@/hooks/use-server-table";
import { useDisplayData } from "@/hooks/use-display-data";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { TablePageCard } from "@/components/ui/table-page-card";
import { Badge } from "@/components/ui/badge";
import { useI18n } from "@/components/providers/i18n-provider";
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
import { Calendar, RefreshCw, Activity, CheckCircle, Clock, XCircle } from "lucide-react";
import { Input } from "@/components/ui/input";
import { getCurrentMonthRange } from "@/lib/utils";
import { StatusBadge } from "@/components/ui/status-badge";
import { translateStatusOneWord } from "@/lib/utils";

const LOGIN_ATTEMPT_SUBSCRIPTION = gql`
  subscription LoginAttemptRecorded {
    loginAttemptRecorded
  }
`;

const GET_LOGIN_ATTEMPTS = gql`
  query GetLoginAttempts(
    $page: Int
    $pageSize: Int
    $search: String
    $status: String
  ) {
    loginAttempts(
      page: $page
      pageSize: $pageSize
      search: $search
      status: $status
    ) {
      data {
        id
        username
        context
        deviceId
        deviceName
        deviceModel
        deviceOs
        ipAddress
        location
        attemptType
        status
        failureReason
        otpSentTo
        otpAttempts
        attemptedAt
        mobileUser {
          id
          username
          phoneNumber
          customerNumber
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

type LoginAttemptRow = {
  id: string;
  username: string;
  context?: string;
  deviceName?: string;
  deviceModel?: string;
  deviceOs?: string;
  ipAddress?: string;
  location?: string;
  attemptType: string;
  status: string;
  failureReason?: string;
  otpSentTo?: string;
  otpAttempts: number;
  attemptedAt: string;
  userPhone?: string;
  customerNumber?: string;
};

function mapLoginAttempts(data: any): LoginAttemptRow[] {
  return (data?.loginAttempts?.data ?? []).map((attempt: any) => ({
    id: attempt.id,
    username: attempt.username,
    context: attempt.context,
    deviceName: attempt.deviceName,
    deviceModel: attempt.deviceModel,
    deviceOs: attempt.deviceOs,
    ipAddress: attempt.ipAddress,
    location: attempt.location,
    attemptType: attempt.attemptType,
    status: attempt.status,
    failureReason: attempt.failureReason,
    otpSentTo: attempt.otpSentTo,
    otpAttempts: attempt.otpAttempts,
    attemptedAt: attempt.attemptedAt,
    userPhone: attempt.mobileUser?.phoneNumber,
    customerNumber: attempt.mobileUser?.customerNumber,
  }));
}

function LoginAttemptsTable() {
  const { translate } = useI18n();
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [refreshing, setRefreshing] = useState(false);
  const server = useServerTable();

  const defaultRange = getCurrentMonthRange();
  const [dateFrom, setDateFrom] = useState(defaultRange.from);
  const [dateTo, setDateTo] = useState(defaultRange.to);

  const { data, loading, error, refetch } = useQuery(GET_LOGIN_ATTEMPTS, {
    variables: {
      ...server.vars,
      status: statusFilter === "ALL" ? undefined : statusFilter,
    },
  });
  useSubscription(LOGIN_ATTEMPT_SUBSCRIPTION, {
    onData: () => { void refetch(); },
  });

  const rawRows = useMemo(() => (data ? mapLoginAttempts(data) : undefined), [data]);
  const { data: rows, hasData } = useDisplayData(rawRows);
  const pagination = data?.loginAttempts?.pagination;

  const filteredRows = useMemo(() => {
    if (!dateFrom && !dateTo) return rows;
    const from = dateFrom ? new Date(dateFrom) : null;
    const to = dateTo ? new Date(dateTo) : null;
    if (to) to.setHours(23, 59, 59, 999);
    return rows.filter((r) => {
      if (!r.attemptedAt) return true;
      const d = new Date(r.attemptedAt);
      if (from && d < from) return false;
      if (to && d > to) return false;
      return true;
    });
  }, [rows, dateFrom, dateTo]);

  const columns: DataTableColumn<LoginAttemptRow>[] = [
    {
      id: "attemptedAt",
      header: COMMON_TABLE_HEADERS.dateTime,
      accessor: (row) => {
        if (!row.attemptedAt) return "-";
        try {
          const date = new Date(row.attemptedAt);
          if (isNaN(date.getTime())) return row.attemptedAt;
          return (
            <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
              <Calendar size={16} />
              {date.toLocaleString(undefined, {
                year: "numeric",
                month: "short",
                day: "2-digit",
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit",
              })}
            </div>
          );
        } catch {
          return row.attemptedAt;
        }
      },
      sortKey: "attemptedAt",
      alignCenter: true,
    },
    {
      id: "username",
      header: COMMON_TABLE_HEADERS.user,
      accessor: (row) => (
        <div className="space-y-1">
          <div className="font-medium">{row.username}</div>
          {row.userPhone && (
            <div className="text-xs text-muted-foreground">{row.userPhone}</div>
          )}
        </div>
      ),
      sortKey: "username",
    },
    {
      id: "device",
      header: COMMON_TABLE_HEADERS.device,
      accessor: (row) => (
        <div className="space-y-1">
          <div className="text-sm">{row.deviceName || "Unknown"}</div>
          <div className="text-xs text-muted-foreground">
            {row.deviceModel || ""} {row.deviceOs || ""}
          </div>
        </div>
      ),
    },
    {
      id: "location",
      header: COMMON_TABLE_HEADERS.location,
      accessor: (row) => (
        <div className="space-y-1">
          <div className="text-sm font-mono text-xs">{row.ipAddress}</div>
          {row.location && (
            <div className="text-xs text-muted-foreground">{row.location}</div>
          )}
        </div>
      ),
    },
    {
      id: "attemptType",
      header: COMMON_TABLE_HEADERS.type,
      accessor: (row) => (
        <Badge variant="outline" className="text-xs">
          {row.attemptType?.replace(/_/g, " ")}
        </Badge>
      ),
      sortKey: "attemptType",
    },
    {
      id: "status",
      header: COMMON_TABLE_HEADERS.status,
      accessor: (row) => <StatusBadge status={row.status} label={translateStatusOneWord(row.status, translate, row.status)} />,
      sortKey: "status",
      alignCenter: true,
    },
    {
      id: "details",
      header: COMMON_TABLE_HEADERS.details,
      accessor: (row) => (
        <div className="text-xs space-y-1">
          {row.failureReason && (
            <div className="text-destructive">{row.failureReason}</div>
          )}
          {row.otpSentTo && (
            <div className="text-muted-foreground">
              {translate("loginAttempts.details.otp").replace("{value}", row.otpSentTo)}
            </div>
          )}
          {row.otpAttempts > 0 && (
            <div className="text-muted-foreground">
              {translate("loginAttempts.details.attempts")
                .replace("{current}", row.otpAttempts.toString())
                .replace("{max}", "5")}
            </div>
          )}
        </div>
      ),
    },
  ];

  const successCount = filteredRows.filter((r) => r.status === AuditStatus.SUCCESS).length;
  const pendingCount = filteredRows.filter(
    (r) =>
      r.status === "PENDING_VERIFICATION" || r.status === "PENDING_APPROVAL"
  ).length;
  const failedCount = filteredRows.filter(
    (r) => r.status.startsWith("FAILED") || r.status === "EXPIRED"
  ).length;
  const total = filteredRows.length;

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
        <h1 className="text-3xl font-bold">{translate("loginAttempts.title")}</h1>
        <p className="text-muted-foreground mt-2">
          {translate("loginAttempts.subtitle")}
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
                <p className="text-sm text-muted-foreground">{translate("loginAttempts.stats.total")}</p>
                <p className="text-2xl font-bold">{total}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-4">
              <div className="p-3 bg-green-100 dark:bg-green-900/30 dark:bg-green-900 rounded-full">
                <CheckCircle className="h-6 w-6 text-emerald-600 dark:text-emerald-400 dark:text-green-400" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">{translate("loginAttempts.stats.successful")}</p>
                <p className="text-2xl font-bold">{successCount}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-4">
              <div className="p-3 bg-yellow-100 dark:bg-yellow-900 rounded-full">
                <Clock className="h-6 w-6 text-yellow-600 dark:text-yellow-400" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">{translate("loginAttempts.stats.pending")}</p>
                <p className="text-2xl font-bold">{pendingCount}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-4">
              <div className="p-3 bg-red-100 dark:bg-red-900/30 dark:bg-red-900 rounded-full">
                <XCircle className="h-6 w-6 text-destructive dark:text-red-400" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">{translate("loginAttempts.stats.failed")}</p>
                <p className="text-2xl font-bold">{failedCount}</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Main Table Card */}
      <TablePageCard
        title={translate("sidebar.loginAttempts")}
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
        <DataTable<LoginAttemptRow>
          {...server.tableProps}
          search={server.search}
          data={filteredRows}
          columns={columns}
          initialSortKey="attemptedAt"
          searchPlaceholder={translate("loginAttempts.searchPlaceholder")}
          showRowNumbers
          rowNumberHeader="#"
          serverPage={pagination?.page ?? 1}
          serverTotalPages={pagination?.totalPages ?? 1}
          serverTotal={pagination?.total ?? 0}
          serverLoading={loading && !hasData}
          filters={
            <div className="flex gap-2 flex-wrap items-center">
              <label className="text-sm text-muted-foreground">{translate("common.date.from")}</label>
              <Input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="h-9 w-auto text-sm"
              />
              <label className="text-sm text-muted-foreground">{translate("common.date.to")}</label>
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
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-[200px]">
                  <SelectValue placeholder={translate("loginAttempts.filters.placeholder")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">{translate("loginAttempts.filters.allStatuses")}</SelectItem>
                  <SelectItem value={AuditStatus.SUCCESS}>
                    {translateStatusOneWord(AuditStatus.SUCCESS, translate, AuditStatus.SUCCESS)}
                  </SelectItem>
                  <SelectItem value="PENDING_VERIFICATION">
                    {translateStatusOneWord("PENDING_VERIFICATION", translate, AuditStatus.PENDING)}
                  </SelectItem>
                  <SelectItem value="VERIFIED">
                    {translateStatusOneWord("VERIFIED", translate, "VERIFIED")}
                  </SelectItem>
                  <SelectItem value="FAILED_CREDENTIALS">
                    {translateStatusOneWord("FAILED_CREDENTIALS", translate, "FAILED")}
                  </SelectItem>
                  <SelectItem value="FAILED_OTP">
                    {translateStatusOneWord("FAILED_OTP", translate, "FAILED")}
                  </SelectItem>
                  <SelectItem value="EXPIRED">
                    {translateStatusOneWord("EXPIRED", translate, "EXPIRED")}
                  </SelectItem>
                  <SelectItem value="PENDING_APPROVAL">
                    {translateStatusOneWord("PENDING_APPROVAL", translate, AuditStatus.PENDING)}
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
          }
        />
      </TablePageCard>
    </>
  );
}

export default function LoginAttemptsPage() {
  return (
    <div className="min-h-screen bg-background px-4 py-6">
      <LoginAttemptsTable />
    </div>
  );
}

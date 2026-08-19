"use client";

import { useMemo, useState } from "react";
import { gql, useQuery } from "@apollo/client";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { COMMON_TABLE_HEADERS, DataTable, type DataTableColumn } from "@/components/data-table";
import { useI18n } from "@/components/providers/i18n-provider";
import { Calendar, RefreshCw } from "lucide-react";
import { StatusBadge } from "@/components/ui/status-badge";
import { translateStatusOneWord, getCurrentMonthRange } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const LOGIN_ATTEMPTS_QUERY = gql`
  query LoginAttempts($limit: Int, $offset: Int, $status: String, $username: String) {
    loginAttempts(limit: $limit, offset: $offset, status: $status, username: $username) {
      attempts {
        id
        mobileUserId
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
        otpSentAt
        attemptedAt
        mobileUser {
          id
          username
          phoneNumber
          customerNumber
          context
        }
      }
      total
    }
  }
`;

type LoginAttemptRow = {
  id: string;
  username?: string | null;
  context?: string | null;
  deviceName?: string | null;
  deviceModel?: string | null;
  ipAddress?: string | null;
  attemptType: string;
  status: string;
  failureReason?: string | null;
  attemptedAt: string;
  mobileUser?: {
    phoneNumber?: string | null;
    customerNumber?: string | null;
  } | null;
};

function mapLoginAttempts(data: any): LoginAttemptRow[] {
  return (data?.loginAttempts?.attempts ?? []).map((attempt: any) => ({
    id: attempt.id,
    username: attempt.username,
    context: attempt.context,
    deviceName: attempt.deviceName,
    deviceModel: attempt.deviceModel,
    ipAddress: attempt.ipAddress,
    attemptType: attempt.attemptType,
    status: attempt.status,
    failureReason: attempt.failureReason,
    attemptedAt: attempt.attemptedAt,
    mobileUser: attempt.mobileUser,
  }));
}



type LoginAttemptsTableProps = {
  context?: "MOBILE_BANKING" | "WALLET";
  title: string;
  searchPlaceholder?: string;
};

export function LoginAttemptsTable({
  context,
  title,
  searchPlaceholder,
}: LoginAttemptsTableProps) {
  const { translate } = useI18n();
  const { data, loading, error, refetch } = useQuery(LOGIN_ATTEMPTS_QUERY, {
    variables: { limit: 100, offset: 0 },
  });

  const defaultRange = getCurrentMonthRange();
  const [dateFrom, setDateFrom] = useState(defaultRange.from);
  const [dateTo, setDateTo] = useState(defaultRange.to);

  const rows = mapLoginAttempts(data);
  
  // Filter by context if provided
  const contextFilteredRows = context 
    ? rows.filter(row => row.context === context)
    : rows;

  const filteredRows = useMemo(() => {
    if (!dateFrom && !dateTo) return contextFilteredRows;
    const from = dateFrom ? new Date(dateFrom) : null;
    const to = dateTo ? new Date(dateTo) : null;
    if (to) to.setHours(23, 59, 59, 999);
    return contextFilteredRows.filter((r) => {
      if (!r.attemptedAt) return true;
      const d = new Date(r.attemptedAt);
      if (from && d < from) return false;
      if (to && d > to) return false;
      return true;
    });
  }, [contextFilteredRows, dateFrom, dateTo]);

  const columns: DataTableColumn<LoginAttemptRow>[] = [
    {
      id: "attemptedAt",
      header: translate("common.table.columns.dateTime"),
      accessor: (row) => (
        <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
          <Calendar size={16} />
          {new Date(row.attemptedAt).toLocaleString(undefined, {
            year: "numeric",
            month: "short",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
          })}
        </div>
      ),
      sortKey: "attemptedAt",
      alignCenter: true,
    },
    {
      id: "username",
      header: translate("common.table.columns.usernamePhone"),
      accessor: (row) => row.username || row.mobileUser?.phoneNumber || "-",
      sortKey: "username",
    },
    {
      id: "context",
      header: translate("common.table.columns.context"),
      accessor: (row) => row.context || "-",
      sortKey: "context",
    },
    {
      id: "deviceName",
      header: translate("common.table.columns.device"),
      accessor: (row) => {
        const name = row.deviceName || "Unknown";
        const model = row.deviceModel;
        return model ? `${name} (${model})` : name;
      },
    },
    {
      id: "ipAddress",
      header: translate("common.table.columns.ipAddress"),
      accessor: (row) => row.ipAddress || "-",
    },
    {
      id: "status",
      header: COMMON_TABLE_HEADERS.status,
      accessor: (row) => (
        <StatusBadge
          status={row.status}
          label={translateStatusOneWord(row.status, translate, "UNKNOWN")}
        />
      ),
      sortKey: "status",
      alignCenter: true,
    },
    {
      id: "failureReason",
      header: translate("common.table.columns.failureReason"),
      accessor: (row) => row.failureReason || "-",
    },
  ];

  if (loading) {
    return (
      <Card>
        <CardContent className="pt-6">
          <p className="text-center text-muted-foreground">{translate("loginAttempts.loading")}</p>
        </CardContent>
      </Card>
    );
  }

  if (error) {
    return (
      <Card>
        <CardContent className="pt-6">
          <p className="text-center text-destructive">
            {translate("loginAttempts.error").replace("{error}", error.message)}
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <CardTitle>{title}</CardTitle>
            <Button variant="outline" className="text-muted-foreground" size="sm" onClick={() => void refetch()} disabled={loading}>
              <RefreshCw size={16} className={`mr-2 ${loading ? 'animate-spin' : ''}`} />
              {translate("common.actions.refresh")}
            </Button>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <label className="text-sm text-muted-foreground">{translate("common.date.from")}</label>
            <Input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="h-8 w-auto text-sm"
            />
            <label className="text-sm text-muted-foreground">{translate("common.date.to")}</label>
            <Input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="h-8 w-auto text-sm"
            />
            <Button
              variant="outline"
              size="sm"
              className="h-8"
              onClick={() => {
                const range = getCurrentMonthRange();
                setDateFrom(range.from);
                setDateTo(range.to);
              }}
            >
              {translate("common.date.thisMonth")}
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <DataTable
          columns={columns}
          data={filteredRows}
          searchPlaceholder={searchPlaceholder ?? translate("loginAttempts.searchPlaceholder")}
          showRowNumbers
          rowNumberHeader={translate("common.table.columns.index")}
        />
      </CardContent>
    </Card>
  );
}

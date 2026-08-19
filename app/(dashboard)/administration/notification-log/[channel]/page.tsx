"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useParams, notFound } from "next/navigation";
import { gql, useQuery } from "@apollo/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TablePageCard } from "@/components/ui/table-page-card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DataTable, type DataTableColumn } from "@/components/data-table";
import { StatusBadge } from "@/components/ui/status-badge";
import { useI18n } from "@/components/providers/i18n-provider";
import { useServerTable } from "@/hooks/use-server-table";
import { useDisplayData } from "@/hooks/use-display-data";
import { getCurrentMonthRange } from "@/lib/utils";
import { Calendar, RefreshCw, ArrowLeft, History } from "lucide-react";

const GET_PUSH_NOTIFICATION_LOGS = gql`
  query GetPushNotificationLogs(
    $page: Int
    $pageSize: Int
    $status: String
    $search: String
    $startDate: String
    $endDate: String
  ) {
    pushNotificationLogs(
      page: $page
      pageSize: $pageSize
      status: $status
      search: $search
      startDate: $startDate
      endDate: $endDate
    ) {
      data {
        id
        type
        title
        body
        status
        sentAt
        deliveredAt
        readAt
        failedAt
        failureReason
        createdAt
        mobileUserId
        mobileUser {
          id
          username
          phoneNumber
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

const GET_SMS_NOTIFICATION_LOGS = gql`
  query GetSMSNotificationLogs(
    $page: Int
    $pageSize: Int
    $status: String
    $search: String
    $startDate: String
    $endDate: String
  ) {
    smsNotificationLogs(
      page: $page
      pageSize: $pageSize
      status: $status
      search: $search
      startDate: $startDate
      endDate: $endDate
    ) {
      data {
        id
        userId
        msisdn
        message
        status
        sentAt
        attemptCount
        details
        createdAt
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

const GET_EMAIL_NOTIFICATION_LOGS = gql`
  query GetEmailNotificationLogs(
    $page: Int
    $pageSize: Int
    $status: String
    $search: String
    $startDate: String
    $endDate: String
  ) {
    emailNotificationLogs(
      page: $page
      pageSize: $pageSize
      status: $status
      search: $search
      startDate: $startDate
      endDate: $endDate
    ) {
      data {
        id
        to
        subject
        status
        sentAt
        attemptCount
        details
        createdAt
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

type Channel = "push" | "sms" | "email";

type PushRow = {
  id: string;
  type: string;
  title: string;
  body: string;
  status: string;
  sentAt?: string | null;
  deliveredAt?: string | null;
  readAt?: string | null;
  failedAt?: string | null;
  failureReason?: string | null;
  createdAt: string;
  mobileUserId: number;
  mobileUser?: { id: number; username?: string | null; phoneNumber?: string | null } | null;
};

type SMSRow = {
  id: string;
  userId: number;
  msisdn: string;
  message: string;
  status: string;
  sentAt?: string | null;
  attemptCount: number;
  details?: any;
  createdAt: string;
};

type EmailRow = {
  id: string;
  to: string;
  subject: string;
  status: string;
  sentAt?: string | null;
  attemptCount: number;
  details?: any;
  createdAt: string;
};

type Row = PushRow | SMSRow | EmailRow;

const CHANNELS: Channel[] = ["push", "sms", "email"];

const PUSH_STATUSES = ["PENDING", "SENT", "DELIVERED", "FAILED", "READ"];
const SMS_EMAIL_STATUSES = ["ready", "sent", "failed"];

function isChannel(value: string): value is Channel {
  return CHANNELS.includes(value as Channel);
}

function formatTime(value?: string | null) {
  if (!value) return "-";
  try {
    const date = new Date(value);
    if (isNaN(date.getTime())) return value;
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
    return value;
  }
}

function getFailureReason(details?: any) {
  if (!details) return "-";
  if (typeof details === "object" && details.error) return String(details.error);
  return "-";
}

export default function NotificationLogChannelPage() {
  const params = useParams<{ channel: string }>();
  const { translate } = useI18n();
  const [refreshing, setRefreshing] = useState(false);

  const channelParam = params.channel;
  if (!channelParam || !isChannel(channelParam)) {
    notFound();
  }
  const channel: Channel = channelParam;

  const defaultRange = getCurrentMonthRange();
  const [dateFrom, setDateFrom] = useState(defaultRange.from);
  const [dateTo, setDateTo] = useState(defaultRange.to);
  const [statusFilter, setStatusFilter] = useState<string>("ALL");

  const server = useServerTable(20);

  const query =
    channel === "push"
      ? GET_PUSH_NOTIFICATION_LOGS
      : channel === "sms"
      ? GET_SMS_NOTIFICATION_LOGS
      : GET_EMAIL_NOTIFICATION_LOGS;

  const { data, loading, error, refetch } = useQuery(query, {
    variables: {
      page: server.vars.page,
      pageSize: server.vars.pageSize,
      status: statusFilter === "ALL" ? undefined : statusFilter,
      search: server.vars.search,
      startDate: dateFrom || undefined,
      endDate: dateTo || undefined,
    },
  });

  const resultKey =
    channel === "push"
      ? "pushNotificationLogs"
      : channel === "sms"
      ? "smsNotificationLogs"
      : "emailNotificationLogs";

  const rawRows = useMemo(() => {
    const result = (data as any)?.[resultKey];
    return (result?.data ?? []) as Row[];
  }, [data, resultKey]);

  const { data: rows, hasData } = useDisplayData(rawRows);
  const pagination = (data as any)?.[resultKey]?.pagination;

  const statusOptions = channel === "push" ? PUSH_STATUSES : SMS_EMAIL_STATUSES;

  const columns: DataTableColumn<Row>[] = useMemo(() => {
    const timeColumn: DataTableColumn<Row> = {
      id: "createdAt",
      header: translate("notificationLog.columns.time"),
      accessor: (row) => formatTime(row.createdAt),
      sortKey: "createdAt",
    };

    if (channel === "push") {
      return [
        timeColumn,
        {
          id: "type",
          header: translate("notificationLog.columns.type"),
          accessor: (row) => <span className="text-xs">{(row as PushRow).type}</span>,
        },
        {
          id: "title",
          header: translate("notificationLog.columns.title"),
          accessor: (row) => (
            <div className="max-w-xs">
              <div className="text-sm truncate font-medium" title={(row as PushRow).title}>
                {(row as PushRow).title}
              </div>
              <div className="text-xs text-muted-foreground truncate" title={(row as PushRow).body}>
                {(row as PushRow).body}
              </div>
            </div>
          ),
        },
        {
          id: "mobileUser",
          header: translate("notificationLog.columns.recipient"),
          accessor: (row) => {
            const user = (row as PushRow).mobileUser;
            return (
              <div className="text-sm">
                {user?.username ? <div>{user.username}</div> : <div>User #{(row as PushRow).mobileUserId}</div>}
                {user?.phoneNumber && <div className="text-xs text-muted-foreground">{user.phoneNumber}</div>}
              </div>
            );
          },
        },
        {
          id: "status",
          header: translate("notificationLog.columns.status"),
          accessor: (row) => <StatusBadge status={(row as PushRow).status} />,
          alignCenter: true,
        },
        {
          id: "failureReason",
          header: translate("notificationLog.columns.failureReason"),
          accessor: (row) => (
            <span className="text-xs text-muted-foreground">
              {(row as PushRow).failureReason || "-"}
            </span>
          ),
        },
      ];
    }

    if (channel === "sms") {
      return [
        timeColumn,
        {
          id: "msisdn",
          header: translate("notificationLog.columns.msisdn"),
          accessor: (row) => <span className="text-sm font-medium">{(row as SMSRow).msisdn}</span>,
        },
        {
          id: "message",
          header: translate("notificationLog.columns.message"),
          accessor: (row) => (
            <div className="max-w-xs text-sm truncate" title={(row as SMSRow).message}>
              {(row as SMSRow).message}
            </div>
          ),
        },
        {
          id: "status",
          header: translate("notificationLog.columns.status"),
          accessor: (row) => <StatusBadge status={(row as SMSRow).status} />,
          alignCenter: true,
        },
        {
          id: "attemptCount",
          header: translate("notificationLog.columns.attempts"),
          accessor: (row) => <span className="text-sm">{(row as SMSRow).attemptCount}</span>,
          alignCenter: true,
        },
        {
          id: "failureReason",
          header: translate("notificationLog.columns.failureReason"),
          accessor: (row) => (
            <span className="text-xs text-muted-foreground">
              {getFailureReason((row as SMSRow).details)}
            </span>
          ),
        },
      ];
    }

    return [
      timeColumn,
      {
        id: "to",
        header: translate("notificationLog.columns.recipient"),
        accessor: (row) => <span className="text-sm font-medium">{(row as EmailRow).to}</span>,
      },
      {
        id: "subject",
        header: translate("notificationLog.columns.subject"),
        accessor: (row) => (
          <div className="max-w-xs text-sm truncate" title={(row as EmailRow).subject}>
            {(row as EmailRow).subject}
          </div>
        ),
      },
      {
        id: "status",
        header: translate("notificationLog.columns.status"),
        accessor: (row) => <StatusBadge status={(row as EmailRow).status} />,
        alignCenter: true,
      },
      {
        id: "attemptCount",
        header: translate("notificationLog.columns.attempts"),
        accessor: (row) => <span className="text-sm">{(row as EmailRow).attemptCount}</span>,
        alignCenter: true,
      },
      {
        id: "failureReason",
        header: translate("notificationLog.columns.failureReason"),
        accessor: (row) => (
          <span className="text-xs text-muted-foreground">
            {getFailureReason((row as EmailRow).details)}
          </span>
        ),
      },
    ];
  }, [channel, translate]);

  const searchPlaceholder = translate(
    channel === "push"
      ? "notificationLog.filters.searchPush"
      : channel === "sms"
      ? "notificationLog.filters.searchSMS"
      : "notificationLog.filters.searchEmail"
  );

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refetch();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <TablePageCard
      title={
        <div className="flex items-center gap-3">
          <History className="h-6 w-6 text-primary" />
          <span>{translate("notificationLog.title")}</span>
          <span className="text-muted-foreground">-</span>
          <span>{translate(`notificationLog.channels.${channel}`)}</span>
        </div>
      }
      controls={
        <div className="flex items-center gap-2 flex-wrap">
          <Button variant="outline" size="sm" asChild>
            <Link href="/administration/notification-log">
              <ArrowLeft className="h-4 w-4 mr-2" />
              {translate("common.actions.back")}
            </Link>
          </Button>
          <Button variant="outline" size="sm" onClick={handleRefresh} disabled={refreshing}>
            <RefreshCw className={`h-4 w-4 mr-2 ${refreshing ? "animate-spin" : ""}`} />
            {translate("common.actions.refresh")}
          </Button>
        </div>
      }
      error={error?.message}
    >
      <DataTable<Row>
        {...server.tableProps}
        search={server.search}
        data={rows}
        columns={columns}
        initialSortKey="createdAt"
        searchPlaceholder={searchPlaceholder}
        showRowNumbers
        rowNumberHeader="#"
        serverPage={server.vars.page}
        serverTotalPages={pagination?.totalPages ?? 1}
        serverTotal={pagination?.total ?? 0}
        serverLoading={loading && !hasData}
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

            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-[160px]">
                <SelectValue placeholder={translate("notificationLog.filters.status")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">
                  {translate("notificationLog.filters.allStatuses")}
                </SelectItem>
                {statusOptions.map((status) => (
                  <SelectItem key={status} value={status}>
                    {translate(`common.status.${status.toLowerCase()}`) ===
                    `common.status.${status.toLowerCase()}`
                      ? status
                      : translate(`common.status.${status.toLowerCase()}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        }
      />
    </TablePageCard>
  );
}

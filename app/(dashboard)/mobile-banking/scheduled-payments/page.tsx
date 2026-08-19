"use client";
import { AuditStatus, AuditUserType } from '@/types/enums';

import React, { useMemo, useState } from "react";
import { gql, useQuery } from "@apollo/client";
import { TablePageCard } from "@/components/ui/table-page-card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import {
    COMMON_TABLE_HEADERS,
    DataTable,
    type DataTableColumn,
} from "@/components/data-table";
import { useI18n } from "@/components/providers/i18n-provider";
import {
    RefreshCw,
    User,
} from "lucide-react";
import { StatusBadge } from "@/components/ui/status-badge";
import { translateStatusOneWord, getCurrentMonthRange } from "@/lib/utils";
import { Input } from "@/components/ui/input";

const GET_SCHEDULED_PAYMENTS = gql`
  query GetScheduledPayments(
    $status: ScheduledPaymentStatus
    $paymentType: TransactionType
    $page: Int
    $pageSize: Int
    $dateFrom: DateTime
    $dateTo: DateTime
  ) {
    scheduledPayments(
      status: $status
      paymentType: $paymentType
      page: $page
      pageSize: $pageSize
      dateFrom: $dateFrom
      dateTo: $dateTo
    ) {
      items {
        id
        name
        paymentType
        transferType
        fromAccountNumber
        toAccountNumber
        billerType
        billerAccountNumber
        amount
        currency
        description
        scheduledFor
        executedAt
        status
        transactionId
        errorMessage
        createdAt
        mobileUser {
          id
          phoneNumber
          profile {
            firstName
            lastName
          }
        }
      }
      totalCount
    }
  }
`;

const STATUS_OPTIONS = [
    { value: "all", label: "All Statuses" },
    { value: AuditStatus.PENDING, label: "Pending" },
    { value: "PROCESSING", label: "Processing" },
    { value: "COMPLETED", label: "Completed" },
    { value: "FAILED", label: "Failed" },
    { value: "CANCELLED", label: "Cancelled" },
];

const PAYMENT_TYPE_OPTIONS = [
    { value: "all", label: "All Types" },
    { value: "TRANSFER", label: "Transfer" },
    { value: "BILL_PAYMENT", label: "Bill Payment" },
];

type ScheduledPaymentRow = {
    id: string;
    name: string;
    paymentType: string;
    transferType?: string;
    fromAccountNumber?: string;
    toAccountNumber?: string;
    billerType?: string;
    billerAccountNumber?: string;
    amount: string;
    currency: string;
    description?: string;
    scheduledFor: string;
    executedAt?: string;
    status: string;
    transactionId?: string;
    errorMessage?: string;
    createdAt: string;
    mobileUser?: {
        id: number;
        phoneNumber?: string;
        profile?: {
            firstName?: string;
            lastName?: string;
        };
    };
};

export default function ScheduledPaymentsPage() {
    const { translate } = useI18n();
    const [statusFilter, setStatusFilter] = React.useState<string>("all");
    const [typeFilter, setTypeFilter] = React.useState<string>("all");
    const [isRefreshing, setIsRefreshing] = React.useState(false);

    const defaultRange = getCurrentMonthRange();
    const [dateFrom, setDateFrom] = React.useState(defaultRange.from);
    const [dateTo, setDateTo] = React.useState(defaultRange.to);

    const { data, loading, error, refetch } = useQuery(GET_SCHEDULED_PAYMENTS, {
        variables: {
            status: statusFilter === "all" ? undefined : statusFilter,
            paymentType: typeFilter === "all" ? undefined : typeFilter,
            page: 1,
            pageSize: 100,
            dateFrom: dateFrom ? new Date(dateFrom).toISOString() : undefined,
            dateTo: dateTo ? new Date(dateTo + "T23:59:59.999Z").toISOString() : undefined,
        },
    });

    const rows = (data?.scheduledPayments?.items ?? []) as ScheduledPaymentRow[];

    // Server-side date filtering is now handled by GraphQL
    const filteredRows = rows;

    const columns: DataTableColumn<ScheduledPaymentRow>[] = [
        {
            id: "name",
            header: COMMON_TABLE_HEADERS.name,
            accessor: (row) => <span className="font-medium">{row.name}</span>,
            sortKey: "name",
        },
        {
            id: "user",
            header: COMMON_TABLE_HEADERS.user,
            accessor: (row) => {
                const user = row.mobileUser;
                if (!user) return "-";
                const name = user.profile?.firstName
                    ? `${user.profile.firstName} ${user.profile.lastName || ""}`
                    : user.phoneNumber || "Unknown";
                return (
                    <div className="flex items-center gap-2">
                        <User className="h-4 w-4 text-muted-foreground" />
                        <span>{name}</span>
                    </div>
                );
            },
        },
        {
            id: "paymentType",
            header: COMMON_TABLE_HEADERS.type,
            accessor: (row) => (
                <Badge variant="outline" className="text-xs">
                    {row.paymentType === "TRANSFER" ? "Transfer" : "Bill Payment"}
                </Badge>
            ),
            alignCenter: true,
        },
        {
            id: "transactionId",
            header: "Transaction Ref",
            accessor: (row) => (
                <span className="font-mono text-sm">{row.transactionId ?? "-"}</span>
            ),
        },
        {
            id: "amount",
            header: COMMON_TABLE_HEADERS.amount,
            accessor: (row) => (
                <span className="font-medium">
                    {row.amount} {row.currency}
                </span>
            ),
            sortKey: "amount",
            alignRight: true,
        },
        {
            id: "fromAccountNumber",
            header: COMMON_TABLE_HEADERS.fromAccount,
            accessor: (row) => (
                <span className="font-mono">{row.fromAccountNumber ?? "-"}</span>
            ),
        },
        {
            id: "toAccountNumber",
            header: COMMON_TABLE_HEADERS.toAccount,
            accessor: (row) => (
                <span className="font-mono">
                    {row.toAccountNumber || row.billerAccountNumber || "-"}
                </span>
            ),
        },
        {
            id: "scheduledFor",
            header: "Scheduled For",
            accessor: (row) => new Date(row.scheduledFor).toLocaleString(),
            sortKey: "scheduledFor",
            alignCenter: true,
        },
        {
            id: "status",
            header: COMMON_TABLE_HEADERS.status,
            accessor: (row) => (
                <StatusBadge status={row.status} label={translateStatusOneWord(row.status, translate, "UNKNOWN")} />
            ),
            sortKey: "status",
            alignCenter: true,
        },
        {
            id: "executedAt",
            header: "Executed At",
            accessor: (row) =>
                row.executedAt ? new Date(row.executedAt).toLocaleString() : "-",
            alignCenter: true,
        },
    ];

    const handleRefresh = async () => {
        setIsRefreshing(true);
        try {
            await refetch();
        } finally {
            setIsRefreshing(false);
        }
    };

    return (
        <TablePageCard
            title={translate("sidebar.scheduledPayments")}
            controls={
                <Button
                    variant="outline"
                    size="sm"
                    onClick={handleRefresh}
                    disabled={isRefreshing}
                >
                    <RefreshCw
                        className={`mr-2 h-4 w-4 ${isRefreshing ? "animate-spin" : ""}`}
                    />
                    {translate("common.actions.refresh")}
                </Button>
            }
            error={error ? `${translate("common.state.error")}: ${error.message}` : undefined}
        >
            {loading && (
                <p className="text-sm text-muted-foreground">
                    {translate("common.state.loading")}
                </p>
            )}
            {!loading && !error && (
                <DataTable<ScheduledPaymentRow>
                    data={filteredRows}
                    columns={columns}
                    searchableKeys={[
                        "name",
                        "fromAccountNumber",
                        "toAccountNumber",
                        "status",
                    ]}
                    initialSortKey="scheduledFor"
                    initialSortDirection="desc"
                    pageSize={10}
                    searchPlaceholder={
                        translate("common.actions.search") || "Search scheduled payments..."
                    }
                    showRowNumbers
                    rowNumberHeader="#"
                    filters={
                        <div className="flex items-center gap-2 flex-wrap">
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
                                <SelectTrigger className="w-40">
                                    <SelectValue placeholder="Filter by status" />
                                </SelectTrigger>
                                <SelectContent>
                                    {STATUS_OPTIONS.map((option) => (
                                        <SelectItem key={option.value} value={option.value}>
                                            {option.label}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            <Select value={typeFilter} onValueChange={setTypeFilter}>
                                <SelectTrigger className="w-40">
                                    <SelectValue placeholder="Filter by type" />
                                </SelectTrigger>
                                <SelectContent>
                                    {PAYMENT_TYPE_OPTIONS.map((option) => (
                                        <SelectItem key={option.value} value={option.value}>
                                            {option.label}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                    }
                />
            )}
        </TablePageCard>
    );
}

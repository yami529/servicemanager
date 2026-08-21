"use client";
import { AuditStatus, AuditUserType } from '@/types/enums';

import React from "react";
import { gql, useQuery } from "@apollo/client";
import { TablePageCard } from "@/components/ui/table-page-card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RowActionsMenu } from "@/components/ui/row-actions-menu";
import {
  COMMON_TABLE_HEADERS,
  DataTable,
  type DataTableColumn,
} from "@/components/data-table";
import { useI18n } from "@/components/providers/i18n-provider";
import {
  RefreshCw,
  History,
} from "lucide-react";
import { StatusBadge } from "@/components/ui/status-badge";
import { translateStatusOneWord, getCurrentMonthRange } from "@/lib/utils";
import { toast } from "sonner";
import * as XLSX from "xlsx";

const TRANSFER_TYPE_OPTIONS = [
  { value: "FDH_BANK", label: "FDH Bank" },
  { value: "EXTERNAL_BANK", label: "External Bank" },
  { value: "FDH_WALLET", label: "FDH Wallet" },
  { value: "EXTERNAL_WALLET", label: "External Wallet" },
] as const;

function getTransferTypeLabel(value?: string | null): string {
  if (!value) return "-";
  return (
    TRANSFER_TYPE_OPTIONS.find((item) => item.value === value)?.label || value
  );
}

const GET_MOBILE_BANKING_TRANSACTIONS = gql`
  query GetMobileBankingTransactions(
    $filter: TransactionFilterInput
    $page: Int!
    $limit: Int!
  ) {
    proxyTransactions(filter: $filter, page: $page, limit: $limit) {
      totalCount
      pageInfo {
        hasNextPage
        hasPreviousPage
        currentPage
        totalPages
      }
      transactions {
        id
        reference
        type
        source
        status
        transferType
        transferContext
        amount
        currency
        description
        fromAccountNumber
        toAccountNumber
        createdAt
        t24Response
      }
    }
  }
`;

const GET_TRANSACTION_HISTORY = gql`
  query GetTransactionHistory($id: ID!) {
    proxyTransaction(id: $id) {
      id
      reference
      status
      statusHistory {
        id
        fromStatus
        toStatus
        reason
        retryNumber
        createdAt
      }
    }
  }
`;

type TransactionRow = {
  id: string;
  reference: string;
  type: string;
  source: string;
  status: string;
  transferType?: string | null;
  transferContext?: string | null;
  amount: string | number;
  currency: string;
  description: string;
  fromAccountNumber?: string | null;
  toAccountNumber?: string | null;
  createdAt: string;
  t24Response?: any;
};

const T24ResponseViewer = ({ response }: { response: any }) => {
  const { translate } = useI18n();
  if (!response) return null;

  const isSuccess = response.success === true;
  const message = response.message || (isSuccess ? "Success" : translate("transactions.t24Response.failed"));
  const t24Ref = response.t24Reference || response.id || response.header?.id;
  const extRef = response.externalReference || response.header?.uniqueIdentifier;
  const errorCode = response.errorCode || response.code;

  return (
    <div className="space-y-3 rounded-md border p-3 bg-muted/30">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          {translate("transactions.t24Response.status")}
        </span>
        <Badge variant={isSuccess ? "default" : "destructive"} className="text-[10px] px-1.5 h-5">
          {isSuccess ? AuditStatus.SUCCESS : "FAILED"}
        </Badge>
      </div>

      <div className="space-y-2">
        <div className="text-sm font-medium leading-tight">{message}</div>

        <div className="grid grid-cols-2 gap-2 pt-1">
          {t24Ref && (
            <div className="space-y-0.5">
              <span className="text-[10px] text-muted-foreground uppercase">{translate("transactions.t24Response.reference")}</span>
              <div className="text-xs font-mono truncate" title={t24Ref}>{t24Ref}</div>
            </div>
          )}
          {extRef && (
            <div className="space-y-0.5">
              <span className="text-[10px] text-muted-foreground uppercase">{translate("transactions.t24Response.externalReference")}</span>
              <div className="text-xs font-mono truncate" title={extRef}>{extRef}</div>
            </div>
          )}
          {errorCode && (
            <div className="space-y-0.5">
              <span className="text-[10px] text-muted-foreground uppercase">{translate("transactions.t24Response.errorCode")}</span>
              <div className="text-xs font-mono text-destructive">{errorCode}</div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

type TransactionHistoryRow = {
  id: string;
  fromStatus: string;
  toStatus: string;
  reason?: string | null;
  retryNumber?: number | null;
  createdAt: string;
};

export default function MobileBankingTransactionsPage() {
  const { translate } = useI18n();
  const [isRefreshing, setIsRefreshing] = React.useState(false);
  const [detailsOpen, setDetailsOpen] = React.useState(false);
  const [selectedTransaction, setSelectedTransaction] = React.useState<any>(null);

  const defaultRange = getCurrentMonthRange();
  const [dateFrom, setDateFrom] = React.useState(defaultRange.from);
  const [dateTo, setDateTo] = React.useState(defaultRange.to);

  const { data, loading, error, refetch } = useQuery(
    GET_MOBILE_BANKING_TRANSACTIONS,
    {
      variables: {
        filter: {
          context: "MOBILE_BANKING",
          dateFrom: dateFrom ? new Date(dateFrom).toISOString() : undefined,
          dateTo: dateTo ? new Date(dateTo + "T23:59:59.999Z").toISOString() : undefined,
        },
        page: 1,
        limit: 50,
      },
    }
  );

  const rows = (data?.proxyTransactions?.transactions ?? []) as TransactionRow[];

  const columns: DataTableColumn<TransactionRow>[] = [
    {
      id: "reference",
      header: COMMON_TABLE_HEADERS.reference,
      accessor: (row) => (
        <span className="font-mono font-medium">{row.reference}</span>
      ),
      sortKey: "reference",
    },
    {
      id: "description",
      header: COMMON_TABLE_HEADERS.description,
      accessor: (row) => (
        <span className="text-sm text-muted-foreground truncate max-w-[200px]" title={row.description || ""}>
          {row.description || "-"}
        </span>
      ),
      sortKey: "description",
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
      id: "type",
      header: COMMON_TABLE_HEADERS.type,
      accessor: (row) => (
        <Badge variant="outline" className="text-xs">
          {row.type?.replace(/_/g, " ").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())}
        </Badge>
      ),
      sortKey: "type",
      alignCenter: true,
    },
    {
      id: "transferType",
      header: COMMON_TABLE_HEADERS.transactionType,
      accessor: (row) => getTransferTypeLabel(row.transferType),
      sortKey: "transferType",
      alignCenter: true,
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
        <span className="font-mono">{row.toAccountNumber ?? "-"}</span>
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
      id: "createdAt",
      header: COMMON_TABLE_HEADERS.createdAt,
      accessor: (row) => new Date(row.createdAt).toLocaleString(),
      sortKey: "createdAt",
      alignCenter: true,
    },
    {
      id: "actions",
      header: COMMON_TABLE_HEADERS.actions,
      accessor: (row) => (
        <RowActionsMenu actions={[
          { label: translate("common.actions.details"), icon: <History className="h-4 w-4" />, onClick: () => { setSelectedTransaction(row); setDetailsOpen(true); } },
        ]} />
      ),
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

const handleExportExcel = () => {
  console.log("EXPORT BUTTON CLICKED");
  console.log("ROWS:", rows);
  console.log("ROW COUNT:", rows?.length);

  if (!rows || rows.length === 0) {
    toast.error("There are no transactions to export.");
    return;
  }

  try {
    const exportData = rows.map((row) => ({
      "Transaction ID": row.id ?? "",
      "Reference": row.reference ?? "",
      "Description": row.description ?? "",
      "Status": row.status ?? "",
      "Type": row.type ?? "",
      "Transaction Type": getTransferTypeLabel(row.transferType),
      "From Account": row.fromAccountNumber ?? "",
      "To Account": row.toAccountNumber ?? "",
      "Amount": Number(row.amount) || 0,
      "Currency": row.currency ?? "",
      "Date": row.createdAt
        ? new Date(row.createdAt).toLocaleString()
        : "",
    }));

    console.log("EXPORT DATA:", exportData);

    const worksheet = XLSX.utils.json_to_sheet(exportData);
    const workbook = XLSX.utils.book_new();

    XLSX.utils.book_append_sheet(
      workbook,
      worksheet,
      "Transactions"
    );

    XLSX.writeFile(
      workbook,
      `transactions_${dateFrom || "all"}_to_${dateTo || "all"}.xlsx`
    );

    console.log("EXPORT COMPLETED");
    toast.success("Transactions exported successfully.");
  } catch (error) {
    console.error("EXPORT ERROR:", error);
    toast.error("Failed to export transactions.");
  }
};
  return (
    <>
    <TablePageCard
      title={translate("sidebar.transactions")}
     controls={
  <div className="flex items-center gap-2">

<div className="flex items-center gap-2">
  <Button
    type="button"
    variant="outline"
    size="sm"
    onClick={() => {
      console.log("EXPORT EXCEL BUTTON CLICKED");
      handleExportExcel();
    }}
  >
    Export Excel
  </Button>

  <Button
    variant="outline"
    size="sm"
    onClick={handleRefresh}
    disabled={isRefreshing}
  >
    <RefreshCw
      className={`mr-2 h-4 w-4 ${
        isRefreshing ? "animate-spin" : ""
      }`}
    />
    {translate("common.actions.refresh")}
  </Button>
</div>
  </div>
}
      error={error ? `${translate("common.state.error")}: ${error.message}` : undefined}
    >
      <DataTable<TransactionRow>
        data={rows}
        columns={columns}
        searchableKeys={[
          "reference",
          "status",
          "type",
          "fromAccountNumber",
          "toAccountNumber",
          "description",
        ]}
        initialSortKey="createdAt"
        initialSortDirection="desc"
        pageSize={10}
        searchPlaceholder={
          translate("transactions.searchPlaceholder")
        }
        showRowNumbers
        rowNumberHeader="#"
        filters={
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <label className="text-sm text-muted-foreground">{translate("common.date.from")}</label>
              <Input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="h-8 w-auto text-sm"
              />
            </div>
            <div className="flex items-center gap-2">
              <label className="text-sm text-muted-foreground">{translate("common.date.to")}</label>
              <Input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="h-8 w-auto text-sm"
              />
            </div>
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
        }
      />
    </TablePageCard>


      <Dialog
        open={detailsOpen}
        onOpenChange={(open) => {
          setDetailsOpen(open);
          if (!open) {
            setSelectedTransaction(null);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{translate("common.actions.details")}</DialogTitle>
            <DialogDescription>
              {translate("sidebar.transactions")} #{selectedTransaction?.reference || ""}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-2">
              <Label>{translate("common.table.columns.reference")}</Label>
              <div className="text-sm font-mono rounded-md border px-3 py-2 bg-muted/50">
                {selectedTransaction?.reference || "-"}
              </div>
            </div>

            <div className="space-y-2">
              <Label>{translate("common.table.columns.description")}</Label>
              <div className="text-sm rounded-md border px-3 py-2 bg-muted/50">
                {selectedTransaction?.description || "-"}
              </div>
            </div>

            {selectedTransaction?.t24Response && (
              <div className="space-y-2">
                <Label>{translate("transactions.t24Response.title")}</Label>
                <T24ResponseViewer response={selectedTransaction.t24Response} />
              </div>
            )}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDetailsOpen(false)}>
              {translate("common.actions.close")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

"use client";

import { useState, useMemo } from "react";
import { useQuery, gql } from "@apollo/client";
import Link from "next/link";
import { TablePageCard } from "@/components/ui/table-page-card";
import { Button } from "@/components/ui/button";
import { FdhActionButton } from "@/components/ui/fdh-action-button";
import { Badge } from "@/components/ui/badge";
import { COMMON_TABLE_HEADERS, DataTable, type DataTableColumn } from "@/components/data-table";
import {
  CheckCircle,
  Calendar,
  RefreshCw,
  Eye,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { getCurrentMonthRange } from "@/lib/utils";
import { useI18n } from "@/components/providers/i18n-provider";
import { useServerTable } from "@/hooks/use-server-table";
import { useDisplayData } from "@/hooks/use-display-data";

const PENDING_KYC_QUERY = gql`
  query PendingKycVerifications($page: Int, $pageSize: Int, $search: String) {
    pendingKycVerifications(page: $page, pageSize: $pageSize, search: $search) {
      data {
        id
        mobileUserId
        createdAt
        walletTier {
          name
        }
        user {
          username
          phoneNumber
          profile {
            firstName
            lastName
          }
        }
      }
      pagination {
        total
        totalPages
        page
      }
    }
  }
`;

function KycTable() {
  const { translate } = useI18n();
  const server = useServerTable();

  const defaultRange = getCurrentMonthRange();
  const [dateFrom, setDateFrom] = useState(defaultRange.from);
  const [dateTo, setDateTo] = useState(defaultRange.to);

  const { data, loading, error, refetch } = useQuery(PENDING_KYC_QUERY, {
    variables: { ...server.vars },
  });

  const rawKycRecords = data?.pendingKycVerifications?.data as any[] | undefined;
  const { data: kycRecords, hasData } = useDisplayData(rawKycRecords);
  const pagination = data?.pendingKycVerifications?.pagination || { total: 0, totalPages: 1 };

  const filteredKycRecords = useMemo(() => {
    if (!dateFrom && !dateTo) return kycRecords;
    const from = dateFrom ? new Date(dateFrom) : null;
    const to = dateTo ? new Date(dateTo) : null;
    if (to) to.setHours(23, 59, 59, 999);
    return kycRecords.filter((r: any) => {
      const d = new Date(r.createdAt);
      if (from && d < from) return false;
      if (to && d > to) return false;
      return true;
    });
  }, [kycRecords, dateFrom, dateTo]);

  const columns: DataTableColumn<any>[] = [
    {
      id: "customer",
      header: COMMON_TABLE_HEADERS.customerInfo,
      accessor: (row) => (
        <div className="flex flex-col">
          <span className="font-medium text-sm">
            {row.user?.profile?.firstName} {row.user?.profile?.lastName}
          </span>
          <span className="text-xs text-muted-foreground font-mono">
            {row.user?.phoneNumber || row.user?.username}
          </span>
        </div>
      ),
    },
    {
      id: "tier",
      header: translate("sidebar.tiers"),
      accessor: (row) => (
        <Badge variant="outline" className="text-[10px] uppercase font-bold tracking-wider">
          {row.walletTier?.name || "Tier 0"}
        </Badge>
      ),
      alignCenter: true,
    },
    {
      id: "created",
      header: COMMON_TABLE_HEADERS.created,
      accessor: (row) => (
        <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
          <Calendar size={14} />
          <span className="text-xs">
            {new Date(row.createdAt).toLocaleDateString(undefined, {
              year: "numeric",
              month: "short",
              day: "2-digit",
            })}
          </span>
        </div>
      ),
      alignCenter: true,
    },
    {
      id: "actions",
      header: COMMON_TABLE_HEADERS.actions,
      accessor: (row) => (
        <div className="flex gap-2 justify-center">
          <FdhActionButton
            variant="view"
            size="sm"
            asChild
          >
            <Link href={`/wallet/kyc/${row.mobileUserId}`}>
              <Eye className="h-4 w-4 mr-2" />
              {translate("common.actions.details")}
            </Link>
          </FdhActionButton>
        </div>
      ),
    },
  ];

  return (
    <TablePageCard
      title={
        <div>
          <span>{translate("sidebar.kyc")}</span>
          <p className="mt-1 text-sm text-muted-foreground font-normal">
            {translate("wallet.kyc.subtitle")}
            {pagination.total > 0 && ` (${pagination.total} total)`}
          </p>
        </div>
      }
      controls={
        <Button variant="outline" size="sm" className="text-muted-foreground" onClick={() => refetch()} disabled={loading}>
          <RefreshCw size={16} className={`mr-2 ${loading ? 'animate-spin' : ''}`} />
          {translate("common.actions.refresh")}
        </Button>
      }
      error={error?.message}
    >
      {filteredKycRecords.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-12 text-center">
          <div className="bg-green-50 dark:bg-green-900/20 rounded-full p-4 mb-4">
            <CheckCircle size={32} className="text-green-500" />
          </div>
          <h3 className="text-lg font-medium">{translate("common.status.ok")}</h3>
          <p className="text-muted-foreground">{translate("wallet.kyc.noRecords")}</p>
        </div>
      ) : (
        <>
          <DataTable
            data={filteredKycRecords}
            columns={columns}
            showRowNumbers
            rowNumberHeader={translate("common.table.columns.index")}
            {...server.tableProps}
            search={server.search}
            serverPage={pagination?.page ?? 1}
            serverTotalPages={pagination?.totalPages ?? 1}
            serverTotal={pagination?.total ?? 0}
            serverLoading={loading && !hasData}
            filters={
              <>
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
              </>
            }
          />
        </>
      )}
    </TablePageCard>
  );
}

export default function KycVerificationsPage() {
  return <KycTable />;
}

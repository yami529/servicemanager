"use client";

import { useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery, gql } from "@apollo/client";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { COMMON_TABLE_HEADERS, type DataTableColumn } from "@/components/data-table";
import { useI18n } from "@/components/providers/i18n-provider";
import { StatusBadge } from "@/components/ui/status-badge";
import { translateStatusOneWord } from "@/lib/utils";
import { FdhActionButton } from "@/components/ui/fdh-action-button";
import { ServerTablePage, type FilterConfig } from "@/components/ui/server-table-page";
import { useServerTablePage } from "@/hooks/use-server-table-page";
import { RefreshCw } from "lucide-react";

const GET_ACCOUNT_CATEGORIES = gql`
  query GetAccountCategoriesForFilter {
    accountCategories {
      id
      category
      categoryName
    }
  }
`;

const GET_ACCOUNTS = gql`
  query GetMobileUserAccounts($page: Int, $pageSize: Int, $search: String, $status: String, $category: String) {
    allMobileUserAccounts(context: MOBILE_BANKING, page: $page, pageSize: $pageSize, search: $search, status: $status, category: $category) {
      data {
        id
        accountNumber
        accountName
        holderName
        accountType
        currency
        categoryId
        categoryName
        accountStatus
        balance
        workingBalance
        isPrimary
        isActive
        mobileUserId
        createdAt
        updatedAt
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

interface Account {
  id: string;
  accountNumber: string;
  accountName?: string | null;
  holderName?: string | null;
  accountType?: string | null;
  currency: string;
  categoryId?: string | null;
  categoryName?: string | null;
  accountStatus?: string | null;
  balance?: string | null;
  workingBalance?: string | null;
  isPrimary: boolean;
  isActive: boolean;
  mobileUserId: string;
  createdAt: string;
  updatedAt: string;
}

function AccountsTable() {
  useSearchParams();
  const router = useRouter();
  const { translate } = useI18n();
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [categoryFilter, setCategoryFilter] = useState("ALL");

  const table = useServerTablePage();

  const { data: categoriesData } = useQuery(GET_ACCOUNT_CATEGORIES);

  const { data, loading, error, refetch } = useQuery(GET_ACCOUNTS, {
    variables: {
      page: table.vars.page,
      pageSize: table.vars.pageSize,
      search: table.vars.search,
      status: statusFilter !== "ALL" ? statusFilter : undefined,
      category: categoryFilter !== "ALL" ? categoryFilter : undefined,
    },
  });

  const pagination = data?.allMobileUserAccounts?.pagination;
  const accounts: Account[] = data?.allMobileUserAccounts?.data ?? [];

  const columns: DataTableColumn<Account>[] = [
    {
      id: "accountNumber",
      header: COMMON_TABLE_HEADERS.accountNumber,
      accessor: (row) => <span className="font-medium font-mono">{row.accountNumber}</span>,
      sortKey: "accountNumber",
    },
    {
      id: "holderName",
      header: COMMON_TABLE_HEADERS.holderName,
      accessor: (row) => row.holderName || row.accountName || "-",
      sortKey: "holderName",
    },
    {
      id: "type",
      header: COMMON_TABLE_HEADERS.type,
      accessor: (row) => (
        <Badge variant="outline" className="text-xs">
          {row.accountType || translate("common.labels.notAvailable")}
        </Badge>
      ),
    },
    {
      id: "category",
      header: COMMON_TABLE_HEADERS.category,
      accessor: (row) => (
        <div className="text-sm">
          {row.categoryName ? (
            <>
              <div className="font-medium">{row.categoryName}</div>
              {row.categoryId && (
                <div className="text-xs text-muted-foreground">
                  {translate("common.labels.id")}: {row.categoryId}
                </div>
              )}
            </>
          ) : (
            <span className="text-gray-400 italic">{translate("common.labels.notAvailable")}</span>
          )}
        </div>
      ),
    },
    {
      id: "status",
      header: COMMON_TABLE_HEADERS.status,
      accessor: (row) => (
        <div className="flex flex-col gap-1">
          {row.isPrimary && (
            <StatusBadge status="PRIMARY" label={translateStatusOneWord("PRIMARY", translate, "PRIMARY")} tone="info" />
          )}
          {row.accountStatus && (
            <StatusBadge status={row.accountStatus} label={translateStatusOneWord(row.accountStatus, translate, row.accountStatus)} />
          )}
          {!row.isActive && (
            <StatusBadge status="INACTIVE" label={translateStatusOneWord("INACTIVE", translate, "INACTIVE")} />
          )}
        </div>
      ),
      alignCenter: true,
    },
    {
      id: "actions",
      header: COMMON_TABLE_HEADERS.actions,
      accessor: (row) => (
        <div className="flex justify-center">
          <FdhActionButton
            variant="view"
            size="sm"
            onClick={() => router.push(`/mobile-banking/accounts/${row.accountNumber}`)}
          >
            {translate("common.actions.details")}
          </FdhActionButton>
        </div>
      ),
    },
  ];

  const filters: FilterConfig[] = [
    {
      type: "select",
      value: statusFilter,
      options: [
        { value: "ALL", label: translate("common.filters.allStatus") || "All Status" },
        { value: "ACTIVE", label: translate("common.status.active") || "Active" },
        { value: "INACTIVE", label: translate("common.status.inactive") || "Inactive" },
        { value: "PRIMARY", label: translate("common.status.primary") || "Primary" },
      ],
      onChange: (v) => {
        setStatusFilter(v);
        table.tableProps.onPageChange(1);
      },
      width: "w-[160px]",
    },
    {
      type: "select",
      value: categoryFilter,
      options: [
        { value: "ALL", label: translate("common.filters.allCategories") || "All Categories" },
        ...(categoriesData?.accountCategories ?? []).map((cat: any) => ({
          value: cat.category,
          label: cat.categoryName || cat.category,
        })),
      ],
      onChange: (v) => {
        setCategoryFilter(v);
        table.tableProps.onPageChange(1);
      },
      width: "w-[180px]",
    },
  ];

  return (
    <ServerTablePage
      table={table.tableProps}
      title={
        <div>
          <div>{translate("accounts.title")}</div>
          <p className="mt-1 text-sm text-muted-foreground font-normal">
            {translate("accounts.subtitle")}
            {pagination?.total != null && ` ${translate("accounts.totalCount").replace("{count}", pagination.total.toString())}`}
          </p>
        </div>
      }
      data={accounts}
      loading={loading}
      error={error?.message}
      onRefetch={() => void refetch()}
      pagination={pagination ? { page: pagination.page, totalPages: pagination.totalPages, total: pagination.total } : undefined}
      columns={columns}
      rowNumberHeader={COMMON_TABLE_HEADERS.index}
      searchableKeys={["accountNumber", "accountName", "holderName", "accountType", "categoryName"]}
      searchPlaceholder={translate("accounts.searchPlaceholder")}
      initialSortKey="accountNumber"
      filters={filters}
    />
  );
}

export default function AccountsPage() {
  return (
    <Suspense fallback={<RefreshCw className="h-8 w-8 animate-spin" />}>
      <AccountsTable />
    </Suspense>
  );
}

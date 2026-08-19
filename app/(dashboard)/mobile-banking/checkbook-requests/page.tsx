"use client";
import { AuditStatus } from '@/types/enums';

import { useState, useEffect, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { ServerTablePage, type FilterConfig } from "@/components/ui/server-table-page";
import { useServerTablePage } from "@/hooks/use-server-table-page";
import { COMMON_TABLE_HEADERS, type DataTableColumn } from "@/components/data-table";
import { useI18n } from "@/components/providers/i18n-provider";
import type { CheckbookRequestWithUser } from "@/types/checkbook";
import {
  BookOpen,
  RefreshCw,
  CheckCircle,
  XCircle,
  Calendar,
  Clock,
  Package,
  MapPin,
  Ban,
} from "lucide-react";
import { StatusBadge } from "@/components/ui/status-badge";
import { toast } from "sonner";
import { translateStatusOneWord } from "@/lib/utils";
import { RowActionsMenu } from "@/components/ui/row-actions-menu";
import { useQuery, gql } from "@apollo/client";
import { usePermissions } from "@/lib/hooks/use-permissions";
import { useApprovalMutation } from "@/hooks/use-approval-mutation";

const CheckbookRequestStatus = {
  PENDING: AuditStatus.PENDING,
  APPROVED: "APPROVED",
  READY_FOR_COLLECTION: "READY_FOR_COLLECTION",
  COLLECTED: "COLLECTED",
  CANCELLED: "CANCELLED",
  REJECTED: "REJECTED",
} as const;

type CheckbookRequestStatus =
  (typeof CheckbookRequestStatus)[keyof typeof CheckbookRequestStatus];

interface CheckbookRequest extends Omit<CheckbookRequestWithUser, 'createdAt' | 'updatedAt' | 'requestedAt' | 'approvedAt' | 'readyAt' | 'collectedAt' | 'cancelledAt' | 'rejectedAt'> {
  createdAt: string;
  updatedAt: string;
  requestedAt: string;
  approvedAt: string | null;
  readyAt: string | null;
  collectedAt: string | null;
  cancelledAt: string | null;
  rejectedAt: string | null;
}

const statusConfig = {
  [CheckbookRequestStatus.PENDING]: { icon: Clock, label: AuditStatus.PENDING },
  [CheckbookRequestStatus.APPROVED]: { icon: CheckCircle, label: "APPROVED" },
  [CheckbookRequestStatus.READY_FOR_COLLECTION]: { icon: Package, label: "READY" },
  [CheckbookRequestStatus.COLLECTED]: { icon: CheckCircle, label: "COLLECTED" },
  [CheckbookRequestStatus.CANCELLED]: { icon: Ban, label: "CANCELLED" },
  [CheckbookRequestStatus.REJECTED]: { icon: XCircle, label: "REJECTED" },
};

const GET_CHECKBOOK_REQUESTS = gql`
  query GetCheckbookRequests($page: Int, $pageSize: Int, $filter: CheckbookRequestFilterInput, $search: String, $dateFrom: DateTime, $dateTo: DateTime) {
    checkbookRequests(page: $page, pageSize: $pageSize, filter: $filter, search: $search, dateFrom: $dateFrom, dateTo: $dateTo) {
      requests {
        id
        mobileUserId
        accountNumber
        numberOfCheckbooks
        collectionPoint
        status
        requestedAt
        approvedAt
        readyAt
        collectedAt
        cancelledAt
        rejectedAt
        createdAt
        updatedAt
        mobileUser {
          id
          username
          phoneNumber
          customerNumber
        }
      }
      page
      pageSize
      total
      totalPages
    }
  }
`;

const GET_COLLECTION_POINTS = gql`
  query GetCheckbookRequestCollectionPoints {
    checkbookRequestCollectionPoints
  }
`;

const UPDATE_CHECKBOOK_STATUS = gql`
  mutation UpdateCheckbookRequest($id: ID!, $input: UpdateCheckbookRequestInput!) {
    updateCheckbookRequest(id: $id, input: $input) {
      id
      status
    }
  }
`;

function CheckbookRequestsTable() {
  const searchParams = useSearchParams();
  const { translate } = useI18n();
  const { hasPermission } = usePermissions();
  const [statusFilter, setStatusFilter] = useState<CheckbookRequestStatus | "ALL">("ALL");
  const [collectionPointFilter, setCollectionPointFilter] = useState<string>("ALL");

  const table = useServerTablePage();

  useEffect(() => {
    const statusParam = searchParams.get('status');
    if (statusParam && Object.values(CheckbookRequestStatus).includes(statusParam as CheckbookRequestStatus)) {
      setStatusFilter(statusParam as CheckbookRequestStatus);
    }
    const cpParam = searchParams.get('collectionPoint');
    if (cpParam) setCollectionPointFilter(cpParam);
  }, [searchParams]);

  const { data, loading, error, refetch } = useQuery(GET_CHECKBOOK_REQUESTS, {
    variables: {
      ...table.vars,
      filter: {
        ...(statusFilter !== "ALL" ? { status: statusFilter } : {}),
        ...(collectionPointFilter !== "ALL" ? { collectionPoint: collectionPointFilter } : {}),
      },
    },
  });

  const { data: collectionPointsData } = useQuery(GET_COLLECTION_POINTS);

  const [updateStatus] = useApprovalMutation(UPDATE_CHECKBOOK_STATUS, {
    // The mutation only requires one admin's approval to *submit* a change -
    // CHECKBOOK_REQUEST_UPDATE itself needs a second, different admin to
    // actually approve it (self-approval is blocked server-side). Distinguish
    // "submitted for review" (info) and "already has a pending change,
    // waiting on another admin" (warning) from a genuine failure (error) -
    // previously both were shown as the same generic red error toast, which
    // read as "you're blocked" even for the admin who just created that
    // pending state themselves.
    entityType: "CheckbookRequest",
    getEntityId: (vars) => vars.id,
    checkSuccess: (data) => !!data?.updateCheckbookRequest,
    successMessage: false, // custom message below - needs the status label
    onSuccess: (data) => {
      void refetch();
      const newStatus = data.updateCheckbookRequest.status as CheckbookRequestStatus;
      const label = translateStatusOneWord(newStatus, translate, statusConfig[newStatus].label);
      toast.success(translate("checkbook.messages.updateSuccess").replace("{status}", label));
    },
    onApprovalRequired: () => refetch(),
  });

  const cbPage = data?.checkbookRequests;

  const handleStatusChange = async (id: number, newStatus: CheckbookRequestStatus) => {
    await updateStatus({
      variables: { id: String(id), input: { status: newStatus } },
    });
  };

  const columns: DataTableColumn<CheckbookRequest>[] = [
    {
      id: "mobileUser",
      header: COMMON_TABLE_HEADERS.user,
      accessor: (request) => (
        <div className="space-y-1">
          <div className="font-medium">
            {request.mobileUser.username || request.mobileUser.phoneNumber}
          </div>
          {request.mobileUser.customerNumber && (
            <div className="text-sm text-muted-foreground">
              {translate("checkbook.labels.customer").replace("{number}", request.mobileUser.customerNumber)}
            </div>
          )}
        </div>
      ),
    },
    {
      id: "accountNumber",
      header: COMMON_TABLE_HEADERS.account,
      accessor: (request) => (
        <span className="font-mono text-sm">{request.accountNumber}</span>
      ),
    },
    {
      id: "numberOfCheckbooks",
      header: COMMON_TABLE_HEADERS.quantity,
      accessor: (request) => (
        <span className="font-semibold">{request.numberOfCheckbooks}</span>
      ),
    },
    {
      id: "collectionPoint",
      header: COMMON_TABLE_HEADERS.collectionPoint,
      accessor: (request) => (
        <div className="flex items-center gap-2">
          <MapPin className="h-4 w-4 text-muted-foreground" />
          <span>{request.collectionPoint}</span>
        </div>
      ),
    },
    {
      id: "status",
      header: COMMON_TABLE_HEADERS.status,
      accessor: (request) => (
        <StatusBadge
          status={request.status}
          label={translateStatusOneWord(request.status, translate, statusConfig[request.status]?.label || request.status)}
        />
      ),
      alignCenter: true,
    },
    {
      id: "requestedAt",
      header: COMMON_TABLE_HEADERS.requested,
      accessor: (request) => (
        <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
          <Calendar size={16} />
          {new Date(request.requestedAt).toLocaleString(undefined, {
            year: "numeric", month: "short", day: "2-digit",
            hour: "2-digit", minute: "2-digit", second: "2-digit",
          })}
        </div>
      ),
      alignCenter: true,
    },
    {
      id: "actions",
      header: COMMON_TABLE_HEADERS.actions,
      accessor: (request) => {
        const actions = [];
        if (request.status === CheckbookRequestStatus.PENDING) {
          actions.push({ label: translate("common.actions.approve"), variant: "approve" as const, icon: <CheckCircle className="h-4 w-4" />, onClick: () => handleStatusChange(request.id, CheckbookRequestStatus.APPROVED) });
          if (hasPermission("checkbook_requests", "reject")) {
            actions.push({ label: translate("common.actions.reject"), variant: "reject" as const, icon: <XCircle className="h-4 w-4" />, onClick: () => handleStatusChange(request.id, CheckbookRequestStatus.REJECTED) });
          }
        }
        if (request.status === CheckbookRequestStatus.APPROVED) {
          actions.push({ label: translate("checkbook.labels.markReady"), variant: "warning" as const, icon: <Package className="h-4 w-4" />, onClick: () => handleStatusChange(request.id, CheckbookRequestStatus.READY_FOR_COLLECTION) });
        }
        if (request.status === CheckbookRequestStatus.READY_FOR_COLLECTION) {
          actions.push({ label: translate("checkbook.labels.markCollected"), variant: "view" as const, icon: <CheckCircle className="h-4 w-4" />, onClick: () => handleStatusChange(request.id, CheckbookRequestStatus.COLLECTED) });
        }
        return <RowActionsMenu actions={actions} />;
      },
    },
  ];

  const filters: FilterConfig[] = [
    {
      type: "date-range",
    },
    {
      type: "select",
      value: statusFilter,
      options: [
        { value: "ALL", label: translate("checkbook.labels.all").replace("{total}", (cbPage?.total ?? 0).toString()) },
        ...Object.entries(statusConfig).map(([status, config]) => ({
          value: status,
          label: translateStatusOneWord(status, translate, config.label),
        })),
      ],
      onChange: (v) => {
        setStatusFilter(v as CheckbookRequestStatus | "ALL");
        table.tableProps.onPageChange(1);
      },
      width: "w-[160px]",
    },
    {
      type: "select",
      value: collectionPointFilter,
      options: [
        { value: "ALL", label: translate("common.table.allCollectionPoints") },
        ...(collectionPointsData?.checkbookRequestCollectionPoints ?? []).map((cp: string) => ({
          value: cp,
          label: cp,
        })),
      ],
      onChange: (v) => {
        setCollectionPointFilter(v);
        table.tableProps.onPageChange(1);
      },
      width: "w-[180px]",
    },
  ];

  return (
    <ServerTablePage
      table={table.tableProps}
      title={
        <div className="flex items-center gap-3">
          <BookOpen className="h-6 w-6" />
          <span>{translate("checkbook.title")}</span>
        </div>
      }
      data={data?.checkbookRequests?.requests}
      loading={loading}
      error={error?.message}
      onRefetch={() => void refetch()}
      pagination={cbPage ? { page: cbPage.page, totalPages: cbPage.totalPages, total: cbPage.total } : undefined}
      columns={columns}
      rowNumberHeader={translate("common.table.columns.index")}
      exportable
      exportColumns={[
        { header: "User", accessor: (r) => r.mobileUser?.username || r.mobileUser?.phoneNumber || "" },
        { header: "Customer Number", accessor: (r) => r.mobileUser?.customerNumber || "" },
        { header: "Account Number", accessor: (r) => r.accountNumber },
        { header: "Checkbooks", accessor: (r) => r.numberOfCheckbooks },
        { header: "Collection Point", accessor: (r) => r.collectionPoint },
        { header: "Status", accessor: (r) => r.status },
        { header: "Requested At", accessor: (r) => new Date(r.requestedAt).toLocaleString() },
      ]}
      exportFilename={`checkbook-requests-${new Date().toISOString().split("T")[0]}`}
      exportPdfTitle={translate("checkbook.title")}
      filters={filters}
    />
  );
}

export default function CheckbookRequestsPage() {
  return (
    <Suspense fallback={
      <div className="flex items-center justify-center h-screen">
        <RefreshCw className="h-8 w-8 animate-spin" />
      </div>
    }>
      <CheckbookRequestsTable />
    </Suspense>
  );
}

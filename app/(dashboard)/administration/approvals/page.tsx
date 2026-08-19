"use client";

import { useState, useMemo } from "react";
import { gql, useQuery, useSubscription } from "@apollo/client";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
import { TablePageCard } from "@/components/ui/table-page-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FdhActionButton } from "@/components/ui/fdh-action-button";
import { Input } from "@/components/ui/input";
import { DataTable, type DataTableColumn, COMMON_TABLE_HEADERS } from "@/components/data-table";
import { ApprovalDetailDialog } from "@/components/approvals/approval-detail-dialog";
import { RejectReasonDialog } from "@/components/approvals/reject-reason-dialog";
import {
  formatApprovalType,
  formatDate,
  getTimeRemaining,
  LevelIndicator,
} from "@/components/approvals/approval-table";
import { useApprovalActions } from "@/hooks/use-approval-actions";
import { useI18n } from "@/components/providers/i18n-provider";
import { StatusBadge } from "@/components/ui/status-badge";
import { Loader2 } from "lucide-react";
import { getCurrentMonthRange } from "@/lib/utils";

const APPROVAL_REQUESTS_QUERY = gql`
  query ApprovalRequests($status: ApprovalRequestStatus, $limit: Int, $offset: Int) {
    approvalRequests(status: $status, limit: $limit, offset: $offset) {
      requests {
        id
        type
        status
        targetEntityType
        targetEntityId
        requestedBy {
          name
          email
        }
        requestedAt
        currentLevel
        requiredLevels
        expiresAt
        payload
        executedAt
        executionResult
        executionError
        votes {
          id
          approver {
            name
            email
          }
          level
          action
          note
          createdAt
        }
      }
      total
      limit
      offset
    }
  }
`;

const MY_PENDING_APPROVALS_QUERY = gql`
  query MyPendingApprovals {
    myPendingApprovals {
      id
      type
      status
      targetEntityType
      targetEntityId
      requestedBy {
        name
        email
      }
      requestedAt
      currentLevel
      requiredLevels
      expiresAt
      payload
      executedAt
      executionResult
      executionError
      votes {
        id
        approver {
          name
          email
        }
        level
        action
        note
        createdAt
      }
    }
  }
`;

const MY_APPROVAL_REQUESTS_QUERY = gql`
  query MyApprovalRequests {
    myApprovalRequests {
      id
      type
      status
      targetEntityType
      targetEntityId
      requestedBy {
        name
        email
      }
      requestedAt
      currentLevel
      requiredLevels
      expiresAt
      payload
      executedAt
      executionResult
      executionError
      votes {
        id
        approver {
          name
          email
        }
        level
        action
        note
        createdAt
      }
    }
  }
`;

const APPROVAL_REQUEST_UPDATED_SUBSCRIPTION = gql`
  subscription ApprovalRequestUpdated {
    approvalRequestUpdated {
      id
      status
      type
      targetEntityType
      targetEntityId
    }
  }
`;

const MY_APPROVAL_STATS_UPDATED_SUBSCRIPTION = gql`
  subscription MyApprovalStatsUpdated {
    myApprovalStatsUpdated {
      pendingMyApprovalCount
      myRequestsPendingCount
      approvedTodayCount
      rejectedTodayCount
    }
  }
`;

// Local getCurrentMonthRange removed in favor of imported utility from @/lib/utils

interface ApprovalRequest {
  id: string;
  type: string;
  status: string;
  targetEntityType?: string | null;
  targetEntityId?: string | null;
  requestedBy: { name?: string | null; email: string };
  requestedAt: string;
  currentLevel: number;
  requiredLevels: number;
  expiresAt: string;
}

export default function ApprovalsPage() {
  const { translate } = useI18n();
  const [selectedRequest, setSelectedRequest] = useState<any>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [rejectDialogOpen, setRejectDialogOpen] = useState(false);
  const [activeTab, setActiveTab] = useState("awaiting");

  const defaultRange = getCurrentMonthRange();
  const [dateFrom, setDateFrom] = useState(defaultRange.from);
  const [dateTo, setDateTo] = useState(defaultRange.to);

  const {
    data: allData,
    loading: allLoading,
    refetch: refetchAll,
  } = useQuery(APPROVAL_REQUESTS_QUERY, {
    variables: { status: "PENDING", limit: 50, offset: 0 },
    skip: activeTab !== "all",
  });

  const {
    data: pendingData,
    loading: pendingLoading,
    refetch: refetchPending,
  } = useQuery(MY_PENDING_APPROVALS_QUERY, {
    skip: activeTab !== "awaiting",
  });

  const {
    data: myData,
    loading: myLoading,
    refetch: refetchMy,
  } = useQuery(MY_APPROVAL_REQUESTS_QUERY, {
    skip: activeTab !== "my",
  });

  const refetchAllLists = async () => {
    await refetchAll();
    await refetchPending();
    await refetchMy();
  };

  const typeLabel = selectedRequest ? formatApprovalType(selectedRequest.type) : "Request";

  const {
    handleApprove,
    handleReject,
    handleCancel,
    isApproving,
    isRejecting,
    isCanceling,
  } = useApprovalActions({
    translate,
    onRefetch: refetchAllLists,
  });

  useSubscription(APPROVAL_REQUEST_UPDATED_SUBSCRIPTION, {
    onData: () => {
      refetchAllLists();
    },
  });

  useSubscription(MY_APPROVAL_STATS_UPDATED_SUBSCRIPTION, {
    onData: () => {
      refetchAllLists();
    },
  });

  const onApprove = async (id: string, note?: string) => {
    const success = await handleApprove(id, typeLabel, note);
    if (success) setDetailOpen(false);
  };

  const onReject = async (reason: string) => {
    if (!selectedRequest) return;
    const success = await handleReject(selectedRequest.id, typeLabel, reason);
    if (success) {
      setRejectDialogOpen(false);
      setDetailOpen(false);
    }
  };

  const onCancel = async (id: string) => {
    const success = await handleCancel(id, typeLabel);
    if (success) setDetailOpen(false);
  };

  const openDetail = (request: any) => {
    setSelectedRequest(request);
    setDetailOpen(true);
  };

  const filterByDateRange = (requests: ApprovalRequest[]) => {
    if (!dateFrom && !dateTo) return requests;
    const from = dateFrom ? new Date(dateFrom + "T00:00:00") : null;
    const to = dateTo ? new Date(dateTo + "T23:59:59.999") : null;

    return requests.filter((r) => {
      const date = new Date(r.requestedAt);
      if (from && date < from) return false;
      if (to && date > to) return false;
      return true;
    });
  };

  const allRequests = allData?.approvalRequests?.requests ?? [];
  const pendingRequests = pendingData?.myPendingApprovals ?? [];
  const myRequests = myData?.myApprovalRequests ?? [];

  const filteredAll = useMemo(() => filterByDateRange(allRequests), [allRequests, dateFrom, dateTo]);
  const filteredPending = useMemo(() => filterByDateRange(pendingRequests), [pendingRequests, dateFrom, dateTo]);
  const filteredMy = useMemo(() => filterByDateRange(myRequests), [myRequests, dateFrom, dateTo]);

  const awaitingCount = filteredPending.length;
  const myCount = filteredMy.length;
  const allCount = filteredAll.length;

  const DateFilterControls = () => (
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
  );

  const createColumns = (options: {
    showApprove?: boolean;
    showReject?: boolean;
    showCancel?: boolean;
  }): DataTableColumn<ApprovalRequest>[] => [
    {
      id: "type",
      header: COMMON_TABLE_HEADERS.type,
      accessor: (request) => (
        <div>
          <div className="font-medium">{formatApprovalType(request.type)}</div>
          {request.targetEntityType && (
            <div className="text-xs text-muted-foreground">
              {request.targetEntityType}: {request.targetEntityId}
            </div>
          )}
        </div>
      ),
      sortKey: "type",
    },
    {
      id: "requestedBy",
      header: COMMON_TABLE_HEADERS.user,
      accessor: (request) => (
        <div>
          <div className="text-sm">{request.requestedBy.name || "—"}</div>
          <div className="text-xs text-muted-foreground">{request.requestedBy.email}</div>
        </div>
      ),
    },
    {
      id: "progress",
      header: translate("approvals.table.progress"),
      accessor: (request) => (
        <LevelIndicator current={request.currentLevel} required={request.requiredLevels} />
      ),
      alignCenter: true,
    },
    {
      id: "status",
      header: COMMON_TABLE_HEADERS.status,
      accessor: (request) => <StatusBadge status={request.status} />,
      alignCenter: true,
      sortKey: "status",
    },
    {
      id: "requestedAt",
      header: COMMON_TABLE_HEADERS.dateTime,
      accessor: (request) => <span className="text-sm">{formatDate(request.requestedAt)}</span>,
      sortKey: "requestedAt",
    },
    {
      id: "expiresAt",
      header: COMMON_TABLE_HEADERS.expires,
      accessor: (request) => (
        <div>
          <div className="text-sm">{formatDate(request.expiresAt)}</div>
          <div className="text-xs text-muted-foreground">{getTimeRemaining(request.expiresAt)}</div>
        </div>
      ),
      sortKey: "expiresAt",
    },
    {
      id: "actions",
      header: COMMON_TABLE_HEADERS.actions,
      accessor: (request) => (
        <div className="flex gap-2 justify-center">
          <FdhActionButton
            variant="view"
            size="sm"
            onClick={() => openDetail(request)}
          >
            {translate("common.actions.details")}
          </FdhActionButton>
          {options.showApprove && request.status === "PENDING" && (
            <FdhActionButton
              variant="approve"
              size="sm"
              onClick={() => openDetail(request)}
            >
              {translate("common.actions.approve")}
            </FdhActionButton>
          )}
          {options.showReject && request.status === "PENDING" && (
            <FdhActionButton
              variant="reject"
              size="sm"
              onClick={() => openDetail(request)}
            >
              {translate("common.actions.reject")}
            </FdhActionButton>
          )}
          {options.showCancel && request.status === "PENDING" && (
            <FdhActionButton
              variant="cancel"
              size="sm"
              onClick={() => openDetail(request)}
            >
              {translate("common.actions.cancel")}
            </FdhActionButton>
          )}
        </div>
      ),
    },
  ];

  const awaitingColumns = createColumns({ showApprove: true, showReject: true });
  const myColumns = createColumns({ showCancel: true });
  const allColumns = createColumns({ showApprove: true, showReject: true });

  return (
    <TablePageCard
      title={translate("sidebar.approvals")}
      controls={<DateFilterControls />}
    >
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <TabsList className="grid w-full grid-cols-3 md:w-auto md:inline-flex">
          <TabsTrigger value="awaiting" className="relative">
            {translate("approvals.tabs.awaiting")}
            {awaitingCount > 0 && (
              <Badge variant="secondary" className="ml-2">
                {awaitingCount}
              </Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="my" className="relative">
            {translate("approvals.tabs.myRequests")}
            {myCount > 0 && (
              <Badge variant="secondary" className="ml-2">
                {myCount}
              </Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="all" className="relative">
            {translate("approvals.tabs.allPending")}
            {allCount > 0 && (
              <Badge variant="secondary" className="ml-2">
                {allCount}
              </Badge>
            )}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="awaiting" className="space-y-4">
          {pendingLoading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          ) : (
            <DataTable
              columns={awaitingColumns}
              data={filteredPending}
              searchableKeys={["type", "requestedBy"]}
              initialSortKey="requestedAt"
              initialSortDirection="desc"
              showRowNumbers
            />
          )}
        </TabsContent>

        <TabsContent value="my" className="space-y-4">
          {myLoading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          ) : (
            <DataTable
              columns={myColumns}
              data={filteredMy}
              searchableKeys={["type", "requestedBy"]}
              initialSortKey="requestedAt"
              initialSortDirection="desc"
              showRowNumbers
            />
          )}
        </TabsContent>

        <TabsContent value="all" className="space-y-4">
          {allLoading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          ) : (
            <DataTable
              columns={allColumns}
              data={filteredAll}
              searchableKeys={["type", "requestedBy"]}
              initialSortKey="requestedAt"
              initialSortDirection="desc"
              showRowNumbers
            />
          )}
        </TabsContent>
      </Tabs>

      {selectedRequest && (
        <ApprovalDetailDialog
          open={detailOpen}
          onOpenChange={setDetailOpen}
          request={selectedRequest}
          onApprove={onApprove}
          onReject={() => setRejectDialogOpen(true)}
          onCancel={onCancel}
          isApproving={isApproving}
          isRejecting={isRejecting}
          isCanceling={isCanceling}
        />
      )}

      <RejectReasonDialog
        open={rejectDialogOpen}
        onOpenChange={setRejectDialogOpen}
        onReject={onReject}
        disabled={isRejecting}
      />
    </TablePageCard>
  );
}

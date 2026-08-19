"use client";

import Link from "next/link";
import { gql, useQuery } from "@apollo/client";
import { useEntityTypeLockSubscription } from "@/hooks/use-entity-type-lock-subscription";
import { useApprovalMutation } from "@/hooks/use-approval-mutation";
import { Button } from "@/components/ui/button";
import { FdhActionButton } from "@/components/ui/fdh-action-button";
import { DataTable, type DataTableColumn } from "@/components/data-table";
import { useI18n } from "@/components/providers/i18n-provider";
import { Calendar, CheckCircle, Ban, Loader2, Plus, Eye } from "lucide-react";
import { BulkCommunicationDialog } from "@/components/communications/bulk-dialog";
import { StatusBadge } from "@/components/ui/status-badge";
import { translateStatusOneWord } from "@/lib/utils";
import { ApprovalLockBadge } from "@/components/approvals/approval-lock-badge";
import { ApprovalGuard } from "@/components/approvals/approval-guard";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useState } from "react";
import { ServerTablePage, type FilterConfig } from "@/components/ui/server-table-page";
import { useServerTablePage } from "@/hooks/use-server-table-page";

const USERS_QUERY = gql`
  query Users($context: MobileUserContext!, $page: Int, $pageSize: Int, $search: String, $status: String, $createdFrom: String, $createdTo: String) {
    mobileUsers(context: $context, page: $page, pageSize: $pageSize, search: $search, status: $status, createdFrom: $createdFrom, createdTo: $createdTo) {
      data {
        id
        context
        username
        phoneNumber
        customerNumber
        isActive
        createdAt
        isBlocked
        blockReason
        isDeregistered
        deregisteredAt
        deregisteredBy
        onboardedBy
        onboardedByAdmin {
          id
          name
          email
        }
        approvalLock {
          requestId
          type
          status
          currentLevel
          requiredLevels
          payloadHash
          requestedBy { name email }
          lockedAt
          expiresAt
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

const BLOCK_USER_MUTATION = gql`
  mutation BlockMobileUser($input: BlockMobileUserInput!) {
    blockMobileUser(input: $input) {
      id
      isActive
      isBlocked
      blockedAt
      blockReason
    }
  }
`;

const UNBLOCK_USER_MUTATION = gql`
  mutation UnblockMobileUser($userId: ID!) {
    unblockMobileUser(userId: $userId) {
      id
      isActive
      isBlocked
    }
  }
`;

type MobileUserRow = {
  id: string;
  context: string;
  username?: string | null;
  phoneNumber?: string | null;
  customerNumber?: string | null;
  isActive: boolean;
  createdAt: string;
  isBlocked: boolean;
  blockReason?: string | null;
  isDeregistered: boolean;
  deregisteredAt?: string | null;
  deregisteredBy?: number | null;
  onboardedBy?: number | null;
  onboardedByAdmin?: {
    id: number;
    name: string | null;
    email: string;
  } | null;
  approvalLock?: {
    requestId: string;
    type: string;
    status: string;
    currentLevel: number;
    requiredLevels: number;
    payloadHash: string;
    requestedBy: { name: string | null; email: string };
    lockedAt: string;
    expiresAt: string;
  } | null;
};

function mapMobileUsers(data: any): MobileUserRow[] {
  return (data?.mobileUsers?.data ?? []).map((user: any) => ({
    id: String(user.id),
    context: user.context,
    username: user.username,
    phoneNumber: user.phoneNumber,
    customerNumber: user.customerNumber,
    isActive: user.isActive,
    createdAt: user.createdAt,
    isBlocked: user.isBlocked,
    blockReason: user.blockReason,
    isDeregistered: user.isDeregistered ?? false,
    deregisteredAt: user.deregisteredAt ?? null,
    deregisteredBy: user.deregisteredBy ?? null,
    onboardedBy: user.onboardedBy ?? null,
    onboardedByAdmin: user.onboardedByAdmin ?? null,
    approvalLock: user.approvalLock ?? null,
  }));
}

type UsersTableProps = {
  context: "MOBILE_BANKING" | "WALLET";
  title: string;
  searchPlaceholder?: string;
};

export function UsersTable({ context, title, searchPlaceholder }: UsersTableProps) {
  const { translate } = useI18n();
  const table = useServerTablePage({ defaultDateRange: null });
  const [statusFilter, setStatusFilter] = useState<string>("ALL");

  const { data, loading, error, refetch } = useQuery(USERS_QUERY, {
    variables: {
      context,
      page: table.vars.page,
      pageSize: table.vars.pageSize,
      search: table.vars.search,
      status: statusFilter === "ALL" ? undefined : statusFilter,
      createdFrom: table.tableProps.dateFrom || undefined,
      createdTo: table.tableProps.dateTo || undefined,
    },
    fetchPolicy: "cache-and-network",
  });

  useEntityTypeLockSubscription("MobileUser", "MobileUser");

  const rows = mapMobileUsers(data);
  const pagination = data?.mobileUsers?.pagination;

  const [blockDialogOpen, setBlockDialogOpen] = useState(false);
  const [unblockDialogOpen, setUnblockDialogOpen] = useState(false);
  const [selectedUser, setSelectedUser] = useState<MobileUserRow | null>(null);
  const [blockReason, setBlockReason] = useState("");

  const [blockUser, { loading: blocking }] = useApprovalMutation(BLOCK_USER_MUTATION, {
    checkSuccess: (data) => !!data?.blockMobileUser,
    successMessage: "common.messages.savedSuccessfully",
    onSuccess: () => {
      setBlockDialogOpen(false);
      setBlockReason("");
      setSelectedUser(null);
      refetch();
    },
    onApprovalRequired: () => {
      setBlockDialogOpen(false);
      setBlockReason("");
      setSelectedUser(null);
    },
  });

  const [unblockUser, { loading: unblocking }] = useApprovalMutation(UNBLOCK_USER_MUTATION, {
    checkSuccess: (data) => !!data?.unblockMobileUser,
    successMessage: "common.messages.savedSuccessfully",
    onSuccess: () => {
      setUnblockDialogOpen(false);
      setSelectedUser(null);
      refetch();
    },
    onApprovalRequired: () => {
      setUnblockDialogOpen(false);
      setSelectedUser(null);
    },
  });

  const handleBlockClick = (user: MobileUserRow) => {
    setSelectedUser(user);
    setBlockDialogOpen(true);
  };

  const handleUnblockClick = (user: MobileUserRow) => {
    setSelectedUser(user);
    setUnblockDialogOpen(true);
  };

  const confirmBlock = async () => {
    if (!selectedUser) return;
    blockUser({
      variables: {
        input: {
          userId: selectedUser.id,
          reason: blockReason || null,
        },
      },
    });
  };

  const confirmUnblock = async () => {
    if (!selectedUser) return;
    unblockUser({
      variables: {
        userId: selectedUser.id,
      },
    });
  };

  const baseColumns: DataTableColumn<MobileUserRow>[] = [
    {
      id: "username",
      header: translate("common.table.columns.username"),
      accessor: (row) => (
        <div className="flex items-center gap-2">
          <span>{row.username ?? "-"}</span>
          <ApprovalLockBadge lock={row.approvalLock} />
        </div>
      ),
      sortKey: "username",
    },
    {
      id: "phoneNumber",
      header: translate("common.table.columns.phoneNumber"),
      accessor: (row) => row.phoneNumber ?? "-",
      sortKey: "phoneNumber",
    },
    {
      id: "customerNumber",
      header: translate("common.table.columns.customerNumber"),
      accessor: (row) => row.customerNumber ?? "-",
      sortKey: "customerNumber",
    },
    {
      id: "status",
      header: translate("common.table.columns.status"),
      accessor: (row) => {
        if (row.isDeregistered) {
          return (
            <StatusBadge status="inactive" size="sm" label="Deregistered" />
          );
        }

        if (row.isBlocked) {
          return (
            <StatusBadge status="blocked" size="sm" label={translate("mobileUsers.status.blocked")} />
          );
        }

        if (!row.isActive && row.context === "WALLET") {
          return (
            <StatusBadge status="pending" size="sm" label={translate("mobileUsers.status.pendingKyc")} />
          );
        }

        return row.isActive ? (
          <StatusBadge status="active" size="sm" label={translateStatusOneWord("ACTIVE", translate, "ACTIVE")} />
        ) : (
          <StatusBadge status="inactive" size="sm" label={translateStatusOneWord("INACTIVE", translate, "INACTIVE")} />
        );
      },
      sortKey: "isActive",
      alignCenter: true,
    },
    {
      id: "onboardedBy",
      header: translate("mobileUsers.columns.onboardedBy") || "Onboarded By",
      accessor: (row) => {
        if (row.context !== "WALLET" || !row.onboardedByAdmin) {
          return <span className="text-muted-foreground">—</span>;
        }
        return (
          <span className="text-sm">
            {row.onboardedByAdmin.name || row.onboardedByAdmin.email}
          </span>
        );
      },
      sortKey: "onboardedBy",
      alignCenter: true,
    },
    {
      id: "createdAt",
      header: translate("common.table.columns.created"),
      accessor: (row) => (
        <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
          <Calendar size={16} />
          {new Date(row.createdAt).toLocaleString(undefined, {
            year: "numeric",
            month: "short",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
          })}
        </div>
      ),
      sortKey: "createdAt",
      alignCenter: true,
    },
    {
      id: "actions",
      header: translate("common.table.columns.actions"),
      accessor: (row) => {
        const detailsHref =
          context === "WALLET"
            ? `/wallet/users/${row.id}`
            : `/mobile-banking/users/${row.id}`;

        return (
          <div className="flex justify-center gap-2">
            <FdhActionButton variant="view" size="sm" asChild>
              <Link href={detailsHref}>
                <Eye className="size-4" />
                {translate("common.actions.details")}
              </Link>
            </FdhActionButton>
            <ApprovalGuard entityType="MobileUser" entityId={row.id}>
              {row.isBlocked ? (
                <FdhActionButton
                  variant="view"
                  size="sm"
                  icon={<CheckCircle className="size-4" />}
                  onClick={() => handleUnblockClick(row)}
                >
                  {translate("mobileUsers.actions.unblock")}
                </FdhActionButton>
              ) : (
                <FdhActionButton
                  variant="delete"
                  size="sm"
                  icon={<Ban className="size-4" />}
                  onClick={() => handleBlockClick(row)}
                >
                  {translate("mobileUsers.actions.block")}
                </FdhActionButton>
              )}
            </ApprovalGuard>
          </div>
        );
      },
    },
  ];

  const columns = baseColumns.filter((column) => {
    if (context === "WALLET" && column.id === "username") {
      return false;
    }
    if (context === "WALLET" && column.id === "customerNumber") {
      return false;
    }
    if (context === "MOBILE_BANKING" && column.id === "onboardedBy") {
      return false;
    }
    return true;
  });

  const filters: FilterConfig[] = [
    {
      type: "date-range",
      label: translate("common.table.columns.created") || "Created Date",
    },
    {
      type: "select",
      value: statusFilter,
      options: [
        { value: "ALL", label: "All Status" },
        { value: "ACTIVE", label: "Active" },
        { value: "INACTIVE", label: "Inactive" },
        { value: "BLOCKED", label: "Blocked" },
        { value: "DEREGISTERED", label: "Deregistered" },
      ],
      onChange: (v) => {
        setStatusFilter(v as string);
        table.tableProps.onPageChange(1);
      },
    },
  ];

  return (
    <div className="min-h-screen bg-background px-4 py-6">
      <ServerTablePage<MobileUserRow>
        table={table.tableProps}
        title={title}
        data={rows}
        loading={loading}
        error={error?.message}
        onRefetch={() => void refetch()}
        pagination={
          pagination
            ? { page: pagination.page, totalPages: pagination.totalPages, total: pagination.total }
            : undefined
        }
        columns={columns}
        rowNumberHeader={translate("common.table.columns.index")}
        searchPlaceholder={searchPlaceholder ?? translate("mobileUsers.searchPlaceholder")}
        initialSortKey="createdAt"
        exportable
        exportColumns={[
          { header: "Username", accessor: (r) => r.username },
          { header: "Phone Number", accessor: (r) => r.phoneNumber },
          { header: "Customer Number", accessor: (r) => r.customerNumber },
          { header: "Status", accessor: (r) => (r.isDeregistered ? "Deregistered" : r.isBlocked ? "Blocked" : r.isActive ? "Active" : "Inactive") },
          { header: "Created At", accessor: (r) => new Date(r.createdAt).toLocaleString() },
        ]}
        exportFilename={`${context.toLowerCase()}-users-${new Date().toISOString().split("T")[0]}`}
        controls={
          <div className="flex gap-2">
            <BulkCommunicationDialog />
            {context === "WALLET" && (
              <Button asChild variant="default" size="sm">
                <Link href="/wallet/users/new">
                  <Plus className="h-4 w-4 mr-1" />
                  {translate("wallet.users.createUser")}
                </Link>
              </Button>
            )}
          </div>
        }
        filters={filters}
      />

      {/* Block User Dialog */}
      <AlertDialog open={blockDialogOpen} onOpenChange={setBlockDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{translate("mobileUsers.dialogs.block.title")}</AlertDialogTitle>
            <AlertDialogDescription>
              {translate("mobileUsers.dialogs.block.description").replace("{name}", selectedUser?.username || selectedUser?.phoneNumber || "")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="py-4">
            <Label htmlFor="blockReason">{translate("mobileUsers.dialogs.block.reasonLabel")}</Label>
            <Input
              id="blockReason"
              placeholder={translate("mobileUsers.dialogs.block.reasonPlaceholder")}
              value={blockReason}
              onChange={(e) => setBlockReason(e.target.value)}
              className="mt-2"
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={blocking}>{translate("common.actions.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmBlock}
              disabled={blocking}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {blocking && <Loader2 size={14} className="mr-2 animate-spin" />}
              {translate("mobileUsers.actions.block")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Unblock User Dialog */}
      <AlertDialog open={unblockDialogOpen} onOpenChange={setUnblockDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{translate("mobileUsers.dialogs.unblock.title")}</AlertDialogTitle>
            <AlertDialogDescription>
              {translate("mobileUsers.dialogs.unblock.description").replace("{name}", selectedUser?.username || selectedUser?.phoneNumber || "")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={unblocking}>{translate("common.actions.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmUnblock}
              disabled={unblocking}
              className="bg-primary text-primary-foreground hover:bg-primary/90"
            >
              {unblocking && <Loader2 size={14} className="mr-2 animate-spin" />}
              {translate("mobileUsers.actions.unblock")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

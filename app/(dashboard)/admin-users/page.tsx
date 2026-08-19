"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { Plus, Mail, Calendar, Key, Shield, MapPin, LockOpen, UserCheck } from "lucide-react";
import { toast } from "sonner";
import { gql, useMutation, useQuery } from "@apollo/client";
import { useApprovalMutation } from "@/hooks/use-approval-mutation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { TablePageCard } from "@/components/ui/table-page-card";
import { FdhActionButton } from "@/components/ui/fdh-action-button";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { DataTable, COMMON_TABLE_HEADERS } from "@/components/data-table";
import type { DataTableColumn } from "@/components/data-table";
import { translateStatusOneWord } from "@/lib/utils";
import { useI18n } from "@/components/providers/i18n-provider";

import { ApprovalGuardedActions } from "@/components/approvals/approval-guard";
import { ApprovalTable } from "@/components/approvals/approval-table";
import { ApprovalDetailDialog } from "@/components/approvals/approval-detail-dialog";
import { RejectReasonDialog } from "@/components/approvals/reject-reason-dialog";
import { useApprovalActions, formatApprovalType } from "@/hooks/use-approval-actions";
import { useServerTable } from "@/hooks/use-server-table";
import { useDisplayData } from "@/hooks/use-display-data";

const ADMIN_WEB_USERS_QUERY = gql`
  query GetAdminWebUsers($page: Int, $pageSize: Int, $search: String) {
    adminWebUsers(page: $page, pageSize: $pageSize, search: $search) {
      data {
        id
        email
        name
        isActive
        createdAt
        roleId
        role {
          id
          name
        }
        approvalLock {
          requestId
          type
          currentLevel
          requiredLevels
          status
        }
        branches {
          id
          name
        }
        lockedAt
        failedLoginAttempts
        hasPassword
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

const ROLES_QUERY = gql`
  query GetRoles {
    roles {
      id
      name
      description
      isActive
    }
  }
`;

const ADMIN_WEB_CREATE_USER_MUTATION = gql`
  mutation CreateAdminWebUser($input: AdminWebCreateUserInput!) {
    adminWebCreateUser(input: $input) {
      success
      message
      emailSent
      user {
        id
        email
        name
      }
    }
  }
`;

const ADMIN_WEB_UPDATE_USER_MUTATION = gql`
  mutation UpdateAdminWebUser($id: ID!, $input: AdminWebUpdateUserInput!) {
    adminWebUpdateUser(id: $id, input: $input) {
      id
      roleId
    }
  }
`;

const ADMIN_WEB_SEND_PASSWORD_RESET_LINK_MUTATION = gql`
  mutation SendPasswordResetLink($userId: ID!) {
    adminWebSendPasswordResetLink(userId: $userId) {
      success
      message
      emailSent
    }
  }
`;

const ADMIN_WEB_UNLOCK_USER_MUTATION = gql`
  mutation UnlockAdminWebUser($id: ID!) {
    adminWebUnlockUser(id: $id) {
      id
      lockedAt
      failedLoginAttempts
    }
  }
`;

const ACTIVE_BRANCHES_QUERY = gql`
  query GetActiveBranches {
    activeBranchLocations {
      id
      name
    }
  }
`;

const SET_ADMIN_BRANCHES_MUTATION = gql`
  mutation SetAdminUserBranches($userId: ID!, $branchIds: [ID!]!) {
    setAdminUserBranches(userId: $userId, branchIds: $branchIds) {
      id
      branches {
        id
        name
      }
    }
  }
`;

const PENDING_ADMIN_CREATES_QUERY = gql`
  query PendingAdminUserCreates($type: ApprovalRequestType, $status: ApprovalRequestStatus, $limit: Int) {
    approvalRequests(type: $type, status: $status, limit: $limit) {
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
    }
  }
`;

interface AdminUser {
  id: number;
  email: string;
  name: string;
  isActive: boolean;
  hasPassword: boolean;
  createdAt: string;
  roleId: number | null;
  lockedAt?: string | null;
  failedLoginAttempts?: number;
  role?: {
    id: number;
    name: string;
  };
  branches?: {
    id: string;
    name: string;
  }[];
  approvalLock?: {
    requestId: string;
    type: string;
    currentLevel: number;
    requiredLevels: number;
    status: string;
  };
}

interface Branch {
  id: string;
  name: string;
}

interface Role {
  id: number;
  name: string;
  description: string | null;
  isActive: boolean;
}

function AdminUsersTable() {
  const { translate } = useI18n();
  const server = useServerTable();
  const { data: usersData, loading, error, refetch: refetchUsers } = useQuery(ADMIN_WEB_USERS_QUERY, {
    variables: server.vars,
  });

  const rawUsers = usersData?.adminWebUsers?.data as AdminUser[] | undefined;
  const { data: users, hasData } = useDisplayData(rawUsers);
  const pagination = usersData?.adminWebUsers?.pagination;

  const [showAddModal, setShowAddModal] = useState(false);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [selectedRoleId, setSelectedRoleId] = useState<number>(0);

  const [assignRoleDialogOpen, setAssignRoleDialogOpen] = useState(false);
  const [userToAssignRole, setUserToAssignRole] = useState<AdminUser | null>(null);
  const [assigningRoleId, setAssigningRoleId] = useState<string>("none");

  const [assignBranchesDialogOpen, setAssignBranchesDialogOpen] = useState(false);
  const [userToAssignBranches, setUserToAssignBranches] = useState<AdminUser | null>(null);
  const [pendingBranchIds, setPendingBranchIds] = useState<string[]>([]);
  const [savingBranches, setSavingBranches] = useState(false);

  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const [userToReset, setUserToReset] = useState<{ id: number; name: string } | null>(null);
  const [resettingUserId, setResettingUserId] = useState<number | null>(null);

  const [selectedPendingRequest, setSelectedPendingRequest] = useState<any>(null);
  const [pendingDetailOpen, setPendingDetailOpen] = useState(false);

  const { data: rolesData, loading: rolesLoading } = useQuery(ROLES_QUERY);
  const { data: pendingCreatesData, refetch: refetchPendingCreates } = useQuery(PENDING_ADMIN_CREATES_QUERY, {
    variables: { type: "ADMIN_USER_CREATE", status: "PENDING", limit: 50 },
  });

  const { data: branchesData, loading: branchesLoading } = useQuery(ACTIVE_BRANCHES_QUERY, {
    skip: !assignBranchesDialogOpen,
  });
  const activeBranches: Branch[] = branchesData?.activeBranchLocations ?? [];

  const roles: Role[] = rolesData?.roles || [];

  useEffect(() => {
    if (roles.length > 0 && selectedRoleId === 0) {
      const superAdmin = roles.find((r) => r.name === "Super Admin" && r.isActive);
      const firstActive = roles.find((r) => r.isActive);
      const defaultRoleId = superAdmin?.id ?? firstActive?.id ?? roles[0].id;
      setSelectedRoleId(defaultRoleId ? parseInt(String(defaultRoleId), 10) : 0);
    }
  }, [roles, selectedRoleId]);

  const resetAddForm = () => {
    setEmail("");
    setName("");
    const superAdmin = roles.find((r) => r.name === "Super Admin" && r.isActive);
    const firstActive = roles.find((r) => r.isActive);
    const defaultRoleId = superAdmin?.id ?? firstActive?.id ?? 0;
    setSelectedRoleId(defaultRoleId ? parseInt(String(defaultRoleId), 10) : 0);
  };

  const [setAdminBranches] = useApprovalMutation(SET_ADMIN_BRANCHES_MUTATION, {
    checkSuccess: (data) => !!data?.setAdminUserBranches?.id,
    successMessage: "common.messages.updatedSuccessfully",
    onSuccess: () => {
      setAssignBranchesDialogOpen(false);
      setUserToAssignBranches(null);
      void refetchUsers();
    },
    onApprovalRequired: () => {
      setAssignBranchesDialogOpen(false);
      setUserToAssignBranches(null);
    },
  });

  const [createUser, { loading: addLoading }] = useApprovalMutation(
    ADMIN_WEB_CREATE_USER_MUTATION,
    {
      checkSuccess: (data) => !!data?.adminWebCreateUser?.success,
      successMessage: "common.messages.createdSuccessfully",
      onSuccess: () => {
        setShowAddModal(false);
        resetAddForm();
        void refetchUsers();
        void refetchPendingCreates();
      },
      onApprovalRequired: () => {
        setShowAddModal(false);
        resetAddForm();
        void refetchPendingCreates();
      },
    }
  );

  const [updateUser] = useApprovalMutation(ADMIN_WEB_UPDATE_USER_MUTATION, {
    checkSuccess: (data) => !!data?.adminWebUpdateUser?.id,
    successMessage: "common.messages.updatedSuccessfully",
    onSuccess: () => {
      setAssignRoleDialogOpen(false);
      setUserToAssignRole(null);
      void refetchUsers();
    },
    onApprovalRequired: () => {
      setAssignRoleDialogOpen(false);
      setUserToAssignRole(null);
      void refetchUsers();
    },
  });

  const [unlockUser] = useApprovalMutation(ADMIN_WEB_UNLOCK_USER_MUTATION, {
    checkSuccess: (data) => data?.adminWebUnlockUser?.id != null,
    successMessage: "common.messages.updatedSuccessfully",
    onSuccess: () => {
      void refetchUsers();
    },
    onApprovalRequired: () => {
      void refetchUsers();
    },
  });

  const handleUnlock = useCallback((userId: number) => {
    unlockUser({ variables: { id: String(userId) } });
  }, [unlockUser]);

  const [sendResetLink] = useMutation(
    ADMIN_WEB_SEND_PASSWORD_RESET_LINK_MUTATION,
    {
      onCompleted: (result) => {
        const payload = result?.adminWebSendPasswordResetLink;
        if (payload?.success) {
          toast.success(payload.message || "Password reset link sent successfully!", {
            description: payload.emailSent
              ? "The user will receive an email with reset instructions"
              : "Please check the console for details",
          });
        } else {
          toast.error(payload?.message || "Failed to send reset link");
        }
      },
      onError: (err) => {
        console.error("Reset password error:", err);
        toast.error(err.message || "An error occurred. Please try again.");
      },
    }
  );

  const handleOpenAssignRole = useCallback((user: AdminUser) => {
    setUserToAssignRole(user);
    setAssigningRoleId(user.roleId?.toString() ?? "");
    setAssignRoleDialogOpen(true);
  }, []);

  const handleSaveAssignRole = async () => {
    if (!userToAssignRole) return;

    const payload = {
      id: String(userToAssignRole.id),
      input: { roleId: assigningRoleId ? parseInt(assigningRoleId) : undefined },
    };

    try {
      await updateUser({ variables: payload });
    } catch (err: any) {
      // Errors handled by mutation onError / onCompleted
    }
  };

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!selectedRoleId) {
      toast.error("Please select a role");
      return;
    }

    const input = {
      email,
      name,
      roleId: typeof selectedRoleId === "string" ? parseInt(selectedRoleId, 10) : selectedRoleId,
    };

    try {
      await createUser({ variables: { input } });
    } catch (err: any) {
      // Error handled by mutation onError
    }
  };

  const handleResetPassword = useCallback((userId: number, userName: string) => {
    setUserToReset({ id: userId, name: userName });
    setResetDialogOpen(true);
  }, []);

  const confirmResetPassword = async () => {
    if (!userToReset) return;

    setResettingUserId(userToReset.id);
    setResetDialogOpen(false);

    try {
      await sendResetLink({
        variables: {
          userId: String(userToReset.id),
        },
      });
    } finally {
      setResettingUserId(null);
      setUserToReset(null);
    }
  };

  const handleOpenAssignBranches = useCallback((user: AdminUser) => {
    setUserToAssignBranches(user);
    setPendingBranchIds(user.branches?.map((b) => b.id) ?? []);
    setAssignBranchesDialogOpen(true);
  }, []);

  const handleSaveAssignBranches = async () => {
    if (!userToAssignBranches) return;
    setSavingBranches(true);
    try {
      await setAdminBranches({
        variables: { userId: String(userToAssignBranches.id), branchIds: pendingBranchIds },
      });
    } catch {
      // Errors and approval routing handled by useApprovalMutation
    } finally {
      setSavingBranches(false);
    }
  };

  const toggleBranch = (branchId: string) => {
    setPendingBranchIds((prev) =>
      prev.includes(branchId) ? prev.filter((id) => id !== branchId) : [...prev, branchId]
    );
  };

  const [rejectReasonDialogOpen, setRejectReasonDialogOpen] = useState(false);

  const pendingCreates = pendingCreatesData?.approvalRequests?.requests ?? [];
  const pendingCreatesCount = pendingCreatesData?.approvalRequests?.total ?? 0;

  const pendingTypeLabel = selectedPendingRequest
    ? formatApprovalType(selectedPendingRequest.type)
    : translate("common.actions.actions");

  const {
    handleApprove,
    handleReject,
    handleCancel,
    isApproving,
    isRejecting,
    isCanceling,
  } = useApprovalActions({
    translate,
    onRefetch: async () => {
      await refetchPendingCreates();
      void refetchUsers();
    },
  });

  const onApprovePending = async (id: string, note?: string) => {
    const success = await handleApprove(id, pendingTypeLabel, note);
    if (success) setPendingDetailOpen(false);
  };

  const onRejectPending = async (reason: string) => {
    if (!selectedPendingRequest) return;
    const success = await handleReject(selectedPendingRequest.id, pendingTypeLabel, reason);
    if (success) {
      setRejectReasonDialogOpen(false);
      setPendingDetailOpen(false);
    }
  };

  const onCancelPending = async (id: string) => {
    const success = await handleCancel(id, pendingTypeLabel);
    if (success) setPendingDetailOpen(false);
  };

  const openPendingDetail = useCallback((request: any) => {
    setSelectedPendingRequest(request);
    setPendingDetailOpen(true);
  }, []);

  const columns = useMemo<DataTableColumn<AdminUser>[]>(
    () => [
      {
        id: "name",
        header: COMMON_TABLE_HEADERS.name,
        accessor: (user) => (
          <div className="flex items-center gap-2">
            <div className="text-sm font-medium text-foreground">{user.name}</div>
          </div>
        ),
        sortKey: "name",
      },
      {
        id: "email",
        header: COMMON_TABLE_HEADERS.email,
        accessor: (user) => (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Mail size={16} />
            {user.email}
          </div>
        ),
        sortKey: "email",
      },
      {
        id: "role",
        header: translate("adminUsers.dialogs.addUser.roleLabel"),
        accessor: (user) => (
          <div className="text-sm">
            {user.role ? (
              <Badge variant="outline" className="font-medium">
                <Shield className="h-3 w-3 mr-1 inline" />
                {user.role.name}
              </Badge>
            ) : (
              <Badge variant="default" className="font-medium">
                <Shield className="h-3 w-3 mr-1 inline" />
                {translate("adminUsers.dialogs.addUser.superAdminOption")}
              </Badge>
            )}
          </div>
        ),
        sortKey: "roleId",
      },
      {
        id: "status",
        header: COMMON_TABLE_HEADERS.status,
        accessor: (user) => (
          <div className="flex flex-col items-center gap-1">
            <StatusBadge
              status={user.isActive ? "ACTIVE" : "INACTIVE"}
              label={translateStatusOneWord(user.isActive ? "ACTIVE" : "INACTIVE", translate, user.isActive ? "ACTIVE" : "INACTIVE")}
            />
            {user.lockedAt && (
              <Badge variant="destructive" className="text-xs">
                Locked
              </Badge>
            )}
          </div>
        ),
        sortKey: "isActive",
        alignCenter: true,
      },
      {
        id: "createdAt",
        header: COMMON_TABLE_HEADERS.created,
        accessor: (user) => (
          <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
            <Calendar size={16} />
            {new Date(user.createdAt).toLocaleString(undefined, {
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
        header: COMMON_TABLE_HEADERS.actions,
        accessor: (user) => (
          <ApprovalGuardedActions entityType="AdminWebUser" entityId={String(user.id)} className="flex justify-center gap-2">
            <FdhActionButton
              type="button"
              variant="default"
              size="sm"
              onClick={() => handleOpenAssignRole(user)}
              title={translate("adminUsers.actions.assignRole")}
            >
              <Shield className="mr-2 h-4 w-4" />
              {translate("adminUsers.actions.assignRole")}
            </FdhActionButton>
            <FdhActionButton
              type="button"
              variant="default"
              size="sm"
              onClick={() => handleOpenAssignBranches(user)}
              title="Assign Branches"
            >
              <MapPin className="mr-2 h-4 w-4" />
              Assign Branches
            </FdhActionButton>
            <FdhActionButton
              type="button"
              variant="warning"
              size="sm"
              onClick={() => handleResetPassword(user.id, user.name)}
              disabled={resettingUserId === user.id}
              title={translate("common.actions.resetPassword")}
              className="disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Key className="mr-2 h-4 w-4" />
              {resettingUserId === user.id
                ? translate("common.actions.resetting")
                : translate("common.actions.resetPassword")}
            </FdhActionButton>
            {!user.isActive && user.hasPassword && (
              <FdhActionButton
                type="button"
                variant="default"
                size="sm"
                onClick={() => updateUser({ variables: { id: String(user.id), input: { isActive: true } } })}
                title="Activate Account"
              >
                <UserCheck className="mr-2 h-4 w-4" />
                Activate
              </FdhActionButton>
            )}
            {user.lockedAt && (
              <FdhActionButton
                type="button"
                variant="warning"
                size="sm"
                onClick={() => handleUnlock(user.id)}
                title="Unlock Account"
              >
                <LockOpen className="mr-2 h-4 w-4" />
                Unlock
              </FdhActionButton>
            )}
          </ApprovalGuardedActions>
        ),
        alignCenter: true,
      },
    ],
    [translate, handleOpenAssignRole, handleOpenAssignBranches, handleResetPassword, handleUnlock, resettingUserId]
  );

  return (
    <>
      <TablePageCard
        title={
          <>
            <span>{translate("adminUsers.title")}</span>
            <p className="mt-1 text-sm text-muted-foreground">
              {translate("adminUsers.subtitle")}
            </p>
          </>
        }
        controls={
          <FdhActionButton
            type="button"
            variant="submit"
            size="sm"
            onClick={() => setShowAddModal(true)}
          >
            <Plus className="mr-2 h-4 w-4" />
            {translate("adminUsers.actions.addAdminUser")}
          </FdhActionButton>
        }
        error={error?.message}
      >
        <DataTable<AdminUser>
          {...server.tableProps}
          search={server.search}
          data={users}
          columns={columns}
          initialSortKey="createdAt"
          searchPlaceholder={translate("adminUsers.searchPlaceholder") || "Search admin users..."}
          showRowNumbers
          rowNumberHeader="#"
          serverPage={pagination?.page ?? 1}
          serverTotalPages={pagination?.totalPages ?? 1}
          serverTotal={pagination?.total ?? 0}
          serverLoading={loading && !hasData}
        />

        {/* Pending Admin User Creations */}
        {pendingCreatesCount > 0 && (
          <div className="mt-6">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <Badge variant="secondary" className="bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400">
                      {pendingCreatesCount}
                    </Badge>
                    Pending Admin User Creations
                  </CardTitle>
                  <p className="mt-1 text-sm text-muted-foreground">
                    These admin user creations are awaiting approval before they are created.
                  </p>
                </div>
              </CardHeader>
              <CardContent>
                <ApprovalTable
                  requests={pendingCreates}
                  onView={openPendingDetail}
                  showApprove
                  showReject
                  showCancel
                />
              </CardContent>
            </Card>
          </div>
        )}
      </TablePageCard>

      {/* Add User Dialog */}
      <Dialog open={showAddModal} onOpenChange={setShowAddModal}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{translate("adminUsers.dialogs.addUser.title")}</DialogTitle>
            <DialogDescription>
              {translate("adminUsers.dialogs.addUser.description")}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleAddUser} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="name">
                {translate("adminUsers.dialogs.addUser.nameLabel")}
              </Label>
              <Input
                id="name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="John Doe"
                disabled={addLoading}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="email">
                {translate("adminUsers.dialogs.addUser.emailLabel")}
              </Label>
              <Input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="john@example.com"
                disabled={addLoading}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="role">
                {translate("adminUsers.dialogs.addUser.roleLabel")}
              </Label>
              <Select
                value={selectedRoleId ? selectedRoleId.toString() : ""}
                onValueChange={(value) => setSelectedRoleId(parseInt(value))}
                disabled={addLoading || rolesLoading}
              >
                <SelectTrigger id="role">
                  <SelectValue placeholder={translate("adminUsers.dialogs.addUser.roleLabel")} />
                </SelectTrigger>
                <SelectContent>
                  {roles
                    .filter((r) => r.isActive)
                    .map((role) => (
                      <SelectItem key={role.id} value={role.id.toString()}>
                        {role.name}
                        {role.description && ` - ${role.description}`}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                {translate("adminUsers.dialogs.addUser.roleHint")}
              </p>
            </div>

            <div className="bg-muted border border-border rounded-lg p-3">
              <p className="text-sm text-muted-foreground">
                <strong className="text-foreground">
                  {translate("adminUsers.dialogs.addUser.noteTitle")}
                </strong>{" "}
                {translate("adminUsers.dialogs.addUser.noteBody")}
              </p>
            </div>

            <DialogFooter>
              <FdhActionButton
                type="button"
                variant="cancel"
                onClick={() => {
                  setShowAddModal(false);
                  setEmail("");
                  setName("");
                  const superAdmin = roles.find((r) => r.name === "Super Admin" && r.isActive);
                  const firstActive = roles.find((r) => r.isActive);
                  const defaultRoleId = superAdmin?.id ?? firstActive?.id ?? 0;
                  setSelectedRoleId(defaultRoleId ? parseInt(String(defaultRoleId), 10) : 0);
                }}
                disabled={addLoading}
              >
                {translate("common.actions.cancel")}
              </FdhActionButton>
              <FdhActionButton
                type="submit"
                variant="submit"
                disabled={addLoading}
              >
                {addLoading
                  ? translate("common.state.creating")
                  : translate("adminUsers.actions.createUser")}
              </FdhActionButton>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Assign Role Dialog */}
      <Dialog open={assignRoleDialogOpen} onOpenChange={setAssignRoleDialogOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{translate("adminUsers.dialogs.assignRole.title")}</DialogTitle>
            <DialogDescription>
              {translate("adminUsers.dialogs.assignRole.description")} <strong>{userToAssignRole?.email}</strong>
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="assign-role">{translate("adminUsers.dialogs.assignRole.roleLabel")}</Label>
              <Select value={assigningRoleId} onValueChange={setAssigningRoleId}>
                <SelectTrigger id="assign-role">
                  <SelectValue placeholder={translate("adminUsers.dialogs.assignRole.selectRolePlaceholder")} />
                </SelectTrigger>
                <SelectContent>
                  {roles.filter(r => r.isActive).map((role) => (
                    <SelectItem key={role.id} value={role.id.toString()}>
                      {role.name}
                      {role.description && (
                        <span className="text-xs text-muted-foreground ml-2">
                          — {role.description}
                        </span>
                      )}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                {translate("adminUsers.dialogs.assignRole.currentRole")} <strong>{userToAssignRole?.role?.name ?? translate("common.labels.notAvailable")}</strong>
              </p>
            </div>
          </div>
          <DialogFooter>
            <FdhActionButton variant="cancel" onClick={() => setAssignRoleDialogOpen(false)}>
              {translate("common.actions.cancel")}
            </FdhActionButton>
            <FdhActionButton variant="submit" onClick={handleSaveAssignRole}>
              {translate("adminUsers.actions.saveRole")}
            </FdhActionButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Assign Branches Dialog */}
      <Dialog open={assignBranchesDialogOpen} onOpenChange={(open) => {
          setAssignBranchesDialogOpen(open);
          if (!open) {
            setUserToAssignBranches(null);
            setPendingBranchIds([]);
          }
        }}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Assign Branches</DialogTitle>
            <DialogDescription>
              Select branches for <strong>{userToAssignBranches?.email}</strong>. Unchecking a branch removes the assignment.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-4 max-h-80 overflow-y-auto">
            {branchesLoading && (
              <p className="text-sm text-muted-foreground">Loading branches...</p>
            )}
            {!branchesLoading && activeBranches.length === 0 && (
              <p className="text-sm text-muted-foreground">No active branches found.</p>
            )}
            {activeBranches.map((branch) => (
              <div key={branch.id} className="flex items-center gap-3 px-1">
                <Checkbox
                  id={`branch-${branch.id}`}
                  checked={pendingBranchIds.includes(branch.id)}
                  onCheckedChange={() => toggleBranch(branch.id)}
                />
                <label htmlFor={`branch-${branch.id}`} className="text-sm cursor-pointer">
                  {branch.name}
                </label>
              </div>
            ))}
          </div>
          <DialogFooter>
            <FdhActionButton
              variant="cancel"
              onClick={() => setAssignBranchesDialogOpen(false)}
              disabled={savingBranches}
            >
              Cancel
            </FdhActionButton>
            <FdhActionButton
              variant="submit"
              onClick={handleSaveAssignBranches}
              disabled={savingBranches}
            >
              {savingBranches ? "Saving..." : "Save"}
            </FdhActionButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reset Password Confirmation Dialog */}
      <AlertDialog open={resetDialogOpen} onOpenChange={setResetDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{translate("adminUsers.dialogs.resetPassword.title")}</AlertDialogTitle>
            <AlertDialogDescription>
              {translate("adminUsers.dialogs.resetPassword.description")} <strong>{userToReset?.name}</strong>?
              <br /><br />
              {translate("adminUsers.dialogs.resetPassword.note")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel asChild>
              <FdhActionButton variant="cancel">{translate("common.actions.cancel")}</FdhActionButton>
            </AlertDialogCancel>
            <AlertDialogAction asChild>
              <FdhActionButton variant="submit" onClick={confirmResetPassword}>
                {translate("common.actions.resetPassword")}
              </FdhActionButton>
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Pending Admin Create Detail Dialog */}
      {selectedPendingRequest && (
        <ApprovalDetailDialog
          open={pendingDetailOpen}
          onOpenChange={setPendingDetailOpen}
          request={selectedPendingRequest}
          onApprove={onApprovePending}
          onReject={() => setRejectReasonDialogOpen(true)}
          onCancel={onCancelPending}
          isApproving={isApproving}
          isRejecting={isRejecting}
          isCanceling={isCanceling}
        />
      )}

      <RejectReasonDialog
        open={rejectReasonDialogOpen}
        onOpenChange={setRejectReasonDialogOpen}
        onReject={onRejectPending}
        disabled={isRejecting}
      />
    </>
  );
}

export default function AdminUsersPage() {
  return <AdminUsersTable />;
}

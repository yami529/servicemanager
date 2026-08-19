"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Shield } from "lucide-react";
import { toast } from "sonner";
import { gql, useQuery } from "@apollo/client";
import { useApprovalMutation } from "@/hooks/use-approval-mutation";
import { ApprovalGuardedActions } from "@/components/approvals/approval-guard";
import { DataTable, type DataTableColumn, COMMON_TABLE_HEADERS } from "@/components/data-table";
import { Button } from "@/components/ui/button";
import { FdhActionButton } from "@/components/ui/fdh-action-button";
import { TablePageCard } from "@/components/ui/table-page-card";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/ui/status-badge";
import { useI18n } from "@/components/providers/i18n-provider";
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

const DELETE_ROLE = gql`
  mutation DeleteRole($id: ID!) {
    deleteRole(id: $id)
  }
`;

const ROLES_QUERY = gql`
  query Roles {
    roles {
      id
      name
      description
      isSystem
      isActive
      permissions {
        id
        resource
        action
      }
      createdAt
      updatedAt
    }
  }
`;

interface Role {
  id: number;
  name: string;
  description: string | null;
  isSystem: boolean;
  isActive: boolean;
  permissions: Array<{ id: number; resource: string; action: string }>;
  createdAt: string;
  updatedAt: string;
}

export default function RolesPage() {
  const router = useRouter();
  useI18n();
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [roleToDelete, setRoleToDelete] = useState<Role | null>(null);

  const { data, loading, error, refetch } = useQuery(ROLES_QUERY);
  const roles: Role[] = (data?.roles ?? []) as Role[];

  const [deleteRole] = useApprovalMutation(DELETE_ROLE, {
    checkSuccess: (data) => !!data?.deleteRole,
    successMessage: "common.messages.deletedSuccessfully",
    onSuccess: () => {
      refetch();
    },
  });

  const handleEdit = (roleId: number) => {
    router.push(`/system/roles/${roleId}`);
  };

  const handleDelete = (role: Role) => {
    if (role.isSystem) {
      toast.error("Cannot delete system roles");
      return;
    }
    setRoleToDelete(role);
    setDeleteDialogOpen(true);
  };

  const columns: DataTableColumn<Role>[] = [
    {
      id: "name",
      header: "Role Name",
      accessor: (role) => (
        <div className="flex items-center gap-2">
          <Shield className="h-4 w-4 text-blue-600" />
          <span className="font-medium">{role.name}</span>
          {role.isSystem && (
            <Badge variant="secondary" className="text-xs">
              System
            </Badge>
          )}
        </div>
      ),
      sortKey: "name",
    },
    {
      id: "description",
      header: "Description",
      accessor: (role) => (
        <span className="text-sm text-muted-foreground">
          {role.description || "-"}
        </span>
      ),
    },
    {
      id: "permissions",
      header: "Permissions",
      accessor: (role) => (
        <Badge variant="outline" className="font-mono">
          {role.permissions.length}
        </Badge>
      ),
      alignCenter: true,
      sortKey: "permissions",
    },
    {
      id: "status",
      header: COMMON_TABLE_HEADERS.status,
      accessor: (role) => <StatusBadge status={role.isActive ? "ACTIVE" : "INACTIVE"} />,
      alignCenter: true,
      sortKey: "isActive",
    },
    {
      id: "actions",
      header: COMMON_TABLE_HEADERS.actions,
      accessor: (role) => (
        <ApprovalGuardedActions entityType="Role" entityId={String(role.id)} className="flex justify-center gap-2">
          <FdhActionButton
            variant="edit"
            size="sm"
            onClick={() => handleEdit(role.id)}
          >
            Edit
          </FdhActionButton>
          {!role.isSystem && (
            <FdhActionButton
              variant="delete"
              size="sm"
              onClick={() => handleDelete(role)}
            >
              Delete
            </FdhActionButton>
          )}
        </ApprovalGuardedActions>
      ),
      alignCenter: true,
    },
  ];

  return (
    <>
      <TablePageCard
        title={
          <div>
            <p className="font-semibold text-lg flex items-center gap-2">
              <Shield className="h-6 w-6 text-blue-600" />
              Roles & Permissions
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              Manage admin roles and their permissions
            </p>
          </div>
        }
        controls={
          <Button
            type="button"
            size="sm"
            onClick={() => router.push("/system/roles/new")}
            className="bg-[#f59e0b] text-white hover:bg-[#d97706]"
          >
            <Plus className="mr-2 h-4 w-4" />
            Create Role
          </Button>
        }
        error={error ? `Failed to load roles: ${error.message}` : undefined}
      >
        <DataTable<Role>
          data={roles}
          columns={columns}
          searchableKeys={["name", "description"]}
          initialSortKey="name"
          pageSize={10}
          searchPlaceholder="Search roles..."
          showRowNumbers
          rowNumberHeader="#"
        />
      </TablePageCard>

      {/* Delete Confirmation Dialog */}
      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Role</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete the role{" "}
              <strong>{roleToDelete?.name}</strong>?
              <br />
              <br />
              This action cannot be undone. Users with this role will lose their
              permissions.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                if (!roleToDelete) return;
                try {
                  await deleteRole({ variables: { id: roleToDelete.id } });
                } catch (err: any) {
                  // Errors handled by mutation onError / onCompleted
                }
                setDeleteDialogOpen(false);
              }}
              className="bg-red-600 hover:bg-red-700"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

"use client";

import { gql, useQuery, useMutation } from "@apollo/client";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { RowActionsMenu } from "@/components/ui/row-actions-menu";
import { TablePageCard } from "@/components/ui/table-page-card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/components/providers/i18n-provider";
import { COMMON_TABLE_HEADERS, DataTable, type DataTableColumn } from "@/components/data-table";
import { Calendar, Shield } from "lucide-react";
import { StatusBadge } from "@/components/ui/status-badge";
import { translateStatusOneWord } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";

const ADMIN_WEB_USERS_QUERY = gql`
  query AdminWebUsers($page: Int, $pageSize: Int, $search: String) {
    adminWebUsers(page: $page, pageSize: $pageSize, search: $search) {
      data {
        id
        email
        name
        isActive
        roleId
        role {
          id
          name
        }
        createdAt
      }
      pagination {
        total
        page
        pageSize
        totalPages
      }
    }
  }
`;

const GET_ROLES_QUERY = gql`
  query GetRoles {
    roles {
      id
      name
      description
    }
  }
`;

const UPDATE_USER_MUTATION = gql`
  mutation UpdateAdminWebUser($id: ID!, $input: AdminWebUpdateUserInput!) {
    adminWebUpdateUser(id: $id, input: $input) {
      id
      email
      name
      roleId
      role {
        id
        name
      }
      isActive
    }
  }
`;

export default function AdminWebUsersPage() {
  const { data, loading, error, refetch } = useQuery(ADMIN_WEB_USERS_QUERY);
  const { data: rolesData } = useQuery(GET_ROLES_QUERY);
  const [updateUser] = useMutation(UPDATE_USER_MUTATION);
  const { translate } = useI18n();
  const { toast } = useToast();

  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [selectedUser, setSelectedUser] = useState<any>(null);
  const [selectedRoleId, setSelectedRoleId] = useState<string>("");

  const rows = (data?.adminWebUsers?.data ?? []) as any[];
  const roles = (rolesData?.roles ?? []) as any[];

  const handleEditRole = (user: any) => {
    setSelectedUser(user);
    setSelectedRoleId(user.roleId?.toString() || "");
    setEditDialogOpen(true);
  };

  const handleSaveRole = async () => {
    if (!selectedUser) return;

    try {
      await updateUser({
        variables: {
          id: selectedUser.id,
          input: {
            roleId: selectedRoleId ? parseInt(selectedRoleId) : null,
          },
        },
      });

      toast({
        title: "Success",
        description: `Role updated for ${selectedUser.email}`,
      });

      setEditDialogOpen(false);
      refetch();
    } catch (err: any) {
      toast({
        title: "Error",
        description: err.message,
        variant: "destructive",
      });
    }
  };

  const columns: DataTableColumn<any>[] = [
    {
      id: "email",
      header: COMMON_TABLE_HEADERS.email,
      accessor: (row) => row.email,
      sortKey: "email",
    },
    {
      id: "name",
      header: COMMON_TABLE_HEADERS.name,
      accessor: (row) => row.name ?? "-",
      sortKey: "name",
    },
    {
      id: "role",
      header: "Role",
      accessor: (row) => (
        <div className="flex items-center gap-2">
          <Shield size={16} className="text-primary" />
          <span>{row.role?.name || "No Role"}</span>
        </div>
      ),
      sortKey: "roleId",
    },
    {
      id: "status",
      header: COMMON_TABLE_HEADERS.status,
      accessor: (row) => (
        <StatusBadge
          status={row.isActive ? "ACTIVE" : "INACTIVE"}
          label={translateStatusOneWord(row.isActive ? "ACTIVE" : "INACTIVE", translate, row.isActive ? "ACTIVE" : "INACTIVE")}
        />
      ),
      sortKey: "isActive",
      alignCenter: true,
    },
    {
      id: "createdAt",
      header: COMMON_TABLE_HEADERS.created,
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
      header: "Actions",
      accessor: (row) => (
        <RowActionsMenu actions={[
          { label: "Assign Role", onClick: () => handleEditRole(row) },
        ]} />
      ),
      alignCenter: true,
    },
  ];

  return (
    <>
      <TablePageCard
        title={translate("adminUsers.title")}
        controls={
          <Button variant="outline" size="sm" className="text-muted-foreground" onClick={() => refetch()}>
            {translate("common.actions.refresh")}
          </Button>
        }
        error={error?.message}
      >
        <DataTable<any>
          data={rows}
          columns={columns}
          searchableKeys={["email", "name"]}
          initialSortKey="createdAt"
          pageSize={10}
          searchPlaceholder={translate("common.actions.search") || "Search admin users..."}
          showRowNumbers
          rowNumberHeader="#"
        />
      </TablePageCard>

      {/* Role Assignment Dialog */}
      <Dialog open={editDialogOpen} onOpenChange={setEditDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Assign Role</DialogTitle>
            <DialogDescription>
              Change the role for {selectedUser?.email}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="role">Role</Label>
              <Select
                value={selectedRoleId}
                onValueChange={setSelectedRoleId}
              >
                <SelectTrigger id="role">
                  <SelectValue placeholder="Select a role" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">No Role</SelectItem>
                  {roles.map((role: any) => (
                    <SelectItem key={role.id} value={role.id}>
                      {role.name}
                      {role.description && (
                        <span className="text-xs text-muted-foreground ml-2">
                          - {role.description}
                        </span>
                      )}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {selectedUser && (
              <div className="text-sm text-muted-foreground">
                <p>Current Role: {selectedUser.role?.name || "None"}</p>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setEditDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button onClick={handleSaveRole}>
              Save Role
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

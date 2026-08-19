"use client";

import { useState, useEffect } from "react";
import { useRouter, useParams } from "next/navigation";
import { ArrowLeft, Save, Shield, CheckSquare, Square } from "lucide-react";
import { toast } from "sonner";
import { gql, useQuery } from "@apollo/client";
import { useApprovalMutation } from "@/hooks/use-approval-mutation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Separator } from "@/components/ui/separator";
import { Badge } from "@/components/ui/badge";
import { ApprovalGuardedActions } from "@/components/approvals/approval-guard";
import { DASHBOARD_WIDGETS } from "@/lib/dashboard/widget-catalog";

const ROLE_QUERY = gql`
  query Role($id: ID!) {
    role(id: $id) {
      id
      name
      description
      isSystem
      isActive
      permissions {
        id
        resource
        action
        description
      }
      enabledDashboardWidgets
    }
  }
`;

const PERMISSIONS_QUERY = gql`
  query Permissions {
    permissions {
      id
      resource
      action
      description
    }
  }
`;

const CREATE_ROLE = gql`
  mutation CreateRole($input: CreateRoleInput!) {
    createRole(input: $input) {
      id
      name
    }
  }
`;

const UPDATE_ROLE = gql`
  mutation UpdateRole($id: ID!, $input: UpdateRoleInput!) {
    updateRole(id: $id, input: $input) {
      id
      name
    }
  }
`;

interface Permission {
  id: number;
  resource: string;
  action: string;
  description: string | null;
}

interface Role {
  id: number;
  name: string;
  description: string | null;
  isSystem: boolean;
  isActive: boolean;
  permissions: Permission[];
  enabledDashboardWidgets: string[];
}

export default function EditRolePage() {
  const router = useRouter();
  const params = useParams();
  const roleId = params.id as string;

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [selectedPermissions, setSelectedPermissions] = useState<Set<number>>(new Set());
  const [selectedWidgets, setSelectedWidgets] = useState<Set<string>>(new Set());

  const { data: roleData, loading: roleLoading } = useQuery(ROLE_QUERY, {
    variables: { id: roleId },
    skip: roleId === "new",
  });

  const { data: permissionsData, loading: permissionsLoading } = useQuery(PERMISSIONS_QUERY);

  const [createRole] = useApprovalMutation(CREATE_ROLE, {
    checkSuccess: (data) => !!data?.createRole,
    successMessage: "common.messages.createdSuccessfully",
    onSuccess: (data) => {
      router.push("/system/roles");
    },
  });
  const [updateRole] = useApprovalMutation(UPDATE_ROLE, {
    checkSuccess: (data) => !!data?.updateRole,
    successMessage: "common.messages.updatedSuccessfully",
    onSuccess: (data) => {
      router.push("/system/roles");
    },
  });

  const role: Role | undefined = roleData?.role;
  const allPermissions: Permission[] = (permissionsData?.permissions ?? []) as Permission[];

  // Group permissions by resource
  const permissionsByResource = allPermissions.reduce((acc, perm) => {
    if (!acc[perm.resource]) {
      acc[perm.resource] = [];
    }
    acc[perm.resource].push(perm);
    return acc;
  }, {} as Record<string, Permission[]>);

  useEffect(() => {
    if (role) {
      setName(role.name);
      setDescription(role.description || "");
      setSelectedPermissions(new Set(role.permissions.map((p) => Number(p.id))));
      setSelectedWidgets(new Set(role.enabledDashboardWidgets));
    }
  }, [role]);

  const handlePermissionToggle = (permissionId: number) => {
    const id = Number(permissionId);
    const newSelected = new Set(selectedPermissions);
    if (newSelected.has(id)) {
      newSelected.delete(id);
    } else {
      newSelected.add(id);
    }
    setSelectedPermissions(newSelected);
  };

  const handleSelectAllForResource = (resource: string) => {
    const resourcePerms = permissionsByResource[resource];
    const allSelected = resourcePerms.every((p) => selectedPermissions.has(Number(p.id)));

    const newSelected = new Set(selectedPermissions);
    resourcePerms.forEach((p) => {
      if (allSelected) {
        newSelected.delete(Number(p.id));
      } else {
        newSelected.add(Number(p.id));
      }
    });
    setSelectedPermissions(newSelected);
  };

  const handleWidgetToggle = (key: string) => {
    const newSelected = new Set(selectedWidgets);
    if (newSelected.has(key)) {
      newSelected.delete(key);
    } else {
      newSelected.add(key);
    }
    setSelectedWidgets(newSelected);
  };

  const handleSelectAllForCategory = (category: "stat" | "chart") => {
    const categoryWidgets = DASHBOARD_WIDGETS.filter((w) => w.category === category);
    const allSelected = categoryWidgets.every((w) => selectedWidgets.has(w.key));

    const newSelected = new Set(selectedWidgets);
    categoryWidgets.forEach((w) => {
      if (allSelected) {
        newSelected.delete(w.key);
      } else {
        newSelected.add(w.key);
      }
    });
    setSelectedWidgets(newSelected);
  };

  const handleSave = async () => {
    if (!name.trim()) {
      toast.error("Role name is required");
      return;
    }
    const permissionIds = Array.from(selectedPermissions).map(Number);
    const enabledDashboardWidgets = Array.from(selectedWidgets);
    const input = {
      name: name.trim(),
      description: description.trim() || undefined,
      permissionIds,
      enabledDashboardWidgets,
    };

    if (isNew) {
      await createRole({ variables: { input } });
    } else {
      await updateRole({ variables: { id: roleId, input } });
    }
  };

  const isNew = roleId === "new";

  if (roleLoading || permissionsLoading) {
    return (
      <div className="min-h-screen bg-background px-4 py-6">
        <p className="text-sm text-muted-foreground">Loading...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background px-4 py-6">
      <div className="max-w-6xl mx-auto">
        {/* Header */}
        <div className="mb-6 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => router.push("/system/roles")}
            >
              <ArrowLeft className="h-4 w-4 mr-2" />
              Back
            </Button>
            <div>
              <h1 className="text-2xl font-bold flex items-center gap-2">
                <Shield className="h-6 w-6 text-blue-600" />
                {isNew ? "Create Role" : `Edit Role: ${role?.name}`}
              </h1>
              {role?.isSystem && (
                <Badge variant="secondary" className="mt-1">
                  System Role
                </Badge>
              )}
            </div>
          </div>
          {isNew ? (
            <Button
              type="button"
              onClick={handleSave}
              className="bg-[#f59e0b] text-white hover:bg-[#d97706]"
            >
              <Save className="h-4 w-4 mr-2" />
              Save Role
            </Button>
          ) : (
            <ApprovalGuardedActions entityType="Role" entityId={roleId}>
              <Button
                type="button"
                onClick={handleSave}
                className="bg-[#f59e0b] text-white hover:bg-[#d97706]"
              >
                <Save className="h-4 w-4 mr-2" />
                Save Role
              </Button>
            </ApprovalGuardedActions>
          )}
        </div>

        {/* Role Details */}
        <Card className="mb-6">
          <CardHeader>
            <CardTitle>Role Details</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <Label htmlFor="name">Role Name *</Label>
              <Input
                id="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Operations Manager"
                disabled={false}
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="description">Description</Label>
              <Input
                id="description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Brief description of this role"
                disabled={false}
                className="mt-1"
              />
            </div>
          </CardContent>
        </Card>

        {/* Permissions */}
        <Card>
          <CardHeader>
            <CardTitle>Permissions</CardTitle>
            <p className="text-sm text-muted-foreground mt-1">
              Select the permissions for this role. Selected: {selectedPermissions.size} /{" "}
              {allPermissions.length}
            </p>
          </CardHeader>
          <CardContent>
            <div className="space-y-6">
              {Object.entries(permissionsByResource).map(([resource, permissions]) => {
                const allSelected = permissions.every((p) =>
                  selectedPermissions.has(Number(p.id))
                );
                const someSelected = permissions.some((p) =>
                  selectedPermissions.has(Number(p.id))
                );

                return (
                  <div key={resource} className="border rounded-lg p-4">
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleSelectAllForResource(resource)}
                          disabled={false}
                          className="flex items-center gap-2 text-sm font-semibold text-foreground hover:text-blue-600 disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          {allSelected ? (
                            <CheckSquare className="h-5 w-5 text-blue-600" />
                          ) : someSelected ? (
                            <Square className="h-5 w-5 text-blue-400" />
                          ) : (
                            <Square className="h-5 w-5" />
                          )}
                          <span className="uppercase tracking-wide">
                            {resource.replace(/_/g, " ")}
                          </span>
                        </button>
                        <Badge variant="outline" className="text-xs">
                          {permissions.filter((p) => selectedPermissions.has(Number(p.id))).length} /{" "}
                          {permissions.length}
                        </Badge>
                      </div>
                    </div>

                    <Separator className="mb-3" />

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                      {permissions.map((permission) => (
                        <div
                          key={permission.id}
                          className="flex items-start space-x-2 p-2 rounded hover:bg-gray-50"
                        >
                          <Checkbox
                            id={`perm-${permission.id}`}
                            checked={selectedPermissions.has(Number(permission.id))}
                            onCheckedChange={() =>
                              handlePermissionToggle(Number(permission.id))
                            }
                            disabled={false}
                          />
                          <div className="flex-1">
                            <label
                              htmlFor={`perm-${permission.id}`}
                              className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70 cursor-pointer"
                            >
                              <span className="text-blue-600">{permission.action}</span>
                            </label>
                            {permission.description && (
                              <p className="text-xs text-muted-foreground mt-0.5">
                                {permission.description}
                              </p>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>

        {/* Dashboard Widgets */}
        <Card className="mt-6">
          <CardHeader>
            <CardTitle>Dashboard Widgets</CardTitle>
            <p className="text-sm text-muted-foreground mt-1">
              Choose which dashboard widgets this role can see. Selected:{" "}
              {selectedWidgets.size} / {DASHBOARD_WIDGETS.length}
            </p>
          </CardHeader>
          <CardContent>
            <div className="space-y-6">
              {(["stat", "chart"] as const).map((category) => {
                const categoryWidgets = DASHBOARD_WIDGETS.filter((w) => w.category === category);
                const allSelected = categoryWidgets.every((w) => selectedWidgets.has(w.key));
                const someSelected = categoryWidgets.some((w) => selectedWidgets.has(w.key));
                const label = category === "stat" ? "Stat Cards" : "Charts";

                return (
                  <div key={category} className="border rounded-lg p-4">
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleSelectAllForCategory(category)}
                          className="flex items-center gap-2 text-sm font-semibold text-foreground hover:text-blue-600"
                        >
                          {allSelected ? (
                            <CheckSquare className="h-5 w-5 text-blue-600" />
                          ) : someSelected ? (
                            <Square className="h-5 w-5 text-blue-400" />
                          ) : (
                            <Square className="h-5 w-5" />
                          )}
                          <span className="uppercase tracking-wide">{label}</span>
                        </button>
                        <Badge variant="outline" className="text-xs">
                          {categoryWidgets.filter((w) => selectedWidgets.has(w.key)).length} /{" "}
                          {categoryWidgets.length}
                        </Badge>
                      </div>
                    </div>

                    <Separator className="mb-3" />

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                      {categoryWidgets.map((widget) => (
                        <div
                          key={widget.key}
                          className="flex items-start space-x-2 p-2 rounded hover:bg-gray-50"
                        >
                          <Checkbox
                            id={`widget-${widget.key}`}
                            checked={selectedWidgets.has(widget.key)}
                            onCheckedChange={() => handleWidgetToggle(widget.key)}
                          />
                          <label
                            htmlFor={`widget-${widget.key}`}
                            className="text-sm font-medium leading-none cursor-pointer"
                          >
                            {widget.label}
                          </label>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>

        {/* Save Button (Mobile) */}
        <div className="mt-6 flex justify-end md:hidden">
          {isNew ? (
            <Button
              type="button"
              onClick={handleSave}
              className="w-full bg-[#f59e0b] text-white hover:bg-[#d97706]"
            >
              <Save className="h-4 w-4 mr-2" />
              Save Role
            </Button>
          ) : (
            <ApprovalGuardedActions entityType="Role" entityId={roleId} className="w-full">
              <Button
                type="button"
                onClick={handleSave}
                className="w-full bg-[#f59e0b] text-white hover:bg-[#d97706]"
              >
                <Save className="h-4 w-4 mr-2" />
                Save Role
              </Button>
            </ApprovalGuardedActions>
          )}
        </div>


      </div>
    </div>
  );
}

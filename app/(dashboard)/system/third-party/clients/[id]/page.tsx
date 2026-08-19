"use client";

import { useState, useEffect } from "react";
import { use } from "react";
import Link from "next/link";
import { useI18n } from "@/components/providers/i18n-provider";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { COMMON_TABLE_HEADERS, DataTable, type DataTableColumn } from "@/components/data-table";
import { Button } from "@/components/ui/button";
import { FdhActionButton } from "@/components/ui/fdh-action-button";
import { RowActionsMenu } from "@/components/ui/row-actions-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ArrowLeft,
  Plus,
  Copy,
  Check,
  Activity,
  AlertTriangle,
  Ban,
  BookOpen,
  Calendar,
  Download,
  Key,
  Play,
  Trash2,
} from "lucide-react";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatStatusOneWord } from "@/lib/utils";
import { toast } from "sonner";
import {
  getEndpointsForPermissions,
  generatePostmanCollection,
} from "@/lib/third-party/endpoints";

function downloadPostmanCollection(collection: object, filename: string) {
  const blob = new Blob([JSON.stringify(collection, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

interface Token {
  id: string;
  keyPrefix: string;
  name: string | null;
  description: string | null;
  status: string;
  permissions: { key: string; requiresApproval: boolean }[];
  expiresAt: string | null;
  lastUsedAt: string | null;
  usageCount: number;
  createdAt: string;
  daysUntilExpiry: number | null;
}

export default function ClientDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const { translate, locale } = useI18n();
  const dateLocale = locale === "pt" ? "pt-PT" : "en-US";

  const AVAILABLE_PERMISSIONS = [
    { id: "registrations:read",    label: translate("thirdParty.clientDetail.permissions.read"),   canRequireApproval: false },
    { id: "registrations:create",  label: translate("thirdParty.clientDetail.permissions.create"), canRequireApproval: true  },
    { id: "registrations:list",    label: translate("thirdParty.clientDetail.permissions.list"),   canRequireApproval: false },
    { id: "users:read",            label: "Users: Read",              canRequireApproval: false },
    { id: "users:create",          label: "Users: Create",            canRequireApproval: true  },
    { id: "users:update",          label: "Users: Update",            canRequireApproval: true  },
    { id: "users:deactivate",      label: "Users: Deactivate",        canRequireApproval: true  },
    { id: "users:reactivate",     label: "Users: Reactivate",        canRequireApproval: true  },
    { id: "users:reset-password", label: "Users: Reset Password",    canRequireApproval: true  },
    { id: "users:delete",          label: "Users: Delete",            canRequireApproval: true  },
    { id: "merchants:read",        label: "Merchants: Read",          canRequireApproval: false },
    { id: "merchants:create",      label: "Merchants: Create",        canRequireApproval: true  },
    { id: "merchants:update",      label: "Merchants: Update",        canRequireApproval: true  },
    { id: "merchants:delete",      label: "Merchants: Delete",        canRequireApproval: true  },
    { id: "merchant-users:assign", label: "Merchant Users: Assign",   canRequireApproval: true  },
    { id: "merchant-users:remove", label: "Merchant Users: Remove",   canRequireApproval: true  },
    { id: "forex:read",            label: "Forex: Read",              canRequireApproval: false },
    { id: "forex:create",          label: "Forex: Create",            canRequireApproval: true  },
    { id: "forex:update",          label: "Forex: Update",            canRequireApproval: true  },
    { id: "forex:delete",          label: "Forex: Delete",            canRequireApproval: true  },
    { id: "admin-users:create",    label: "Admin Users: Create",      canRequireApproval: true  },
  ];

  const columns: DataTableColumn<any>[] = [
    {
      id: "name",
      header: COMMON_TABLE_HEADERS.name,
      accessor: (row) => (
        <div>
          <p className="font-medium">
            {row.name || translate("thirdParty.clientDetail.unnamedToken")}
          </p>
          <p className="text-xs text-muted-foreground font-mono">
            {row.keyPrefix}
          </p>
        </div>
      ),
      sortKey: "name",
    },
    {
      id: "status",
      header: COMMON_TABLE_HEADERS.status,
      accessor: (row) => {
        const label = formatStatusOneWord(row.status, "UNKNOWN");
        const tone = row.status === "SUSPENDED" ? "warning" : undefined;
        return <StatusBadge status={row.status} label={label} tone={tone} />;
      },
      sortKey: "status",
      alignCenter: true,
    },
    {
      id: "createdAt",
      header: COMMON_TABLE_HEADERS.created,
      accessor: (row) => (
        <div className="text-sm">
          <span className="inline-flex items-center gap-2 text-sm text-muted-foreground">
            <Calendar size={16} />
            {new Date(row.createdAt).toLocaleString(dateLocale, {
              year: "numeric",
              month: "short",
              day: "2-digit",
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit",
            })}
          </span>
        </div>
      ),
      sortKey: "createdAt",
    },
    {
      id: "expiresAt",
      header: COMMON_TABLE_HEADERS.expires,
      accessor: (row) => (
        <div className="text-sm">
          {row.expiresAt ? (
            <>
              <span className="inline-flex items-center gap-2 text-sm text-muted-foreground">
                <Calendar size={16} />
                {new Date(row.expiresAt).toLocaleString(dateLocale, {
                  year: "numeric",
                  month: "short",
                  day: "2-digit",
                  hour: "2-digit",
                  minute: "2-digit",
                  second: "2-digit",
                })}
              </span>
              {row.daysUntilExpiry !== null && (
                <div
                  className={`text-xs ${row.daysUntilExpiry < 30
                    ? "text-destructive"
                    : row.daysUntilExpiry < 90
                      ? "text-fdh-orange"
                      : "text-muted-foreground"
                    }`}
                >
                  {row.daysUntilExpiry > 0
                    ? `${row.daysUntilExpiry} ${translate("thirdParty.clientDetail.daysLeft")}`
                    : translate("thirdParty.clientDetail.expired")}
                </div>
              )}
            </>
          ) : (
            <span className="text-muted-foreground">
              {translate("thirdParty.clientDetail.never")}
            </span>
          )}
        </div>
      ),
      sortKey: "expiresAt",
    },
    {
      id: "usage",
      header: COMMON_TABLE_HEADERS.usage,
      accessor: (row) => (
        <span className="inline-flex items-center gap-1">
          <Activity className="h-3 w-3" />
          {row.usageCount.toLocaleString()}
        </span>
      ),
      sortKey: "usageCount",
      alignCenter: true,
    },
    {
      id: "lastUsed",
      header: COMMON_TABLE_HEADERS.lastUsed,
      accessor: (row) => (
        <div className="text-sm text-muted-foreground">
          {row.lastUsedAt
            ? new Date(row.lastUsedAt).toLocaleString(dateLocale)
            : translate("thirdParty.clientDetail.never")}
        </div>
      ),
      sortKey: "lastUsedAt",
    },
    {
      id: "actions",
      header: COMMON_TABLE_HEADERS.actions,
      accessor: (row) => (
        <div className="flex justify-center">
          <RowActionsMenu
            actions={[
              {
                label: translate("thirdParty.clientDetail.actions.suspend"),
                icon: <Ban className="h-4 w-4" />,
                onClick: () => updateTokenStatus(row.id, "suspend"),
                hidden: row.status !== "ACTIVE",
              },
              {
                label: translate("thirdParty.clientDetail.actions.reactivate"),
                icon: <Play className="h-4 w-4" />,
                onClick: () => updateTokenStatus(row.id, "reactivate"),
                hidden: row.status !== "SUSPENDED",
              },
              {
                label: translate("thirdParty.clientDetail.actions.permissions"),
                icon: <Key className="h-4 w-4" />,
                onClick: () =>
                  setEditPermissionsDialog({
                    open: true,
                    tokenId: row.id,
                    permissions: row.permissions || [],
                  }),
                hidden: row.status === "REVOKED",
              },
              {
                label: "View API Reference",
                icon: <BookOpen className="h-4 w-4" />,
                onClick: () => {
                  window.location.href = `/system/third-party/endpoints?tokenId=${row.id}`;
                },
                hidden: row.status === "REVOKED",
              },
              {
                label: "Export Postman Collection",
                icon: <Download className="h-4 w-4" />,
                onClick: () => {
                  const endpoints = getEndpointsForPermissions((row.permissions || []).map((p: { key: string }) => p.key));
                  const collection = generatePostmanCollection(row.name || "Untitled", endpoints);
                  downloadPostmanCollection(collection, `${(row.name || "Untitled").replace(/\s+/g, "_")}_postman_collection.json`);
                },
                hidden: row.status === "REVOKED",
              },
              {
                label: translate("thirdParty.clientDetail.actions.revoke"),
                icon: <Trash2 className="h-4 w-4" />,
                onClick: () => updateTokenStatus(row.id, "revoke"),
                hidden: row.status === "REVOKED",
                variant: "reject",
              },
            ]}
          />
        </div>
      ),
    },
  ];
  const [client, setClient] = useState<any>(null);
  const [tokens, setTokens] = useState<Token[]>([]);
  const [loading, setLoading] = useState(true);
  const [showTokenDialog, setShowTokenDialog] = useState(false);
  const [generatedToken, setGeneratedToken] = useState<string | null>(null);
  const [tokenMetadata, setTokenMetadata] = useState<{
    expiresAt: string;
    expiresInDays: number;
  } | null>(null);
  const [copiedToken, setCopiedToken] = useState(false);

  // Token generation form
  const [tokenForm, setTokenForm] = useState<{
    name: string;
    description: string;
    expiresIn: string;
    permissions: { key: string; requiresApproval: boolean }[];
  }>({
    name: "",
    description: "",
    expiresIn: "1y",
    permissions: [
      { key: "registrations:read", requiresApproval: false },
      { key: "registrations:create", requiresApproval: false },
    ],
  });

  const [editPermissionsDialog, setEditPermissionsDialog] = useState<{
    open: boolean;
    tokenId: string | null;
    permissions: { key: string; requiresApproval: boolean }[];
  }>({
    open: false,
    tokenId: null,
    permissions: [],
  });


  useEffect(() => {
    fetchClientDetails();
    fetchTokens();
  }, [id]);


  const fetchClientDetails = async () => {
    try {
      const response = await fetch(`/api/admin/third-party/clients/${id}`);
      const result = await response.json();
      if (result.success) {
        setClient(result.data);
      }
    } catch (error) {
      console.error("Error fetching client:", error);
      toast.error(translate("thirdParty.clientDetail.toasts.loadClientFailed"));
    } finally {
      setLoading(false);
    }
  };

  const fetchTokens = async () => {
    try {
      const response = await fetch(
        `/api/admin/third-party/clients/${id}/tokens`
      );
      const result = await response.json();
      if (result.success) {
        setTokens(result.data.tokens);
      }
    } catch (error) {
      console.error("Error fetching tokens:", error);
    }
  };

  const generateToken = async () => {
    try {
      const response = await fetch(
        `/api/admin/third-party/clients/${id}/tokens`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(tokenForm),
        }
      );

      const result = await response.json();

      if (result.success) {
        setGeneratedToken(result.data.token);
        setTokenMetadata({
          expiresAt: result.data.expiresAt,
          expiresInDays: result.data.expiresInDays,
        });
        setShowTokenDialog(true);
        fetchTokens(); // Refresh token list
        toast.success(translate("thirdParty.clientDetail.toasts.tokenGenerated"));

        // Reset form
        setTokenForm({
          name: "",
          description: "",
          expiresIn: "1y",
          permissions: [
            { key: "registrations:read", requiresApproval: false },
            { key: "registrations:create", requiresApproval: false },
          ],
        });
      } else {
        toast.error(result.error || translate("thirdParty.clientDetail.toasts.tokenGenerateFailed"));
      }
    } catch (error) {
      console.error("Error generating token:", error);
      toast.error(translate("thirdParty.clientDetail.toasts.tokenGenerateFailed"));
    }
  };

  const copyToken = () => {
    if (generatedToken) {
      navigator.clipboard.writeText(generatedToken);
      setCopiedToken(true);
      toast.success(translate("thirdParty.clientDetail.toasts.tokenCopied"));
      setTimeout(() => setCopiedToken(false), 2000);
    }
  };

  const updateTokenStatus = async (
    tokenId: string,
    action: "suspend" | "reactivate" | "revoke"
  ) => {
    try {
      const response = await fetch(
        `/api/admin/third-party/tokens/${tokenId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action }),
        }
      );

      const result = await response.json();

      if (result.success) {
        toast.success(translate(`thirdParty.clientDetail.toasts.tokenStatus.${action}.success`));
        fetchTokens();
      } else {
        toast.error(
          result.error ||
          translate(`thirdParty.clientDetail.toasts.tokenStatus.${action}.failed`)
        );
      }
    } catch (error) {
      console.error(`Error ${action}ing token:`, error);
      toast.error(translate(`thirdParty.clientDetail.toasts.tokenStatus.${action}.failed`));
    }
  };

  const updateTokenPermissions = async (
    tokenId: string,
    permissions: { key: string; requiresApproval: boolean }[]
  ) => {
    try {
      const response = await fetch(
        `/api/admin/third-party/tokens/${tokenId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "update_permissions", permissions }),
        }
      );

      const result = await response.json();

      if (result.success) {
        toast.success(translate("thirdParty.clientDetail.toasts.permissionsUpdated"));
        fetchTokens();
        setEditPermissionsDialog({ ...editPermissionsDialog, open: false });
      } else {
        toast.error(result.error || translate("thirdParty.clientDetail.toasts.permissionsUpdateFailed"));
      }
    } catch (error) {
      console.error("Error updating permissions:", error);
      toast.error(translate("thirdParty.clientDetail.toasts.permissionsUpdateFailed"));
    }
  };



  if (loading) {
    return (
      <div className="min-h-screen bg-background px-4 py-6">
        <p className="text-center">{translate("common.state.loading")}</p>
      </div>
    );
  }

  if (!client) {
    return (
      <div className="min-h-screen bg-background px-4 py-6">
        <p className="text-center">{translate("thirdParty.clientDetail.notFound")}</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background px-4 py-6">
      <div className="max-w-6xl mx-auto">
        {/* Header */}
        <div className="mb-6">
          <Link href="/system/third-party">
            <Button variant="ghost" size="sm" className="mb-4 text-muted-foreground">
              <ArrowLeft className="h-4 w-4 mr-2" />
              {translate("thirdParty.clientDetail.backToClients")}
            </Button>
          </Link>
          <div className="flex items-start justify-between">
            <div>
              <h1 className="text-3xl font-bold">{client.name}</h1>
              {client.description && (
                <p className="text-muted-foreground mt-2">
                  {client.description}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Client Info */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">
                {translate("thirdParty.clientDetail.contactInformation")}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              <div>
                <p className="text-sm text-muted-foreground">
                  {translate("thirdParty.clientDetail.fields.name")}
                </p>
                <p>{client.contactName || "-"}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">
                  {translate("thirdParty.clientDetail.fields.email")}
                </p>
                <p>{client.contactEmail || "-"}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">
                  {translate("thirdParty.clientDetail.fields.phone")}
                </p>
                <p>{client.contactPhone || "-"}</p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-lg">
                {translate("thirdParty.clientDetail.securitySettings")}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              <div>
                <p className="text-sm text-muted-foreground">
                  {translate("thirdParty.clientDetail.fields.rateLimits")}
                </p>
                <p>
                  {client.rateLimitPerMinute}
                  {translate("common.units.perMinute")}, {client.rateLimitPerHour}
                  {translate("common.units.perHour")}
                </p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">
                  {translate("thirdParty.clientDetail.fields.allowedIps")}
                </p>
                <p>
                  {client.allowedIps && client.allowedIps.length > 0
                    ? client.allowedIps.join(", ")
                    : translate("thirdParty.clientDetail.allIpsAllowed")}
                </p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">
                  {translate("thirdParty.clientDetail.fields.status")}
                </p>
                <p>
                  {client.isActive
                    ? translate("common.status.activeWithIcon")
                    : translate("common.status.inactiveWithIcon")}
                </p>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* API Tokens */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>{translate("thirdParty.clientDetail.apiTokens")}</CardTitle>
            <Dialog>
              <DialogTrigger asChild>
                <FdhActionButton variant="submit" size="sm">
                  <Plus className="h-4 w-4 mr-2" />
                  {translate("thirdParty.clientDetail.generateToken")}
                </FdhActionButton>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>
                    {translate("thirdParty.clientDetail.generateNewApiToken")}
                  </DialogTitle>
                  <DialogDescription>
                    {translate("thirdParty.clientDetail.generateTokenDescription")}
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-4 py-4">
                  <div>
                    <Label htmlFor="tokenName">
                      {translate("thirdParty.clientDetail.form.tokenName")}
                    </Label>
                    <Input
                      id="tokenName"
                      placeholder={translate(
                        "thirdParty.clientDetail.form.tokenNamePlaceholder"
                      )}
                      value={tokenForm.name}
                      onChange={(e) =>
                        setTokenForm({ ...tokenForm, name: e.target.value })
                      }
                    />
                  </div>
                  <div>
                    <Label htmlFor="tokenDescription">
                      {translate("thirdParty.clientDetail.form.descriptionOptional")}
                    </Label>
                    <Input
                      id="tokenDescription"
                      placeholder={translate(
                        "thirdParty.clientDetail.form.descriptionPlaceholder"
                      )}
                      value={tokenForm.description}
                      onChange={(e) =>
                        setTokenForm({
                          ...tokenForm,
                          description: e.target.value,
                        })
                      }
                    />
                  </div>
                  <div>
                    <Label htmlFor="expiresIn">
                      {translate("thirdParty.clientDetail.form.expiresIn")}
                    </Label>
                    <Select
                      value={tokenForm.expiresIn}
                      onValueChange={(value) =>
                        setTokenForm({ ...tokenForm, expiresIn: value })
                      }
                    >
                      <SelectTrigger id="expiresIn" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="30d">{translate("thirdParty.clientDetail.form.duration.30d")}</SelectItem>
                        <SelectItem value="90d">{translate("thirdParty.clientDetail.form.duration.90d")}</SelectItem>
                        <SelectItem value="180d">{translate("thirdParty.clientDetail.form.duration.180d")}</SelectItem>
                        <SelectItem value="1y">{translate("thirdParty.clientDetail.form.duration.1y")}</SelectItem>
                        <SelectItem value="2y">{translate("thirdParty.clientDetail.form.duration.2y")}</SelectItem>
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground mt-1">
                      {translate("thirdParty.clientDetail.form.tokenWillExpireOn")} {" "}
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="h-3 w-3" />
                        {new Date(
                          Date.now() +
                          (tokenForm.expiresIn.endsWith("d")
                            ? parseInt(tokenForm.expiresIn) * 24 * 60 * 60 * 1000
                            : parseInt(tokenForm.expiresIn) * 365 * 24 * 60 * 60 * 1000)
                        ).toLocaleString(dateLocale, {
                          year: "numeric",
                          month: "short",
                          day: "2-digit",
                          hour: "2-digit",
                          minute: "2-digit",
                          second: "2-digit",
                        })}
                      </span>
                    </p>
                  </div>
                  <div>
                    <Label className="mb-2 block">
                      {translate("thirdParty.clientDetail.form.permissions")}
                    </Label>
                    <div className="space-y-1">
                      <div className="grid grid-cols-[1fr_auto_auto] gap-x-4 items-center pb-1 border-b">
                        <span className="text-xs font-medium text-muted-foreground">Permission</span>
                        <span className="text-xs font-medium text-muted-foreground text-center w-16">Allowed</span>
                        <span className="text-xs font-medium text-muted-foreground text-center w-24">Req. Approval</span>
                      </div>
                      {AVAILABLE_PERMISSIONS.map((perm) => {
                        const current = tokenForm.permissions.find((p) => p.key === perm.id);
                        const isAllowed = !!current;
                        const requiresApproval = current?.requiresApproval ?? false;
                        return (
                          <div key={perm.id} className="grid grid-cols-[1fr_auto_auto] gap-x-4 items-center py-1">
                            <Label htmlFor={`perm-${perm.id}`} className="text-sm">
                              {perm.label}
                            </Label>
                            <div className="flex justify-center w-16">
                              <Checkbox
                                id={`perm-${perm.id}`}
                                checked={isAllowed}
                                onCheckedChange={(checked) => {
                                  if (checked) {
                                    setTokenForm({
                                      ...tokenForm,
                                      permissions: [...tokenForm.permissions, { key: perm.id, requiresApproval: false }],
                                    });
                                  } else {
                                    setTokenForm({
                                      ...tokenForm,
                                      permissions: tokenForm.permissions.filter((p) => p.key !== perm.id),
                                    });
                                  }
                                }}
                              />
                            </div>
                            <div className="flex justify-center w-24">
                              <Checkbox
                                id={`perm-approval-${perm.id}`}
                                checked={requiresApproval}
                                disabled={!perm.canRequireApproval || !isAllowed}
                                onCheckedChange={(checked) => {
                                  setTokenForm({
                                    ...tokenForm,
                                    permissions: tokenForm.permissions.map((p) =>
                                      p.key === perm.id ? { ...p, requiresApproval: !!checked } : p
                                    ),
                                  });
                                }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
                <DialogFooter>
                  <FdhActionButton variant="submit" onClick={generateToken}>
                    {translate("thirdParty.clientDetail.generateToken")}
                  </FdhActionButton>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </CardHeader>
          <CardContent>
            {tokens.length === 0 ? (
              <div className="text-center py-12">
                <Key className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
                <p className="text-lg font-medium">
                  {translate("thirdParty.clientDetail.empty.noTokens")}
                </p>
                <p className="text-sm text-muted-foreground">
                  {translate("thirdParty.clientDetail.empty.generateFirstToken")}
                </p>
              </div>
            ) : (
              <DataTable
                data={tokens}
                columns={columns}
                searchableKeys={["name", "keyPrefix", "description"]}
                searchPlaceholder={translate("thirdParty.clientDetail.searchPlaceholder") || "Search tokens..."}
                showRowNumbers
                pageSize={10}
              />
            )}
          </CardContent>
        </Card>
      </div>

      {/* Token Generated Dialog */}
      <Dialog open={showTokenDialog} onOpenChange={setShowTokenDialog}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-fdh-orange" />
              {translate("thirdParty.clientDetail.tokenGeneratedDialog.title")}
            </DialogTitle>
            <DialogDescription>
              <strong>{translate("thirdParty.clientDetail.tokenGeneratedDialog.importantLabel")}</strong> {" "}
              {translate("thirdParty.clientDetail.tokenGeneratedDialog.importantBody")}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="relative">
              <Label>{translate("thirdParty.clientDetail.tokenGeneratedDialog.yourApiToken")}</Label>
              <div className="flex gap-2 mt-2">
                <Input
                  value={generatedToken || ""}
                  readOnly
                  className="font-mono text-sm"
                />
                <Button
                  variant="outline"
                  size="sm"
                  onClick={copyToken}
                  className="flex-shrink-0"
                >
                  {copiedToken ? (
                    <Check className="h-4 w-4" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                </Button>
              </div>
            </div>

            {/* Token Expiration Info */}
            {tokenMetadata && (
              <div className="bg-muted/50 p-4 rounded-md">
                <p className="text-sm font-medium mb-2">
                  {translate("thirdParty.clientDetail.tokenGeneratedDialog.expiration.title")}
                </p>
                <div className="space-y-1 text-sm">
                  <p>
                    <strong>{translate("thirdParty.clientDetail.tokenGeneratedDialog.expiration.expiresLabel")}</strong>{" "}
                    {new Date(tokenMetadata.expiresAt).toLocaleDateString(dateLocale, {
                      year: "numeric",
                      month: "long",
                      day: "numeric",
                    })}
                  </p>
                  <p>
                    <strong>{translate("thirdParty.clientDetail.tokenGeneratedDialog.expiration.validForLabel")}</strong> {" "}
                    {tokenMetadata.expiresInDays} {translate("thirdParty.clientDetail.days")}
                  </p>
                </div>
              </div>
            )}

            <div className="bg-muted/50 p-4 rounded-md">
              <p className="text-sm">
                <strong>{translate("thirdParty.clientDetail.tokenGeneratedDialog.usageLabel")}</strong>{" "}
                {translate("thirdParty.clientDetail.tokenGeneratedDialog.usageBody")}
              </p>
              <code className="block mt-2 p-2 bg-muted text-foreground rounded text-xs border border-border">
                Authorization: Bearer {generatedToken?.substring(0, 50)}...
              </code>
            </div>
          </div>
          <DialogFooter>
            <Button onClick={() => setShowTokenDialog(false)}>
              {translate("thirdParty.clientDetail.tokenGeneratedDialog.savedButton")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Permissions Dialog */}
      <Dialog
        open={editPermissionsDialog.open}
        onOpenChange={(open) =>
          setEditPermissionsDialog({ ...editPermissionsDialog, open })
        }
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {translate("thirdParty.clientDetail.editPermissions.title")}
            </DialogTitle>
            <DialogDescription>
              {translate("thirdParty.clientDetail.editPermissions.description")}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-1">
              <div className="grid grid-cols-[1fr_auto_auto] gap-x-4 items-center pb-1 border-b">
                <span className="text-xs font-medium text-muted-foreground">Permission</span>
                <span className="text-xs font-medium text-muted-foreground text-center w-16">Allowed</span>
                <span className="text-xs font-medium text-muted-foreground text-center w-24">Req. Approval</span>
              </div>
              {AVAILABLE_PERMISSIONS.map((perm) => {
                const current = editPermissionsDialog.permissions.find((p) => p.key === perm.id);
                const isAllowed = !!current;
                const requiresApproval = current?.requiresApproval ?? false;
                return (
                  <div key={perm.id} className="grid grid-cols-[1fr_auto_auto] gap-x-4 items-center py-1">
                    <Label htmlFor={`edit-perm-${perm.id}`} className="text-sm">
                      {perm.label}
                    </Label>
                    <div className="flex justify-center w-16">
                      <Checkbox
                        id={`edit-perm-${perm.id}`}
                        checked={isAllowed}
                        onCheckedChange={(checked) => {
                          if (checked) {
                            setEditPermissionsDialog({
                              ...editPermissionsDialog,
                              permissions: [...editPermissionsDialog.permissions, { key: perm.id, requiresApproval: false }],
                            });
                          } else {
                            setEditPermissionsDialog({
                              ...editPermissionsDialog,
                              permissions: editPermissionsDialog.permissions.filter((p) => p.key !== perm.id),
                            });
                          }
                        }}
                      />
                    </div>
                    <div className="flex justify-center w-24">
                      <Checkbox
                        id={`edit-perm-approval-${perm.id}`}
                        checked={requiresApproval}
                        disabled={!perm.canRequireApproval || !isAllowed}
                        onCheckedChange={(checked) => {
                          setEditPermissionsDialog({
                            ...editPermissionsDialog,
                            permissions: editPermissionsDialog.permissions.map((p) =>
                              p.key === perm.id ? { ...p, requiresApproval: !!checked } : p
                            ),
                          });
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() =>
                setEditPermissionsDialog({ ...editPermissionsDialog, open: false })
              }
            >
              {translate("common.buttons.cancel")}
            </Button>
            <FdhActionButton
              variant="submit"
              onClick={() => {
                if (editPermissionsDialog.tokenId) {
                  updateTokenPermissions(
                    editPermissionsDialog.tokenId,
                    editPermissionsDialog.permissions
                  );
                }
              }}
            >
              {translate("common.buttons.save")}
            </FdhActionButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div >
  );
}


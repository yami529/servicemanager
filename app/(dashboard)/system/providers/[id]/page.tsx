"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, Plus, Wifi } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { COMMON_TABLE_HEADERS, DataTable, type DataTableColumn } from "@/components/data-table";
import { RowActionsMenu } from "@/components/ui/row-actions-menu";
import { PrefixDialog } from "./prefix-dialog";
import { getProvider, togglePrefixActive, deletePrefix, toggleProviderActive } from "../actions";
import type { Provider, ProviderPrefix } from "@prisma/client";
import { use, useEffect } from "react";

type ProviderWithPrefixes = Provider & { prefixes: ProviderPrefix[] };

export default function ProviderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [provider, setProvider] = useState<ProviderWithPrefixes | null>(null);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogMode, setDialogMode] = useState<"create" | "edit">("create");
  const [selectedPrefix, setSelectedPrefix] = useState<ProviderPrefix | null>(null);

  async function reload() {
    const data = await getProvider(id);
    setProvider(data);
    setLoading(false);
  }

  useEffect(() => {
    reload();
  }, [id]);

  function openCreate() {
    setSelectedPrefix(null);
    setDialogMode("create");
    setDialogOpen(true);
  }

  function openEdit(prefix: ProviderPrefix) {
    setSelectedPrefix(prefix);
    setDialogMode("edit");
    setDialogOpen(true);
  }

  function handleTogglePrefix(prefix: ProviderPrefix) {
    startTransition(async () => {
      const result = await togglePrefixActive(prefix.id, id);
      if (result.success) {
        toast.success(result.message);
        await reload();
      } else {
        toast.error(result.message);
      }
    });
  }

  function handleDeletePrefix(prefix: ProviderPrefix) {
    if (!confirm(`Delete prefix "${prefix.prefix}"?`)) return;
    startTransition(async () => {
      const result = await deletePrefix(prefix.id, id);
      if (result.success) {
        toast.success(result.message);
        await reload();
      } else {
        toast.error(result.message);
      }
    });
  }

  function handleToggleProvider() {
    if (!provider) return;
    startTransition(async () => {
      const result = await toggleProviderActive(provider.id);
      if (result.success) {
        toast.success(result.message);
        await reload();
      } else {
        toast.error(result.message);
      }
    });
  }

  const columns: DataTableColumn<ProviderPrefix>[] = [
    {
      id: "prefix",
      header: "Prefix",
      accessor: (row) => (
        <code className="text-sm bg-muted px-2 py-0.5 rounded font-mono">{row.prefix}</code>
      ),
      sortKey: "prefix",
    },
    {
      id: "minLength",
      header: "Min Digits",
      accessor: (row) => row.minLength ?? <span className="text-muted-foreground">—</span>,
      sortKey: "minLength",
    },
    {
      id: "maxLength",
      header: "Max Digits",
      accessor: (row) => row.maxLength ?? <span className="text-muted-foreground">—</span>,
      sortKey: "maxLength",
    },
    {
      id: "active",
      header: COMMON_TABLE_HEADERS.active,
      accessor: (row) => (
        <Switch
          checked={row.isActive}
          onCheckedChange={() => handleTogglePrefix(row)}
          aria-label={`Toggle prefix ${row.prefix}`}
        />
      ),
    },
    {
      id: "actions",
      header: COMMON_TABLE_HEADERS.actions,
      accessor: (row) => (
        <RowActionsMenu
          actions={[
            { label: COMMON_TABLE_HEADERS.edit, onClick: () => openEdit(row) },
            { label: COMMON_TABLE_HEADERS.delete, onClick: () => handleDeletePrefix(row) },
          ]}
        />
      ),
    },
  ];

  if (loading) {
    return (
      <div className="container mx-auto py-10">
        <p className="text-muted-foreground">Loading...</p>
      </div>
    );
  }

  if (!provider) {
    return (
      <div className="container mx-auto py-10">
        <p className="text-destructive">Provider not found.</p>
        <Button variant="ghost" onClick={() => router.push("/system/providers")} className="mt-4">
          <ArrowLeft className="h-4 w-4 mr-2" /> Back to Providers
        </Button>
      </div>
    );
  }

  const activePrefixes = provider.prefixes.filter((p) => p.isActive);

  return (
    <div className="container mx-auto py-10 space-y-6">
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="sm" onClick={() => router.push("/system/providers")}>
          <ArrowLeft className="h-4 w-4 mr-1" /> Back
        </Button>
        <div className="flex-1">
          <h1 className="text-3xl font-bold flex items-center gap-2">
            <Wifi className="h-7 w-7" />
            {provider.displayName}
          </h1>
          <p className="text-muted-foreground capitalize mt-0.5">{provider.region} · {provider.mno}</p>
        </div>
        <Button onClick={openCreate}>
          <Plus className="h-4 w-4 mr-2" />
          Add Prefix
        </Button>
      </div>

      {/* Provider summary */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">Region</p>
            <p className="text-lg font-medium capitalize">{provider.region}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">Active Prefixes</p>
            <p className="text-lg font-medium">{activePrefixes.length} / {provider.prefixes.length}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">Airtime API</p>
            <Badge variant={provider.hasAirtimeApi ? "default" : "outline"} className="mt-1">
              {provider.hasAirtimeApi ? "Enabled" : "Disabled"}
            </Badge>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">Status</p>
            <div className="flex items-center gap-2 mt-1">
              <Switch
                checked={provider.isActive}
                onCheckedChange={handleToggleProvider}
                aria-label="Toggle provider active"
              />
              <span className="text-sm">{provider.isActive ? "Active" : "Inactive"}</span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Prefixes table */}
      <Card>
        <CardHeader>
          <CardTitle>Number Prefixes</CardTitle>
          <CardDescription>
            Prefixes are matched against the local digits after stripping the country code.
            Min/Max Digits apply to the full local number length (including prefix).
          </CardDescription>
        </CardHeader>
        <CardContent>
          {provider.prefixes.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <p className="text-muted-foreground mb-4">No prefixes configured for this provider.</p>
              <Button onClick={openCreate}>
                <Plus className="h-4 w-4 mr-2" />
                Add First Prefix
              </Button>
            </div>
          ) : (
            <DataTable
              data={provider.prefixes}
              columns={columns}
              searchableKeys={["prefix"]}
              pageSize={20}
              searchPlaceholder="Search prefixes..."
              showRowNumbers
            />
          )}
        </CardContent>
      </Card>

      <PrefixDialog
        open={dialogOpen}
        onOpenChange={(v) => {
          setDialogOpen(v);
          if (!v) reload();
        }}
        mode={dialogMode}
        providerId={id}
        initialData={selectedPrefix}
      />
    </div>
  );
}

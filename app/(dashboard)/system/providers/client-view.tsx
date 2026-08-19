"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Wifi } from "lucide-react";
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
import { ProviderDialog } from "./provider-dialog";
import { toggleProviderActive, deleteProvider, reorderProviders } from "./actions";
import type { Provider, ProviderPrefix, Biller, BillerEndpoint } from "@prisma/client";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { arrayMove, sortableKeyboardCoordinates } from "@dnd-kit/sortable";

type ProviderWithPrefixes = Provider & {
  prefixes: ProviderPrefix[];
  biller: Biller | null;
  postEndpoint: BillerEndpoint | null;
};

type BillerWithEndpoints = Biller & { endpoints: BillerEndpoint[] };

interface ProvidersClientViewProps {
  providers: ProviderWithPrefixes[];
  billers: BillerWithEndpoints[];
}

export function ProvidersClientView({ providers, billers }: ProvidersClientViewProps) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogMode, setDialogMode] = useState<"create" | "edit">("create");
  const [selected, setSelected] = useState<Provider | null>(null);
  const [items, setItems] = useState(providers);

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  function openCreate() {
    setSelected(null);
    setDialogMode("create");
    setDialogOpen(true);
  }

  function openEdit(provider: Provider) {
    setSelected(provider);
    setDialogMode("edit");
    setDialogOpen(true);
  }

  function handleToggle(provider: ProviderWithPrefixes) {
    startTransition(async () => {
      const result = await toggleProviderActive(provider.id);
      if (result.success) toast.success(result.message);
      else toast.error(result.message);
    });
  }

  function handleDelete(provider: ProviderWithPrefixes) {
    if (!confirm(`Delete provider "${provider.displayName}"? This will also delete all its prefixes.`)) return;
    startTransition(async () => {
      const result = await deleteProvider(provider.id);
      if (result.success) {
        toast.success(result.message);
        setItems((prev) => prev.filter((p) => p.id !== provider.id));
      } else {
        toast.error(result.message);
      }
    });
  }

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const oldIndex = items.findIndex((p) => p.id === active.id);
    const newIndex = items.findIndex((p) => p.id === over.id);
    if (oldIndex === -1 || newIndex === -1) return;

    const reordered = arrayMove(items, oldIndex, newIndex);
    setItems(reordered);

    startTransition(async () => {
      const result = await reorderProviders(reordered.map((p) => p.id));
      if (result.success) {
        toast.success(result.message);
      } else {
        toast.error(result.message);
        setItems(providers); // rollback on failure
      }
    });
  }

  const columns: DataTableColumn<ProviderWithPrefixes>[] = [
    {
      id: "displayName",
      header: COMMON_TABLE_HEADERS.name,
      accessor: (row) => (
        <div className="flex items-center gap-2">
          <Wifi className="h-4 w-4 text-muted-foreground shrink-0" />
          <span className="font-medium">{row.displayName}</span>
        </div>
      ),
    },
    {
      id: "mno",
      header: "MNO Code",
      accessor: (row) => <code className="text-xs bg-muted px-1.5 py-0.5 rounded">{row.mno}</code>,
    },
    {
      id: "prefixes",
      header: "Prefixes",
      accessor: (row) => {
        const active = row.prefixes.filter((p) => p.isActive);
        return (
          <div className="flex flex-wrap gap-1">
            {active.length === 0 ? (
              <span className="text-muted-foreground text-sm">None</span>
            ) : (
              active.map((p) => (
                <Badge key={p.id} variant="secondary" className="text-xs">
                  {p.prefix}
                </Badge>
              ))
            )}
          </div>
        );
      },
    },
    {
      id: "airtimeApi",
      header: "Airtime API",
      accessor: (row) => (
        <Badge variant={row.hasAirtimeApi ? "default" : "outline"}>
          {row.hasAirtimeApi ? "Yes" : "No"}
        </Badge>
      ),
    },
    {
      id: "active",
      header: COMMON_TABLE_HEADERS.active,
      accessor: (row) => (
        <Switch
          checked={row.isActive}
          onCheckedChange={() => handleToggle(row)}
          aria-label={`Toggle ${row.displayName}`}
        />
      ),
    },
    {
      id: "actions",
      header: COMMON_TABLE_HEADERS.actions,
      accessor: (row) => (
        <RowActionsMenu
          actions={[
            { label: "Manage Prefixes", onClick: () => router.push(`/system/providers/${row.id}`) },
            { label: COMMON_TABLE_HEADERS.edit, onClick: () => openEdit(row) },
            { label: COMMON_TABLE_HEADERS.delete, onClick: () => handleDelete(row) },
          ]}
        />
      ),
    },
  ];

  return (
    <div className="container mx-auto py-10 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Mobile Providers</h1>
          <p className="text-muted-foreground mt-1">
            Manage mobile network operators and their number prefixes. Drag the grip handle to reorder.
          </p>
        </div>
        <Button onClick={openCreate}>
          <Plus className="h-4 w-4 mr-2" />
          Add Provider
        </Button>
      </div>

      {items.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-16 text-center">
            <Wifi className="h-12 w-12 text-muted-foreground mb-4" />
            <h3 className="text-lg font-medium">No providers configured</h3>
            <p className="text-muted-foreground mt-1 mb-4">
              Add mobile network operators to enable number validation and ISP detection.
            </p>
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4 mr-2" />
              Add First Provider
            </Button>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Providers</CardTitle>
            <CardDescription>{items.length} provider(s) configured for the active region</CardDescription>
          </CardHeader>
          <CardContent>
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={handleDragEnd}
            >
              <DataTable
                data={items}
                columns={columns}
                searchableKeys={["displayName", "mno"]}
                pageSize={10}
                searchPlaceholder="Search providers..."
                showRowNumbers
                sortable={{
                  ids: items.map((p) => p.id),
                  onDragEnd: handleDragEnd,
                  rowId: (row) => row.id,
                }}
              />
            </DndContext>
          </CardContent>
        </Card>
      )}

      <ProviderDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        mode={dialogMode}
        initialData={selected}
        region={items[0]?.region ?? "Unknown"}
        billers={billers}
      />
    </div>
  );
}

export default ProvidersClientView;

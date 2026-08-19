"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Biller, BillerEndpoint } from "@prisma/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { RowActionsMenu } from "@/components/ui/row-actions-menu";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/ui/status-badge";
import { DataTable, type DataTableColumn, COMMON_TABLE_HEADERS } from "@/components/data-table";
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
import { ArrowLeft, Plus, Globe, Link2, FlaskConical } from "lucide-react";
import { toast } from "sonner";
import { useI18n } from "@/components/providers/i18n-provider";
import { EndpointDialog } from "./endpoint-dialog";
import { EndpointTestDialog } from "./endpoint-test-dialog";
import { deleteEndpoint } from "./actions";

interface BillerWithEndpoints extends Biller {
    endpoints: BillerEndpoint[];
}

interface BillerDetailClientViewProps {
    biller: BillerWithEndpoints;
}

export function BillerDetailClientView({ biller: initialBiller }: BillerDetailClientViewProps) {
    const { translate } = useI18n();
    const router = useRouter();
    const [endpoints, setEndpoints] = useState<BillerEndpoint[]>(initialBiller.endpoints);
    const [dialogOpen, setDialogOpen] = useState(false);
    const [dialogMode, setDialogMode] = useState<"create" | "edit">("create");
    const [selectedEndpoint, setSelectedEndpoint] = useState<BillerEndpoint | null>(null);
    const [deleteTarget, setDeleteTarget] = useState<BillerEndpoint | null>(null);
    const [testTarget, setTestTarget] = useState<BillerEndpoint | null>(null);
    const [suggestedEditPayload, setSuggestedEditPayload] = useState<{
        responseMapping?: Record<string, string>;
        successPath?: string;
        successValues?: string[];
        errorMessagePath?: string;
    } | null>(null);
    const [isPending, startTransition] = useTransition();

    const openCreate = () => {
        setSelectedEndpoint(null);
        setDialogMode("create");
        setDialogOpen(true);
    };

    const openEdit = (endpoint: BillerEndpoint) => {
        setSelectedEndpoint(endpoint);
        setDialogMode("edit");
        setDialogOpen(true);
    };

    const handleDialogClose = (open: boolean) => {
        setDialogOpen(open);
        if (!open) {
            setSuggestedEditPayload(null);
            router.refresh();
        }
    };

    const handleApplySuggestions = (payload: {
        responseMapping: Record<string, string>;
        successPath?: string;
        successValues?: string[];
        errorMessagePath?: string;
    }) => {
        setSuggestedEditPayload(payload);
        setSelectedEndpoint(testTarget);
        setDialogMode("edit");
        setDialogOpen(true);
        setTestTarget(null);
    };

    const confirmDelete = () => {
        if (!deleteTarget) return;
        startTransition(async () => {
            const billerId = (initialBiller as any).id;
            const result = await deleteEndpoint(deleteTarget.id, billerId);
            const msg = result.message ? translate(result.message) : "";

            if (result.success) {
                toast.success(msg || translate("billers.endpoints.messages.deleteSuccess"));
                setEndpoints((prev) => prev.filter((e) => e.id !== deleteTarget.id));
            } else {
                toast.error(msg || translate("billers.endpoints.messages.deleteFailed"));
            }
            setDeleteTarget(null);
        });
    };

    const methodVariant = (method: string): "default" | "secondary" | "outline" => {
        if (method === "GET") return "secondary";
        if (method === "DELETE") return "outline";
        return "default";
    };

    const columns: DataTableColumn<BillerEndpoint>[] = [
        {
            id: "name",
            header: translate("billers.endpoints.name"),
            accessor: (row) => <span className="font-medium whitespace-nowrap">{row.name}</span>,
            sortKey: "name",
        },
        {
            id: "endpointType",
            header: "Type",
            accessor: (row) => (
                <Badge variant="outline" className="font-mono text-xs whitespace-nowrap">
                    {(row as any).endpointType ?? "OTHER"}
                </Badge>
            ),
            alignCenter: true,
        },
        {
            id: "method",
            header: translate("billers.endpoints.method"),
            accessor: (row) => (
                <Badge variant={methodVariant(row.method)} className="font-mono text-xs whitespace-nowrap">
                    {row.method}
                </Badge>
            ),
            alignCenter: true,
        },
        {
            id: "path",
            header: translate("billers.endpoints.path"),
            accessor: (row) => (
                <span className="font-mono text-xs text-muted-foreground whitespace-nowrap">{row.path}</span>
            ),
        },
        {
            id: "contentType",
            header: translate("billers.endpoints.contentType"),
            accessor: (row) => (
                <span className="font-mono text-xs text-muted-foreground whitespace-nowrap">
                    {(row as any).contentType ?? "—"}
                </span>
            ),
            alignCenter: true,
        },
        {
            id: "parser",
            header: translate("billers.endpoints.responseParserType"),
            accessor: (row) => (
                <span className="font-mono text-xs whitespace-nowrap">{(row as any).responseParserType ?? "JSON"}</span>
            ),
            alignCenter: true,
        },
        {
            id: "responseMapping",
            header: translate("billers.endpoints.responseMapping"),
            accessor: (row) => {
                const mapping = (row as any).responseMapping as Record<string, string> | null;
                if (!mapping || Object.keys(mapping).length === 0) {
                    return <span className="text-xs text-muted-foreground whitespace-nowrap">—</span>;
                }
                const keys = Object.keys(mapping);
                return (
                    <div className="flex flex-wrap gap-1 max-w-[200px]">
                        {keys.slice(0, 3).map((k) => (
                            <Badge key={k} variant="outline" className="font-mono text-[10px] whitespace-nowrap">
                                {k}
                            </Badge>
                        ))}
                        {keys.length > 3 && (
                            <Badge variant="secondary" className="text-[10px] whitespace-nowrap">
                                +{keys.length - 3}
                            </Badge>
                        )}
                    </div>
                );
            },
        },
        {
            id: "isActive",
            header: translate("billers.endpoints.isActive"),
            accessor: (row) => (
                <StatusBadge
                    status={row.isActive ? "active" : "inactive"}
                    label={row.isActive ? translate("common.status.active") : translate("common.status.inactive")}
                />
            ),
            alignCenter: true,
        },
        {
            id: "actions",
            header: translate("common.table.columns.actions"),
            accessor: (row) => (
                <RowActionsMenu actions={[
                    { label: translate("billers.endpoints.testEndpoint"), variant: "warning", icon: <FlaskConical className="size-4" />, onClick: () => setTestTarget(row) },
                    { label: translate("common.actions.edit"), onClick: () => openEdit(row) },
                    { label: translate("common.actions.delete"), onClick: () => setDeleteTarget(row) },
                ]} />
            ),
        },
    ];

    return (
        <div className="min-h-screen bg-background px-4 py-6 space-y-6">
            {/* Header */}
            <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                    <Button variant="ghost" size="icon" asChild className="text-muted-foreground">
                        <Link href="/mobile-banking/billers">
                            <ArrowLeft className="h-4 w-4" />
                        </Link>
                    </Button>
                    <div className="min-w-0">
                        <h1 className="text-3xl font-bold tracking-tight whitespace-nowrap">{initialBiller.name}</h1>
                        <p className="text-muted-foreground whitespace-nowrap">{translate("billers.billerDetails")}</p>
                    </div>
                </div>
            </div>

            {/* Biller Info Card */}
            <Card>
                <CardHeader>
                    <CardTitle className="whitespace-nowrap">{translate("billers.billerInfo")}</CardTitle>
                </CardHeader>
                <CardContent>
                    <dl className="grid grid-cols-2 md:grid-cols-3 gap-x-6 gap-y-4 text-sm">
                        <div className="space-y-1">
                            <dt className="text-muted-foreground whitespace-nowrap">{translate("billers.slug")}</dt>
                            <dd className="font-mono font-medium whitespace-nowrap">{initialBiller.slug}</dd>
                        </div>
                        <div className="space-y-1">
                            <dt className="text-muted-foreground whitespace-nowrap">{translate("billers.suspenseAccount")}</dt>
                            <dd className="font-mono font-medium whitespace-nowrap">{initialBiller.suspenseAccount || "—"}</dd>
                        </div>
                        <div className="space-y-1">
                            <dt className="text-muted-foreground whitespace-nowrap">{translate("common.table.columns.currency")}</dt>
                            <dd className="font-mono font-medium whitespace-nowrap">{initialBiller.currency}</dd>
                        </div>
                        <div className="space-y-1 col-span-2">
                            <dt className="text-muted-foreground whitespace-nowrap flex items-center gap-1">
                                <Globe className="h-3.5 w-3.5" />
                                {translate("billers.baseUrl")}
                            </dt>
                            <dd className="font-mono text-xs break-all">{initialBiller.baseUrl}</dd>
                        </div>
                        <div className="space-y-1">
                            <dt className="text-muted-foreground whitespace-nowrap">{translate("common.table.columns.username")}</dt>
                            <dd className="font-medium whitespace-nowrap">{(initialBiller as any).username || "—"}</dd>
                        </div>
                        {(initialBiller as any).reserveTransactionType && (
                            <div className="space-y-1">
                                <dt className="text-muted-foreground whitespace-nowrap text-xs">Reserve TX Type</dt>
                                <dd className="font-mono font-medium text-xs">{(initialBiller as any).reserveTransactionType}</dd>
                            </div>
                        )}
                        {(initialBiller as any).reserveCommissionType && (
                            <div className="space-y-1">
                                <dt className="text-muted-foreground whitespace-nowrap text-xs">Reserve Commission Type</dt>
                                <dd className="font-mono font-medium text-xs">{(initialBiller as any).reserveCommissionType}</dd>
                            </div>
                        )}
                        {(initialBiller as any).reserveCommissionCode && (
                            <div className="space-y-1">
                                <dt className="text-muted-foreground whitespace-nowrap text-xs">Reserve Commission Code</dt>
                                <dd className="font-mono font-medium text-xs">{(initialBiller as any).reserveCommissionCode}</dd>
                            </div>
                        )}
                    </dl>
                </CardContent>
            </Card>

            {/* Endpoints CRUD Table */}
            <Card>
                <CardHeader className="flex flex-row items-center justify-between">
                    <div>
                        <CardTitle className="whitespace-nowrap flex items-center gap-2">
                            <Link2 className="h-4 w-4" />
                            {translate("billers.endpoints.title")}
                        </CardTitle>
                        <p className="text-sm text-muted-foreground whitespace-nowrap mt-1">
                            {translate("billers.endpoints.description")}
                        </p>
                    </div>
                    <Button onClick={openCreate} className="whitespace-nowrap shrink-0">
                        <Plus className="mr-2 h-4 w-4" />
                        {translate("billers.endpoints.addEndpoint")}
                    </Button>
                </CardHeader>
                <CardContent>
                    {endpoints.length === 0 ? (
                        <div className="text-center py-12 text-muted-foreground">
                            <Link2 className="mx-auto h-10 w-10 mb-3 opacity-30" />
                            <p className="text-sm">{translate("billers.endpoints.noEndpoints")}</p>
                            <Button variant="outline" className="mt-4 whitespace-nowrap text-primary" onClick={openCreate}>
                                <Plus className="mr-2 h-4 w-4" />
                                {translate("billers.endpoints.addFirstEndpoint")}
                            </Button>
                        </div>
                    ) : (
                        <DataTable<BillerEndpoint>
                            data={endpoints}
                            columns={columns}
                            searchableKeys={["name", "path", "description"]}
                            pageSize={10}
                            searchPlaceholder={translate("billers.endpoints.searchPlaceholder")}
                            showRowNumbers
                            rowNumberHeader={COMMON_TABLE_HEADERS.index}
                        />
                    )}
                </CardContent>
            </Card>

            <EndpointDialog
                open={dialogOpen}
                onOpenChange={handleDialogClose}
                mode={dialogMode}
                billerId={initialBiller.id}
                initialData={selectedEndpoint}
                suggestedMapping={suggestedEditPayload?.responseMapping}
                suggestedSuccessCheck={
                    suggestedEditPayload
                        ? {
                              successPath: suggestedEditPayload.successPath,
                              successValues: suggestedEditPayload.successValues,
                              errorMessagePath: suggestedEditPayload.errorMessagePath,
                          }
                        : undefined
                }
            />

            <EndpointTestDialog
                open={!!testTarget}
                onOpenChange={(o) => !o && setTestTarget(null)}
                endpoint={testTarget}
                onApplySuggestions={handleApplySuggestions}
            />

            <AlertDialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>{translate("billers.endpoints.deleteConfirmTitle")}</AlertDialogTitle>
                        <AlertDialogDescription>
                            {translate("common.actions.delete")} <strong>{deleteTarget?.name}</strong>? {translate("billers.endpoints.deleteConfirmBody")}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>{translate("common.actions.cancel")}</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={confirmDelete}
                            disabled={isPending}
                            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                        >
                            {isPending ? translate("common.state.saving") : translate("common.actions.delete")}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
}

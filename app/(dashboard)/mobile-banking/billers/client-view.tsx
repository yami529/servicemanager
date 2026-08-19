"use client";

import { useState, useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Biller } from "@prisma/client";
import { useQuery, gql } from "@apollo/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { RowActionsMenu } from "@/components/ui/row-actions-menu";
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
import { Receipt, Plus, CheckCircle2, TrendingUp } from "lucide-react";
import { toast } from "sonner";
import { useI18n } from "@/components/providers/i18n-provider";
import { BillerDialog } from "./biller-dialog";
import { deleteBiller } from "./actions";
import { useRegionCurrency } from "@/hooks/use-region-currency";
import { ApprovalGuardedActions } from "@/components/approvals/approval-guard";

const GET_BILLER_STATS = gql`
  query GetBillerStats($dateFrom: String, $dateTo: String) {
    billerTransactionStats(dateFrom: $dateFrom, dateTo: $dateTo) {
      billerType
      status
      count
    }
  }
`;

function currentMonthRange() {
    const now = new Date();
    const from = new Date(now.getFullYear(), now.getMonth(), 1);
    const to = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
    return { dateFrom: from.toISOString(), dateTo: to.toISOString() };
}

interface BillerStat {
    billerType: string;
    status: string;
    count: number;
}

interface BillersClientViewProps {
    billers: Biller[];
}

export function BillersClientView({ billers: initialBillers }: BillersClientViewProps) {
    const { translate } = useI18n();
    const regionCurrency = useRegionCurrency();
    const router = useRouter();
    const [billers, setBillers] = useState<Biller[]>(initialBillers);

    useEffect(() => {
        setBillers(initialBillers);
    }, [initialBillers]);

    const [dialogOpen, setDialogOpen] = useState(false);
    const [dialogMode, setDialogMode] = useState<"create" | "edit">("create");
    const [selectedBiller, setSelectedBiller] = useState<Biller | null>(null);
    const [deleteTarget, setDeleteTarget] = useState<Biller | null>(null);
    const [isPending, startTransition] = useTransition();

    const { data: statsData } = useQuery(GET_BILLER_STATS, { variables: currentMonthRange() });
    const stats: BillerStat[] = statsData?.billerTransactionStats ?? [];
    const totalTx = stats.reduce((acc, s) => acc + s.count, 0);
    const completedTx = stats.filter((s) => s.status === "COMPLETED").reduce((acc, s) => acc + s.count, 0);
    const successRate = totalTx > 0 ? Math.round((completedTx / totalTx) * 100) : 0;

    const openCreate = () => {
        setSelectedBiller(null);
        setDialogMode("create");
        setDialogOpen(true);
    };

    const openEdit = (biller: Biller) => {
        setSelectedBiller(biller);
        setDialogMode("edit");
        setDialogOpen(true);
    };

    const handleDialogClose = (open: boolean) => {
        setDialogOpen(open);
        if (!open) router.refresh();
    };

    const confirmDelete = () => {
        if (!deleteTarget) return;
        startTransition(async () => {
            const result = await deleteBiller(deleteTarget.id);
            const msg = result.message ? translate(result.message) : "";

            if (result.approvalRequired) {
                toast.success(msg || translate("billers.messages.submittedForApproval"));
                router.push("/administration/approvals");
            } else if (result.success) {
                toast.success(msg || translate("billers.messages.deleteSuccess"));
                setBillers((prev) => prev.filter((b) => b.id !== deleteTarget.id));
            } else {
                toast.error(msg || translate("billers.messages.deleteFailed"));
            }
            setDeleteTarget(null);
        });
    };

    const columns: DataTableColumn<Biller>[] = [
        {
            id: "name",
            header: translate("common.table.columns.name"),
            accessor: (row) => (
                <div className="flex items-center gap-2">
                    <span className="font-medium whitespace-nowrap">{row.name}</span>
                </div>
            ),
            sortKey: "name",
        },
        {
            id: "slug",
            header: translate("billers.slug"),
            accessor: (row) => <span className="font-mono text-xs whitespace-nowrap">{row.slug}</span>,
            sortKey: "slug",
        },
        {
            id: "suspenseAccount",
            header: translate("billers.suspenseAccount"),
            accessor: (row) => <span className="font-mono text-xs whitespace-nowrap">{row.suspenseAccount}</span>,
        },
        {
            id: "baseUrl",
            header: translate("billers.baseUrl"),
            accessor: (row) => (
                <span className="text-xs text-muted-foreground truncate max-w-[200px] block whitespace-nowrap" title={row.baseUrl}>
                    {row.baseUrl}
                </span>
            ),
        },
        {
            id: "currency",
            header: translate("common.table.columns.currency"),
            accessor: (row) => <span className="font-mono text-xs whitespace-nowrap">{row.currency ?? regionCurrency ?? "—"}</span>,
            alignCenter: true,
        },
        {
            id: "createdAt",
            header: translate("common.table.columns.createdAt"),
            accessor: (row) => <span className="text-xs whitespace-nowrap">{new Date(row.createdAt).toLocaleDateString()}</span>,
            sortKey: "createdAt",
            alignCenter: true,
        },
        {
            id: "actions",
            header: translate("common.table.columns.actions"),
            accessor: (row) => (
                <ApprovalGuardedActions entityType="Biller" entityId={row.id}>
                    <RowActionsMenu actions={[
                        { label: translate("common.actions.details"), onClick: () => router.push(`/mobile-banking/billers/${row.id}`) },
                        { label: translate("common.actions.edit"), onClick: () => openEdit(row) },
                        { label: translate("common.actions.delete"), onClick: () => setDeleteTarget(row) },
                    ]} />
                </ApprovalGuardedActions>
            ),
        },
    ];

    return (
        <div className="min-h-screen bg-background px-4 py-6 space-y-6">
            {/* Header */}
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-3xl font-bold tracking-tight whitespace-nowrap">{translate("billers.title")}</h1>
                    <p className="text-muted-foreground whitespace-nowrap">{translate("billers.description")}</p>
                </div>
                <Button onClick={openCreate} className="whitespace-nowrap">
                    <Plus className="mr-2 h-4 w-4" />
                    {translate("billers.addBiller")}
                </Button>
            </div>

            {/* Summary Stats */}
            <div className="grid gap-4 md:grid-cols-3">
                <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-sm font-medium whitespace-nowrap">{translate("common.labels.totalBillers")}</CardTitle>
                        <Receipt className="h-4 w-4 text-muted-foreground shrink-0" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold">{billers.length}</div>
                        <p className="text-xs text-muted-foreground whitespace-nowrap">{translate("billers.registeredInSystem")}</p>
                    </CardContent>
                </Card>
                <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-sm font-medium whitespace-nowrap">{translate("common.labels.totalTransactions")}</CardTitle>
                        <CheckCircle2 className="h-4 w-4 text-muted-foreground shrink-0" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold">{totalTx}</div>
                        <p className="text-xs text-muted-foreground whitespace-nowrap">{completedTx} {translate("common.status.completed")}</p>
                    </CardContent>
                </Card>
                <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-sm font-medium whitespace-nowrap">{translate("common.labels.successRate")}</CardTitle>
                        <TrendingUp className="h-4 w-4 text-muted-foreground shrink-0" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold">{successRate}%</div>
                        <p className="text-xs text-muted-foreground whitespace-nowrap">{translate("common.labels.last30Days")}</p>
                    </CardContent>
                </Card>
            </div>

            {/* Billers CRUD Table */}
            <Card>
                <CardHeader className="flex flex-row items-center justify-between">
                    <div>
                        <CardTitle className="whitespace-nowrap">{translate("billers.configuredBillers")}</CardTitle>
                        <p className="text-sm text-muted-foreground whitespace-nowrap">{translate("billers.configuredBillersDescription")}</p>
                    </div>
                </CardHeader>
                <CardContent>
                    {billers.length === 0 ? (
                        <div className="text-center py-12 text-muted-foreground">
                            <Receipt className="mx-auto h-10 w-10 mb-3 opacity-30" />
                            <p className="text-sm">{translate("billers.noBillersConfigured")}</p>
                            <Button variant="outline" className="mt-4 whitespace-nowrap text-primary" onClick={openCreate}>
                                <Plus className="mr-2 h-4 w-4" />
                                {translate("billers.addFirstBiller")}
                            </Button>
                        </div>
                    ) : (
                        <DataTable<Biller>
                            data={billers}
                            columns={columns}
                            searchableKeys={["name", "slug", "suspenseAccount", "baseUrl"]}
                            pageSize={10}
                            searchPlaceholder={translate("billers.searchPlaceholder")}
                            showRowNumbers
                            rowNumberHeader={COMMON_TABLE_HEADERS.index}
                        />
                    )}
                </CardContent>
            </Card>

            <BillerDialog
                open={dialogOpen}
                onOpenChange={handleDialogClose}
                mode={dialogMode}
                initialData={selectedBiller}
            />

            <AlertDialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>{translate("billers.deleteConfirmTitle")}</AlertDialogTitle>
                        <AlertDialogDescription>
                            {translate("common.actions.delete")} <strong>{deleteTarget?.name}</strong>? {translate("billers.deleteConfirmBody")}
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

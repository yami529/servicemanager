"use client";

import { useState } from "react";
import { useI18n } from "@/components/providers/i18n-provider";
import { COMMON_TABLE_HEADERS, DataTable, type DataTableColumn } from "@/components/data-table";
import { Plus, Pencil, Trash2, TrendingUp, DollarSign, RefreshCw } from "lucide-react";
import { ExchangeRateDialog } from "./exchange-rate-dialog";
import { deleteExchangeRate } from "./actions";
import { toast } from "sonner";
import { StatusBadge } from "@/components/ui/status-badge";
import { useRouter } from "next/navigation";
import { ApprovalGuardedActions } from "@/components/approvals/approval-guard";
import { FdhActionButton } from "@/components/ui/fdh-action-button";
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from "@/components/ui/card";
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
    AlertDialogTrigger
} from "@/components/ui/alert-dialog";

interface ExchangeRatesClientViewProps {
    initialRates: any[];
}

export function ExchangeRatesClientView({
    initialRates,
}: ExchangeRatesClientViewProps) {
    const { translate } = useI18n();
    const router = useRouter();
    const [isDialogOpen, setIsDialogOpen] = useState(false);
    const [dialogMode, setDialogMode] = useState<"create" | "edit">("create");
    const [selectedRate, setSelectedRate] = useState<any | null>(null);

    const openCreate = () => {
        setSelectedRate(null);
        setDialogMode("create");
        setIsDialogOpen(true);
    };

    const openEdit = (rate: any) => {
        setSelectedRate(rate);
        setDialogMode("edit");
        setIsDialogOpen(true);
    };

    const handleDelete = async (id: string) => {
        const result = await deleteExchangeRate(id);
        if (result.approvalRequired) {
            toast.success(result.message || "Submitted for approval");
            router.push("/administration/approvals");
        } else if (result.success) {
            toast.success(translate("exchangeRates.toasts.deleteSuccess"));
        } else {
            toast.error(translate("exchangeRates.toasts.deleteError"));
        }
    };

    const columns: DataTableColumn<any>[] = [
        {
            id: "currency",
            header: translate("common.table.columns.currency"),
            accessor: (row) => (
                <div className="flex flex-col">
                    <div className="flex items-center gap-2">
                        <span className="font-bold">{row.currency}</span>
                    </div>
                    <span className="text-xs text-muted-foreground">{row.name}</span>
                </div>
            ),
            sortKey: "currency",
        },
        {
            id: "standard",
            header: `${translate("common.table.columns.buying")} / ${translate("common.table.columns.selling")}`,
            accessor: (row) => (
                <div className="flex gap-4 text-sm">
                    <div className="flex flex-col">
                        <span className="text-xs text-muted-foreground">{translate("common.table.columns.buying")}</span>
                        <span className="font-medium">{row.buying.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 4 })}</span>
                    </div>
                    <div className="flex flex-col">
                        <span className="text-xs text-muted-foreground">{translate("common.table.columns.selling")}</span>
                        <span className="font-medium font-medium">{row.selling.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 4 })}</span>
                    </div>
                </div>
            ),
        },
        {
            id: "small_notes",
            header: translate("common.table.columns.smallNoteBuying"),
            accessor: (row) => (
                <div className="flex gap-4 text-sm">
                    <div className="flex flex-col">
                        <span className="text-[10px] text-muted-foreground uppercase">{translate("common.table.columns.buying")}</span>
                        <span className="font-medium">{row.smallNoteBuying.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 4 })}</span>
                    </div>
                    <div className="flex flex-col">
                        <span className="text-[10px] text-muted-foreground uppercase">{translate("common.table.columns.selling")}</span>
                        <span className="font-medium">{row.smallNoteSelling.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 4 })}</span>
                    </div>
                </div>
            ),
        },
        {
            id: "status",
            header: translate("common.table.columns.status"),
            accessor: (row) => (
                <StatusBadge
                    status={row.isActive ? "active" : "inactive"}
                    label={row.isActive ? translate("common.status.active") : translate("common.status.inactive")}
                />
            ),
            sortKey: "isActive",
        },
        {
            id: "updated",
            header: translate("common.table.columns.lastUsed"),
            accessor: (row) => (
                <div className="flex flex-col text-xs text-muted-foreground">
                    <span>{new Date(row.effectiveDate).toLocaleDateString()}</span>
                </div>
            ),
            sortKey: "effectiveDate",
        },
        {
            id: "actions",
            header: translate("common.table.columns.actions"),
            accessor: (row) => (
                <ApprovalGuardedActions entityType="ExchangeRate" entityId={row.id} className="flex justify-end gap-2">
                    <FdhActionButton
                        variant="edit"
                        size="sm"
                        onClick={() => openEdit(row)}
                    >
                        Edit
                    </FdhActionButton>
                    <AlertDialog>
                        <AlertDialogTrigger asChild>
                            <FdhActionButton
                                variant="delete"
                                size="sm"
                            >
                                Delete
                            </FdhActionButton>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                            <AlertDialogHeader>
                                <AlertDialogTitle>{translate("common.actions.delete")}?</AlertDialogTitle>
                                <AlertDialogDescription>
                                    Are you sure you want to delete the exchange rate for {row.currency}? This action cannot be undone.
                                </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                                <AlertDialogCancel>{translate("common.actions.cancel")}</AlertDialogCancel>
                                <AlertDialogAction
                                    onClick={() => handleDelete(row.id)}
                                    className="bg-destructive hover:bg-destructive/90 text-destructive-foreground"
                                >
                                    {translate("common.actions.delete")}
                                </AlertDialogAction>
                            </AlertDialogFooter>
                        </AlertDialogContent>
                    </AlertDialog>
                </ApprovalGuardedActions>
            ),
        },
    ];

    return (
        <div className="px-6 py-8 space-y-6">
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-3xl font-bold">{translate("exchangeRates.title")}</h1>
                    <p className="text-muted-foreground">{translate("exchangeRates.description")}</p>
                </div>
                <FdhActionButton variant="create" onClick={openCreate}>
                    {translate("common.actions.add")}
                </FdhActionButton>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <Card>
                    <CardContent className="p-6">
                        <div className="flex justify-between items-center mb-4">
                            <h3 className="text-sm font-medium text-muted-foreground">
                                {translate("exchangeRates.activeRates")}
                            </h3>
                            <div className="bg-blue-500 text-white p-2 rounded-full">
                                <TrendingUp className="h-5 w-5" />
                            </div>
                        </div>
                        <p className="text-2xl font-bold">
                            {initialRates.filter(r => r.isActive).length}
                        </p>
                        <p className="text-xs text-muted-foreground mt-1">
                            {translate("exchangeRates.activeRatesDescription")}
                        </p>
                    </CardContent>
                </Card>

                <Card>
                    <CardContent className="p-6">
                        <div className="flex justify-between items-center mb-4">
                            <h3 className="text-sm font-medium text-muted-foreground">
                                {translate("exchangeRates.totalCurrencies")}
                            </h3>
                            <div className="bg-fdh-orange text-white p-2 rounded-full">
                                <DollarSign className="h-5 w-5" />
                            </div>
                        </div>
                        <p className="text-2xl font-bold">
                            {initialRates.length}
                        </p>
                        <p className="text-xs text-muted-foreground mt-1">
                            {translate("exchangeRates.totalCurrenciesDescription")}
                        </p>
                    </CardContent>
                </Card>

                <Card>
                    <CardContent className="p-6">
                        <div className="flex justify-between items-center mb-4">
                            <h3 className="text-sm font-medium text-muted-foreground">
                                {translate("exchangeRates.lastMajorUpdate")}
                            </h3>
                            <div className="bg-emerald-500 text-white p-2 rounded-full">
                                <RefreshCw className="h-5 w-5" />
                            </div>
                        </div>
                        <p className="text-xl font-bold">
                            {initialRates.length > 0
                                ? new Date(Math.max(...initialRates.map(r => new Date(r.effectiveDate).getTime()))).toLocaleDateString()
                                : "-"}
                        </p>
                        <p className="text-xs text-muted-foreground mt-1">
                            {translate("exchangeRates.lastMajorUpdateDescription")}
                        </p>
                    </CardContent>
                </Card>
            </div>

            <Card>
                <CardHeader>
                    <CardTitle>{translate("exchangeRates.configurations")}</CardTitle>
                    <CardDescription>
                        {translate("exchangeRates.configurationsDescription")}
                    </CardDescription>
                </CardHeader>
                <CardContent>
                    <DataTable
                        data={initialRates}
                        columns={columns}
                        searchableKeys={["currency", "name"]}
                        pageSize={10}
                        searchPlaceholder={translate("common.actions.searchPlaceholder")}
                        showRowNumbers
                    />
                </CardContent>
            </Card>

            <ExchangeRateDialog
                open={isDialogOpen}
                onOpenChange={setIsDialogOpen}
                mode={dialogMode}
                initialData={selectedRate}
            />
        </div>
    );
}


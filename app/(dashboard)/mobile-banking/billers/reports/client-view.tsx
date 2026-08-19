"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DataTable, type DataTableColumn, COMMON_TABLE_HEADERS } from "@/components/data-table";
import { BarChart3, CheckCircle2, XCircle, Clock, TrendingUp, Table2, LayoutTemplate } from "lucide-react";
import { useI18n } from "@/components/providers/i18n-provider";
import { useRouter, useSearchParams } from "next/navigation";
import { getCurrentMonthRange } from "@/lib/utils";
import { BillerReportCharts } from "./biller-report-charts";

interface BillerReportRow {
    billerId: string;
    billerName: string;
    slug: string;
    total: number;
    completed: number;
    failed: number;
    pending: number;
    totalAmount: number;
}

interface BillerReportsClientViewProps {
    rows: BillerReportRow[];
    dateFrom: string;
    dateTo: string;
}

export function BillerReportsClientView({ rows, dateFrom, dateTo }: BillerReportsClientViewProps) {
    const { translate } = useI18n();
    const router = useRouter();
    const searchParams = useSearchParams();

    const totalTx = rows.reduce((s, r) => s + r.total, 0);
    const totalCompleted = rows.reduce((s, r) => s + r.completed, 0);
    const totalFailed = rows.reduce((s, r) => s + r.failed, 0);
    const successRate = totalTx > 0 ? Math.round((totalCompleted / totalTx) * 100) : 0;

    const fmt = new Intl.NumberFormat("en-MW", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

    const updateDate = (key: "dateFrom" | "dateTo", value: string) => {
        const params = new URLSearchParams(searchParams.toString());
        if (value) {
            params.set(key, value);
        } else {
            params.delete(key);
        }
        router.push(`?${params.toString()}`, { scroll: false });
    };

    const resetToCurrentMonth = () => {
        const { from, to } = getCurrentMonthRange();
        const params = new URLSearchParams();
        params.set("dateFrom", from);
        params.set("dateTo", to);
        router.push(`?${params.toString()}`, { scroll: false });
    };

    const columns: DataTableColumn<BillerReportRow>[] = [
        {
            id: "billerName",
            header: translate("common.table.columns.name"),
            accessor: (row) => <span className="font-medium whitespace-nowrap">{row.billerName}</span>,
            sortKey: "billerName",
        },
        {
            id: "slug",
            header: translate("billers.slug"),
            accessor: (row) => <span className="font-mono text-xs whitespace-nowrap">{row.slug}</span>,
        },
        {
            id: "total",
            header: translate("common.labels.totalTransactions"),
            accessor: (row) => <span className="font-medium whitespace-nowrap">{row.total.toLocaleString()}</span>,
            sortKey: "total",
            alignCenter: true,
        },
        {
            id: "completed",
            header: translate("common.status.completed"),
            accessor: (row) => (
                <span className="text-emerald-600 dark:text-emerald-400 font-medium whitespace-nowrap">{row.completed.toLocaleString()}</span>
            ),
            alignCenter: true,
        },
        {
            id: "failed",
            header: translate("common.status.failed"),
            accessor: (row) => (
                <span className="text-destructive font-medium whitespace-nowrap">{row.failed.toLocaleString()}</span>
            ),
            alignCenter: true,
        },
        {
            id: "pending",
            header: translate("common.status.pending"),
            accessor: (row) => (
                <span className="text-muted-foreground font-medium whitespace-nowrap">{row.pending.toLocaleString()}</span>
            ),
            alignCenter: true,
        },
        {
            id: "successRate",
            header: translate("common.labels.successRate"),
            accessor: (row) => {
                const rate = row.total > 0 ? Math.round((row.completed / row.total) * 100) : 0;
                return (
                    <span className={`font-medium whitespace-nowrap ${rate >= 80 ? "text-emerald-600 dark:text-emerald-400" : rate >= 50 ? "text-yellow-600" : "text-destructive"}`}>
                        {rate}%
                    </span>
                );
            },
            alignCenter: true,
        },
        {
            id: "totalAmount",
            header: translate("billers.reports.totalVolume"),
            accessor: (row) => (
                <span className="font-mono text-xs whitespace-nowrap">{fmt.format(row.totalAmount)}</span>
            ),
            alignCenter: true,
        },
    ];

    return (
        <div className="min-h-screen bg-background px-4 py-6 space-y-6">
            <div>
                <h1 className="text-3xl font-bold tracking-tight whitespace-nowrap flex items-center gap-2">
                    <BarChart3 className="h-7 w-7" />
                    {translate("sidebar.billerReports")}
                </h1>
                <p className="text-muted-foreground whitespace-nowrap">{translate("billers.description")}</p>
            </div>

            {/* Summary cards */}
            <div className="grid gap-4 md:grid-cols-4">
                <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-sm font-medium whitespace-nowrap">{translate("common.labels.totalTransactions")}</CardTitle>
                        <BarChart3 className="h-4 w-4 text-muted-foreground shrink-0" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold">{totalTx.toLocaleString()}</div>
                        <p className="text-xs text-muted-foreground whitespace-nowrap">{translate("billers.registeredInSystem")}</p>
                    </CardContent>
                </Card>
                <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-sm font-medium whitespace-nowrap">{translate("common.status.completed")}</CardTitle>
                        <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">{totalCompleted.toLocaleString()}</div>
                    </CardContent>
                </Card>
                <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-sm font-medium whitespace-nowrap">{translate("common.status.failed")}</CardTitle>
                        <XCircle className="h-4 w-4 text-destructive shrink-0" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold text-destructive">{totalFailed.toLocaleString()}</div>
                    </CardContent>
                </Card>
                <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-sm font-medium whitespace-nowrap">{translate("common.labels.successRate")}</CardTitle>
                        <TrendingUp className="h-4 w-4 text-muted-foreground shrink-0" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold">{successRate}%</div>
                        <p className="text-xs text-muted-foreground whitespace-nowrap">{translate("common.labels.allTime")}</p>
                    </CardContent>
                </Card>
            </div>

            {/* Per-biller breakdown */}
            <Card>
                <CardHeader>
                    <CardTitle className="whitespace-nowrap">{translate("billers.configuredBillers")}</CardTitle>
                    <p className="text-sm text-muted-foreground whitespace-nowrap">{translate("billers.configuredBillersDescription")}</p>
                </CardHeader>
                <CardContent>
                    {rows.length === 0 ? (
                        <div className="text-center py-12 text-muted-foreground">
                            <Clock className="mx-auto h-10 w-10 mb-3 opacity-30" />
                            <p className="text-sm">{translate("billers.reports.noData")}</p>
                        </div>
                    ) : (
                        <Tabs defaultValue="table" className="w-full">
                            <TabsList className="mb-4">
                                <TabsTrigger value="table">
                                    <Table2 className="mr-1 h-4 w-4" />
                                    Table
                                </TabsTrigger>
                                <TabsTrigger value="chart">
                                    <BarChart3 className="mr-1 h-4 w-4" />
                                    Chart
                                </TabsTrigger>
                                <TabsTrigger value="both">
                                    <LayoutTemplate className="mr-1 h-4 w-4" />
                                    Both
                                </TabsTrigger>
                            </TabsList>
                            <TabsContent value="table">
                                <DataTable<BillerReportRow>
                                    data={rows}
                                    columns={columns}
                                    searchableKeys={["billerName", "slug"]}
                                    pageSize={10}
                                    searchPlaceholder={translate("billers.searchPlaceholder")}
                                    showRowNumbers
                                    rowNumberHeader={COMMON_TABLE_HEADERS.index}
                                    filters={
                                        <div className="flex flex-wrap items-center gap-3">
                                            <div className="flex items-center gap-2">
                                                <label className="text-sm text-muted-foreground">{translate("common.date.from")}</label>
                                                <Input
                                                    type="date"
                                                    value={dateFrom}
                                                    onChange={(e) => updateDate("dateFrom", e.target.value)}
                                                    className="h-8 w-auto text-sm"
                                                />
                                            </div>
                                            <div className="flex items-center gap-2">
                                                <label className="text-sm text-muted-foreground">{translate("common.date.to")}</label>
                                                <Input
                                                    type="date"
                                                    value={dateTo}
                                                    onChange={(e) => updateDate("dateTo", e.target.value)}
                                                    className="h-8 w-auto text-sm"
                                                />
                                            </div>
                                            <Button
                                                variant="outline"
                                                size="sm"
                                                className="h-8"
                                                onClick={resetToCurrentMonth}
                                            >
                                                {translate("common.date.thisMonth")}
                                            </Button>
                                        </div>
                                    }
                                />
                            </TabsContent>
                            <TabsContent value="chart">
                                <BillerReportCharts rows={rows} />
                            </TabsContent>
                            <TabsContent value="both">
                                <div className="space-y-6">
                                    <BillerReportCharts rows={rows} />
                                    <DataTable<BillerReportRow>
                                        data={rows}
                                        columns={columns}
                                        searchableKeys={["billerName", "slug"]}
                                        pageSize={10}
                                        searchPlaceholder={translate("billers.searchPlaceholder")}
                                        showRowNumbers
                                        rowNumberHeader={COMMON_TABLE_HEADERS.index}
                                        filters={
                                            <div className="flex flex-wrap items-center gap-3">
                                                <div className="flex items-center gap-2">
                                                    <label className="text-sm text-muted-foreground">{translate("common.date.from")}</label>
                                                    <Input
                                                        type="date"
                                                        value={dateFrom}
                                                        onChange={(e) => updateDate("dateFrom", e.target.value)}
                                                        className="h-8 w-auto text-sm"
                                                    />
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    <label className="text-sm text-muted-foreground">{translate("common.date.to")}</label>
                                                    <Input
                                                        type="date"
                                                        value={dateTo}
                                                        onChange={(e) => updateDate("dateTo", e.target.value)}
                                                        className="h-8 w-auto text-sm"
                                                    />
                                                </div>
                                                <Button
                                                    variant="outline"
                                                    size="sm"
                                                    className="h-8"
                                                    onClick={resetToCurrentMonth}
                                                >
                                                    {translate("common.date.thisMonth")}
                                                </Button>
                                            </div>
                                        }
                                    />
                                </div>
                            </TabsContent>
                        </Tabs>
                    )}
                </CardContent>
            </Card>
        </div>
    );
}

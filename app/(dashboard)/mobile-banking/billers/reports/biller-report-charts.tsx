"use client";

import { useMemo } from "react";
import * as echarts from "echarts";
import { EChartsWrapper } from "@/components/dashboard/charts/echarts-wrapper";
import { useRegionCurrency } from "@/hooks/use-region-currency";
import {
  CHART_HEIGHT,
  CHART_PALETTE,
  TOOLTIP_STYLE,
  GRID_CONFIG,
  PIE_SERIES_STYLE,
  DONUT_RADIUS,
} from "@/lib/charts/theme";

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

const STATUS_COLORS = ["#22c55e", "#ef4444", "#f59e0b"];

function buildStackedStatusOption(rows: BillerReportRow[]): echarts.EChartsOption {
  const sorted = [...rows].sort((a, b) => b.total - a.total);
  const categories = sorted.map((r) => r.billerName);

  return {
    color: STATUS_COLORS,
    tooltip: {
      ...TOOLTIP_STYLE,
      trigger: "axis",
      axisPointer: { type: "shadow" },
    },
    legend: {
      data: ["Completed", "Failed", "Pending"],
      bottom: 0,
    },
    grid: {
      ...GRID_CONFIG,
      bottom: "12%",
    },
    xAxis: {
      type: "category",
      data: categories,
      axisLabel: { rotate: categories.length > 6 ? 30 : 0, color: "#6b7280" },
      axisLine: { lineStyle: { color: "#e5e7eb" } },
    },
    yAxis: {
      type: "value",
      name: "Transactions",
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: { lineStyle: { color: "#f3f4f6" } },
      axisLabel: { color: "#6b7280" },
    },
    series: [
      {
        name: "Completed",
        type: "bar",
        stack: "total",
        data: sorted.map((r) => r.completed),
      },
      {
        name: "Failed",
        type: "bar",
        stack: "total",
        data: sorted.map((r) => r.failed),
      },
      {
        name: "Pending",
        type: "bar",
        stack: "total",
        data: sorted.map((r) => r.pending),
      },
    ],
  };
}

function buildVolumeOption(rows: BillerReportRow[], currency: string): echarts.EChartsOption {
  const sorted = [...rows].sort((a, b) => b.totalAmount - a.totalAmount);

  return {
    color: [CHART_PALETTE[2]], // blue-500
    tooltip: {
      ...TOOLTIP_STYLE,
      trigger: "axis",
      formatter: (params: any) => {
        const p = params[0];
        return `${p.name}<br/>Volume: <b>${currency} ${Number(p.value).toLocaleString("en-MW", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })}</b>`;
      },
    },
    grid: {
      ...GRID_CONFIG,
      bottom: "12%",
    },
    xAxis: {
      type: "category",
      data: sorted.map((r) => r.billerName),
      axisLabel: { rotate: sorted.length > 6 ? 30 : 0, color: "#6b7280" },
      axisLine: { lineStyle: { color: "#e5e7eb" } },
    },
    yAxis: {
      type: "value",
      name: `Amount (${currency})`,
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: { lineStyle: { color: "#f3f4f6" } },
      axisLabel: {
        color: "#6b7280",
        formatter: (value: number) =>
          value >= 1_000_000
            ? `${(value / 1_000_000).toFixed(1)}M`
            : value >= 1_000
            ? `${(value / 1_000).toFixed(1)}K`
            : String(value),
      },
    },
    series: [
      {
        name: "Total Amount",
        type: "bar",
        data: sorted.map((r) => r.totalAmount),
        itemStyle: { borderRadius: [4, 4, 0, 0] },
      },
    ],
  };
}

function buildDonutOption(rows: BillerReportRow[]): echarts.EChartsOption {
  const sorted = [...rows].sort((a, b) => b.total - a.total);
  const data = sorted.map((r) => ({ name: r.billerName, value: r.total }));

  return {
    color: CHART_PALETTE,
    tooltip: {
      ...TOOLTIP_STYLE,
      trigger: "item",
      formatter: "{b}: {c} ({d}%)",
    },
    legend: {
      type: "scroll",
      orient: "vertical",
      right: 10,
      top: "center",
    },
    series: [
      {
        type: "pie",
        radius: DONUT_RADIUS,
        center: ["40%", "50%"],
        data,
        ...PIE_SERIES_STYLE,
      },
    ],
  };
}

interface BillerReportChartsProps {
  rows: BillerReportRow[];
  loading?: boolean;
}

export function BillerReportCharts({ rows, loading }: BillerReportChartsProps) {
  const regionCurrency = useRegionCurrency();
  const stackedOption = useMemo(() => buildStackedStatusOption(rows), [rows]);
  const volumeOption = useMemo(() => buildVolumeOption(rows, regionCurrency ?? ""), [rows, regionCurrency]);
  const donutOption = useMemo(() => buildDonutOption(rows), [rows]);

  if (!loading && (!rows || rows.length === 0)) {
    return (
      <div className="flex items-center justify-center text-muted-foreground h-[400px]">
        No data to chart
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-6 md:grid-cols-2">
        <div>
          <h3 className="text-sm font-medium text-muted-foreground mb-2">
            Transaction Status by Biller
          </h3>
          <EChartsWrapper option={stackedOption} height={CHART_HEIGHT} loading={loading} />
        </div>
        <div>
          <h3 className="text-sm font-medium text-muted-foreground mb-2">
            Transaction Volume by Biller
          </h3>
          <EChartsWrapper option={volumeOption} height={CHART_HEIGHT} loading={loading} />
        </div>
      </div>
      <div>
        <h3 className="text-sm font-medium text-muted-foreground mb-2">
          Transaction Share by Biller
        </h3>
        <EChartsWrapper option={donutOption} height={CHART_HEIGHT} loading={loading} />
      </div>
    </div>
  );
}

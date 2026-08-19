"use client";

import { EChartsWrapper } from "./echarts-wrapper";
import type { EChartsOption } from "echarts";
import {
  DASHBOARD_CHART_HEIGHT,
  TOOLTIP_STYLE,
  GRID_CONFIG,
} from "@/lib/charts/theme";

interface TypeItem {
  type: string;
  count: number;
}

interface Props {
  data: TypeItem[];
  loading?: boolean;
}

export function TransactionTypesChart({ data, loading }: Props) {
  const sorted = [...data].sort((a, b) => b.count - a.count);
  const types = sorted.map((d) => d.type.replace(/_/g, " "));
  const counts = sorted.map((d) => d.count);

  const option: EChartsOption = {
    tooltip: {
      ...TOOLTIP_STYLE,
      trigger: "axis",
      axisPointer: { type: "shadow" },
    },
    grid: {
      ...GRID_CONFIG,
      top: "3%",
    },
    xAxis: {
      type: "value",
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: { lineStyle: { color: "#f3f4f6" } },
      axisLabel: { color: "#6b7280" },
    },
    yAxis: {
      type: "category",
      data: types,
      axisLine: { lineStyle: { color: "#e5e7eb" } },
      axisTick: { show: false },
      axisLabel: { color: "#374151", fontSize: 11 },
    },
    series: [
      {
        name: "Count",
        type: "bar",
        barWidth: "60%",
        itemStyle: {
          color: {
            type: "linear",
            x: 0,
            y: 0,
            x2: 1,
            y2: 0,
            colorStops: [
              { offset: 0, color: "#fb923c" },
              { offset: 1, color: "#f97316" },
            ],
          },
          borderRadius: [0, 4, 4, 0],
        },
        data: counts,
      },
    ],
  };

  return <EChartsWrapper option={option} height={DASHBOARD_CHART_HEIGHT} loading={loading} />;
}

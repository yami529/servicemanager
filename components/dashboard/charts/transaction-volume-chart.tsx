"use client";

import { EChartsWrapper } from "./echarts-wrapper";
import type { EChartsOption } from "echarts";
import {
  DASHBOARD_CHART_HEIGHT,
  TOOLTIP_STYLE,
  GRID_CONFIG,
  formatChartDate,
} from "@/lib/charts/theme";

interface DataPoint {
  date: string;
  count: number;
}

interface Props {
  data: DataPoint[];
  loading?: boolean;
}

export function TransactionVolumeChart({ data, loading }: Props) {
  const dates = data.map((d) => formatChartDate(d.date));
  const counts = data.map((d) => d.count);

  const option: EChartsOption = {
    tooltip: {
      ...TOOLTIP_STYLE,
      trigger: "axis",
    },
    grid: GRID_CONFIG,
    xAxis: {
      type: "category",
      boundaryGap: false,
      data: dates,
      axisLine: { lineStyle: { color: "#e5e7eb" } },
      axisLabel: { color: "#6b7280" },
    },
    yAxis: {
      type: "value",
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: { lineStyle: { color: "#f3f4f6" } },
      axisLabel: { color: "#6b7280" },
    },
    series: [
      {
        name: "Transactions",
        type: "line",
        smooth: true,
        symbol: "circle",
        symbolSize: 6,
        showSymbol: false,
        lineStyle: {
          width: 3,
          color: "#f97316",
        },
        areaStyle: {
          color: {
            type: "linear",
            x: 0,
            y: 0,
            x2: 0,
            y2: 1,
            colorStops: [
              { offset: 0, color: "rgba(249, 115, 22, 0.3)" },
              { offset: 1, color: "rgba(249, 115, 22, 0.01)" },
            ],
          },
        },
        itemStyle: { color: "#f97316" },
        data: counts,
      },
    ],
  };

  return <EChartsWrapper option={option} height={DASHBOARD_CHART_HEIGHT} loading={loading} />;
}

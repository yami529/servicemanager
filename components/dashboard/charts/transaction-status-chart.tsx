"use client";

import { EChartsWrapper } from "./echarts-wrapper";
import type { EChartsOption } from "echarts";
import {
  DASHBOARD_CHART_HEIGHT,
  STATUS_COLORS,
  TOOLTIP_STYLE,
  DONUT_RADIUS,
  PIE_SERIES_STYLE,
} from "@/lib/charts/theme";

interface StatusItem {
  status: string;
  count: number;
}

interface Props {
  data: StatusItem[];
  loading?: boolean;
}

export function TransactionStatusChart({ data, loading }: Props) {
  const chartData = data.map((item) => ({
    name: item.status,
    value: item.count,
    itemStyle: { color: STATUS_COLORS[item.status] || "#9ca3af" },
  }));

  const option: EChartsOption = {
    tooltip: {
      ...TOOLTIP_STYLE,
      trigger: "item",
      formatter: "{b}: {c} ({d}%)",
    },
    legend: {
      bottom: "0%",
      left: "center",
      textStyle: { color: "#6b7280", fontSize: 11 },
      itemWidth: 10,
      itemHeight: 10,
    },
    series: [
      {
        name: "Transaction Status",
        type: "pie",
        radius: DONUT_RADIUS,
        center: ["50%", "45%"],
        avoidLabelOverlap: true,
        data: chartData,
        ...PIE_SERIES_STYLE,
      },
    ],
  };

  return <EChartsWrapper option={option} height={DASHBOARD_CHART_HEIGHT} loading={loading} />;
}

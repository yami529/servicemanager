"use client";

import { useMemo } from "react";
import { EChartsWrapper } from "@/components/dashboard/charts/echarts-wrapper";
import { ChartConfig } from "@/lib/reports/definitions";
import { CHART_HEIGHT } from "@/lib/charts/theme";
import { buildOption } from "@/lib/charts/build-option";

interface ReportChartProps {
  rows: Record<string, unknown>[];
  config: ChartConfig;
  height?: number;
  loading?: boolean;
}

export function ReportChart({ rows, config, height = CHART_HEIGHT, loading }: ReportChartProps) {
  const option = useMemo(() => buildOption(rows, config), [rows, config]);

  if (!loading && (!rows || rows.length === 0)) {
    return (
      <div
        className="flex items-center justify-center text-muted-foreground"
        style={{ height }}
      >
        No data to chart
      </div>
    );
  }

  return <EChartsWrapper option={option} height={height} loading={loading} />;
}

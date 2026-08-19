import * as echarts from "echarts";
import { ChartConfig } from "@/lib/reports/definitions";
import {
  CHART_PALETTE,
  TOOLTIP_STYLE,
  GRID_CONFIG,
  LEGEND_CONFIG,
  PIE_SERIES_STYLE,
  DONUT_RADIUS,
  PIE_RADIUS,
  formatChartDate,
} from "./theme";

function parseNumeric(value: unknown): number {
  if (typeof value === "number") return value;
  if (typeof value === "string") {
    const parsed = parseFloat(value.replace(/,/g, ""));
    return isNaN(parsed) ? 0 : parsed;
  }
  return 0;
}

function isDateString(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const d = new Date(value);
  return !isNaN(d.getTime()) && value.includes("-") && value.length >= 10;
}

export function aggregateCount(
  rows: Record<string, unknown>[],
  xAxis: string
): { name: string; value: number }[] {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const key = String(row[xAxis] ?? "Unknown");
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return Array.from(counts.entries())
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value);
}

export function aggregateNumeric(
  rows: Record<string, unknown>[],
  xAxis: string,
  yAxis: string
): { name: string; value: number }[] {
  const sums = new Map<string, number>();
  for (const row of rows) {
    const key = String(row[xAxis] ?? "Unknown");
    const val = parseNumeric(row[yAxis]);
    sums.set(key, (sums.get(key) || 0) + val);
  }
  return Array.from(sums.entries())
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value);
}

export function buildSeriesData(
  rows: Record<string, unknown>[],
  xAxis: string,
  yAxis: string,
  seriesKey?: string,
  countMode?: boolean
): {
  categories: string[];
  series: { name: string; data: number[] }[];
  isDate: boolean;
} {
  const isDate = rows.length > 0 && isDateString(rows[0][xAxis]);

  if (!seriesKey) {
    const agg = countMode
      ? aggregateCount(rows, xAxis)
      : aggregateNumeric(rows, xAxis, yAxis);
    const categories = agg.map((d) =>
      isDate ? formatChartDate(d.name) : d.name
    );
    return {
      categories,
      series: [{ name: countMode ? "Count" : yAxis, data: agg.map((d) => d.value) }],
      isDate,
    };
  }

  // Multi-series: pivot by seriesKey
  const seriesNames = Array.from(
    new Set(rows.map((r) => String(r[seriesKey] ?? "Unknown")))
  ).sort();

  const rawCategories = Array.from(
    new Set(rows.map((r) => String(r[xAxis] ?? "")))
  ).sort((a, b) => {
    if (isDate) return new Date(a).getTime() - new Date(b).getTime();
    return a.localeCompare(b);
  });

  const categories = rawCategories.map((c) =>
    isDate ? formatChartDate(c) : c
  );

  const series = seriesNames.map((name) => {
    const data = rawCategories.map((cat) => {
      if (countMode) {
        return rows.filter(
          (r) =>
            String(r[xAxis] ?? "") === cat &&
            String(r[seriesKey] ?? "Unknown") === name
        ).length;
      }
      const sum = rows
        .filter(
          (r) =>
            String(r[xAxis] ?? "") === cat &&
            String(r[seriesKey] ?? "Unknown") === name
        )
        .reduce((acc, r) => acc + parseNumeric(r[yAxis]), 0);
      return sum;
    });
    return { name, data };
  });

  return { categories, series, isDate };
}

function buildPieOption(
  rows: Record<string, unknown>[],
  config: ChartConfig
): echarts.EChartsOption {
  const data = config.countMode
    ? aggregateCount(rows, config.xAxis)
    : aggregateNumeric(rows, config.xAxis, config.yAxis || "");

  const isDonut = config.type === "donut";

  return {
    color: CHART_PALETTE,
    tooltip: {
      ...TOOLTIP_STYLE,
      trigger: "item",
      formatter: "{b}: {c} ({d}%)",
    },
    legend: {
      ...LEGEND_CONFIG,
      bottom: 0,
    },
    series: [
      {
        type: "pie",
        radius: isDonut ? DONUT_RADIUS : PIE_RADIUS,
        center: ["50%", "45%"],
        data,
        ...PIE_SERIES_STYLE,
        label: {
          show: true,
          formatter: "{b}\n{d}%",
        },
      },
    ],
  };
}

function buildBarLineOption(
  rows: Record<string, unknown>[],
  config: ChartConfig
): echarts.EChartsOption {
  const { categories, series, isDate } = buildSeriesData(
    rows,
    config.xAxis,
    config.yAxis || "",
    config.seriesKey,
    config.countMode
  );

  const isArea = config.type === "area";
  const isBar = config.type === "bar";

  return {
    color: CHART_PALETTE,
    tooltip: {
      ...TOOLTIP_STYLE,
      trigger: "axis",
      axisPointer: { type: isBar ? "shadow" : "line" },
    },
    legend: {
      ...LEGEND_CONFIG,
      data: series.map((s) => s.name),
      bottom: series.length > 1 ? "5%" : 0,
    },
    grid: {
      ...GRID_CONFIG,
      bottom: series.length > 1 ? "18%" : "10%",
    },
    xAxis: {
      type: "category",
      data: categories,
      axisLabel: {
        rotate: categories.length > 12 ? 45 : 0,
        interval: isDate ? "auto" : 0,
        color: "#6b7280",
      },
      axisLine: { lineStyle: { color: "#e5e7eb" } },
    },
    yAxis: {
      type: "value",
      name: config.yAxisLabel || (config.countMode ? "Count" : config.yAxis),
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: { lineStyle: { color: "#f3f4f6" } },
      axisLabel: { color: "#6b7280" },
    },
    series: series.map((s) => ({
      name: s.name,
      type: isBar ? "bar" : "line",
      data: s.data,
      smooth: !isBar,
      areaStyle: isArea ? { opacity: 0.2 } : undefined,
      stack: isArea ? "total" : undefined,
      emphasis: { focus: "series" },
    })),
  };
}

export function buildOption(
  rows: Record<string, unknown>[],
  config: ChartConfig
): echarts.EChartsOption {
  if (config.type === "pie" || config.type === "donut") {
    return buildPieOption(rows, config);
  }
  return buildBarLineOption(rows, config);
}

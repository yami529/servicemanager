import type { EChartsOption } from "echarts";

/** Standard chart height used across the application */
export const CHART_HEIGHT = 400;

/** Default height for dashboard chart cards */
export const DASHBOARD_CHART_HEIGHT = 300;

/** Shared color palette for charts */
export const CHART_PALETTE = [
  "#f97316", // orange-500
  "#22c55e", // green-500
  "#3b82f6", // blue-500
  "#ef4444", // red-500
  "#a855f7", // purple-500
  "#06b6d4", // cyan-500
  "#f59e0b", // amber-500
  "#ec4899", // pink-500
  "#6366f1", // indigo-500
  "#14b8a6", // teal-500
];

/** Semantic colors for transaction/biller statuses */
export const STATUS_COLORS: Record<string, string> = {
  PENDING: "#fbbf24",
  PROCESSING: "#60a5fa",
  COMPLETED: "#34d399",
  FAILED: "#f87171",
  FAILED_PERMANENT: "#ef4444",
  REVERSED: "#a78bfa",
};

/** Shared tooltip styling for consistency across all charts */
export const TOOLTIP_STYLE: EChartsOption["tooltip"] = {
  backgroundColor: "rgba(255, 255, 255, 0.95)",
  borderColor: "#e5e7eb",
  textStyle: { color: "#374151" },
};

/** Shared grid configuration */
export const GRID_CONFIG: EChartsOption["grid"] = {
  left: "3%",
  right: "4%",
  bottom: "3%",
  top: "10%",
  containLabel: true,
};

/** Shared X-axis styling for category axes */
export const X_AXIS_CATEGORY_STYLE: EChartsOption["xAxis"] = {
  type: "category",
  axisLine: { lineStyle: { color: "#e5e7eb" } },
  axisLabel: { color: "#6b7280" },
};

/** Shared Y-axis styling for value axes */
export const Y_AXIS_VALUE_STYLE: EChartsOption["yAxis"] = {
  type: "value",
  axisLine: { show: false },
  axisTick: { show: false },
  splitLine: { lineStyle: { color: "#f3f4f6" } },
  axisLabel: { color: "#6b7280" },
};

/** Shared legend configuration */
export const LEGEND_CONFIG: EChartsOption["legend"] = {
  type: "scroll",
  orient: "horizontal",
  bottom: 0,
};

/** Default pie/donut series styling */
export const PIE_SERIES_STYLE = {
  itemStyle: {
    borderRadius: 8,
    borderColor: "#fff",
    borderWidth: 2,
  },
  emphasis: {
    itemStyle: {
      shadowBlur: 10,
      shadowOffsetX: 0,
      shadowColor: "rgba(0, 0, 0, 0.5)",
    },
    label: {
      show: true,
      fontSize: 14,
      fontWeight: "bold" as const,
    },
  },
  label: { show: false },
  labelLine: { show: false },
};

/** Default donut radius */
export const DONUT_RADIUS: [string, string] = ["45%", "75%"];

/** Default full-pie radius */
export const PIE_RADIUS = "70%";

/** Date locale used consistently across charts */
export const DATE_LOCALE = "en-US";

/** Format a date string for chart labels */
export function formatChartDate(value: string): string {
  const d = new Date(value);
  if (isNaN(d.getTime())) return value;
  return d.toLocaleDateString(DATE_LOCALE, {
    day: "numeric",
    month: "short",
  });
}

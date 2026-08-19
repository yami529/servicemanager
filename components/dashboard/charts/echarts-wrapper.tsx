"use client";

import { useEffect, useRef } from "react";
import * as echarts from "echarts";

interface EChartsWrapperProps {
  option: echarts.EChartsOption;
  className?: string;
  height?: number | string;
  loading?: boolean;
}

export function EChartsWrapper({
  option,
  className = "",
  height = 300,
  loading,
}: EChartsWrapperProps) {
  const chartRef = useRef<HTMLDivElement>(null);
  const chartInstance = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    if (!chartRef.current) return;

    const instance = echarts.init(chartRef.current);
    chartInstance.current = instance;
    instance.setOption(option);

    const handleResize = () => instance.resize();
    window.addEventListener("resize", handleResize);

    return () => {
      window.removeEventListener("resize", handleResize);
      instance.dispose();
      chartInstance.current = null;
    };
  }, []);

  useEffect(() => {
    if (chartInstance.current) {
      chartInstance.current.setOption(option, true);
    }
  }, [option]);

  if (loading) {
    return (
      <div
        className="w-full bg-muted animate-pulse rounded-lg"
        style={{ height }}
      />
    );
  }

  return (
    <div
      ref={chartRef}
      className={className}
      style={{ width: "100%", height }}
    />
  );
}

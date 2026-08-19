"use client";

import { useEffect, useState } from "react";
import { DashboardStatsCards } from "@/components/dashboard/stats-cards";
import {
  TransactionVolumeChart,
  TransactionStatusChart,
  TransactionTypesChart,
  RegistrationTrendChart,
  BillerStatusChart,
} from "@/components/dashboard/charts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useI18n } from "@/components/providers/i18n-provider";
import { useDashboardWidgets } from "@/lib/hooks/use-dashboard-widgets";

interface ChartData {
  transactionsByDate: { date: string; count: number }[];
  transactionsByStatus: { status: string; count: number }[];
  transactionsByType: { type: string; count: number }[];
  registrationsByDate: { date: string; count: number }[];
  billerTransactionsByStatus: { status: string; count: number }[];
}

export default function DashboardPage() {
  const { translate } = useI18n();
  const { isEnabled, enabledWidgets, loading: widgetsLoading } = useDashboardWidgets();
  const [chartData, setChartData] = useState<ChartData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchChartData();
  }, []);

  const fetchChartData = async () => {
    try {
      const response = await fetch("/api/dashboard/stats");
      const result = await response.json();
      if (result.success) {
        setChartData({
          transactionsByDate: result.data.transactionsByDate || [],
          transactionsByStatus: result.data.transactionsByStatus || [],
          transactionsByType: result.data.transactionsByType || [],
          registrationsByDate: result.data.registrationsByDate || [],
          billerTransactionsByStatus: result.data.billerTransactionsByStatus || [],
        });
      }
    } catch (error) {
      console.error("Failed to fetch chart data:", error);
    } finally {
      setLoading(false);
    }
  };

  if (!widgetsLoading && enabledWidgets.length === 0) {
    return (
      <main className="min-h-screen bg-background px-4 py-6 md:px-6 md:py-8">
        <h1 className="text-xl font-bold mb-4 md:text-2xl md:mb-6">
          {translate("dashboard.title")}
        </h1>
        <p className="text-sm text-muted-foreground">
          {translate("dashboard.noWidgetsConfigured") ||
            "Your role has no dashboard widgets configured yet — contact an administrator."}
        </p>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-background px-4 py-6 md:px-6 md:py-8">
      <h1 className="text-xl font-bold mb-4 md:text-2xl md:mb-6">
        {translate("dashboard.title")}
      </h1>

      {/* Statistics Cards */}
      <DashboardStatsCards />

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-6">
        {isEnabled("transactionVolumeChart") && (
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                {translate("dashboard.charts.transactionVolume") || "Transaction Volume (30 days)"}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <TransactionVolumeChart
                data={chartData?.transactionsByDate || []}
                loading={loading}
              />
            </CardContent>
          </Card>
        )}

        {isEnabled("transactionStatusChart") && (
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                {translate("dashboard.charts.transactionStatus") || "Transaction Status"}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <TransactionStatusChart
                data={chartData?.transactionsByStatus || []}
                loading={loading}
              />
            </CardContent>
          </Card>
        )}

        {isEnabled("transactionTypesChart") && (
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                {translate("dashboard.charts.transactionTypes") || "Transaction Types"}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <TransactionTypesChart
                data={chartData?.transactionsByType || []}
                loading={loading}
              />
            </CardContent>
          </Card>
        )}

        {isEnabled("registrationTrendChart") && (
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                {translate("dashboard.charts.registrationTrend") || "Registration Trend (30 days)"}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <RegistrationTrendChart
                data={chartData?.registrationsByDate || []}
                loading={loading}
              />
            </CardContent>
          </Card>
        )}

        {isEnabled("billerStatusChart") && (
          <Card className="lg:col-span-2">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                {translate("dashboard.charts.billerStatus") || "Biller Transaction Status"}
              </CardTitle>
            </CardHeader>
            <CardContent className="flex justify-center">
              <div className="w-full max-w-md">
                <BillerStatusChart
                  data={chartData?.billerTransactionsByStatus || []}
                  loading={loading}
                />
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </main>
  );
}

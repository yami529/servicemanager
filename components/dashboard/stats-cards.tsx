"use client";

import { useEffect, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useI18n } from "@/components/providers/i18n-provider";
import { useDashboardWidgets } from "@/lib/hooks/use-dashboard-widgets";
import Link from "next/link";
import {
  Users,
  CreditCard,
  Smartphone,
  Activity,
  UserPlus,
  CheckSquare,
  Receipt,
  AlertCircle,
} from "lucide-react";

interface DashboardStats {
  totalMobileUsers: number;
  totalAccounts: number;
  totalDevices: number;
  totalSessions: number;
  activeSessions: number;
  totalLoginAttempts: number;
  successfulLogins: number;
  failedLogins: number;
  totalBeneficiaries: number;
  totalRegistrationRequests: number;
  pendingRegistrations: number;
  totalCheckbookRequests: number;
  pendingCheckbooks: number;
  totalBillerTransactions: number;
  completedBillerTransactions: number;
  failedBillerTransactions: number;
  updatedAt: string;
}

const statCards = [
  {
    titleKey: "dashboard.stats.activeSessions",
    key: "activeSessions" as keyof DashboardStats,
    icon: Activity,
    color: "bg-blue-500",
    link: null,
  },
  {
    titleKey: "dashboard.stats.totalMobileUsers",
    key: "totalMobileUsers" as keyof DashboardStats,
    icon: Users,
    color: "bg-fdh-orange",
    link: "/mobile-banking/users",
  },
  {
    titleKey: "dashboard.stats.totalAccounts",
    key: "totalAccounts" as keyof DashboardStats,
    icon: CreditCard,
    color: "bg-fdh-orange",
    link: "/mobile-banking/accounts",
  },
  {
    titleKey: "dashboard.stats.totalDevices",
    key: "totalDevices" as keyof DashboardStats,
    icon: Smartphone,
    color: "bg-fdh-orange",
    link: null,
  },
  {
    titleKey: "dashboard.stats.registrationRequests",
    key: "totalRegistrationRequests" as keyof DashboardStats,
    secondaryKey: "pendingRegistrations" as keyof DashboardStats,
    icon: UserPlus,
    color: "bg-fdh-orange",
    link: "/mobile-banking/registration-requests",
    showBadge: true,
  },
  {
    titleKey: "dashboard.stats.checkbookRequests",
    key: "totalCheckbookRequests" as keyof DashboardStats,
    secondaryKey: "pendingCheckbooks" as keyof DashboardStats,
    icon: CheckSquare,
    color: "bg-fdh-orange",
    link: "/mobile-banking/checkbook-requests",
    showBadge: true,
  },
  {
    titleKey: "dashboard.stats.billerTransactions",
    key: "totalBillerTransactions" as keyof DashboardStats,
    secondaryKey: "completedBillerTransactions" as keyof DashboardStats,
    icon: Receipt,
    color: "bg-fdh-orange",
    link: "/mobile-banking/billers",
    showSuccess: true,
  },
  {
    titleKey: "dashboard.stats.loginAttempts",
    key: "totalLoginAttempts" as keyof DashboardStats,
    secondaryKey: "successfulLogins" as keyof DashboardStats,
    icon: AlertCircle,
    color: "bg-fdh-orange",
    link: "/mobile-banking/login-attempts",
    showSuccess: true,
  },
];

export function DashboardStatsCards() {
  const { translate } = useI18n();
  const { isEnabled } = useDashboardWidgets();
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchStats();
    // Refresh every 15 seconds
    const interval = setInterval(fetchStats, 15000);
    return () => clearInterval(interval);
  }, []);

  const fetchStats = async () => {
    try {
      const response = await fetch("/api/dashboard/stats");
      const result = await response.json();
      if (result.success) {
        setStats(result.data);
      }
    } catch (error) {
      console.error("Failed to fetch stats:", error);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-6">
        {Array.from({ length: 8 }).map((_, i) => (
          <Card key={i}>
            <CardContent className="p-6 space-y-4">
              <div className="flex justify-between items-center">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-9 w-9 rounded-full" />
              </div>
              <Skeleton className="h-8 w-16" />
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  if (!stats) {
    return <div>{translate("dashboard.failedToLoad")}</div>;
  }

  const visibleCards = statCards.filter((card) => isEnabled(card.key));

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-6">
      {visibleCards.map((card) => {
        const Icon = card.icon;
        const value = stats[card.key];
        const secondaryValue = card.secondaryKey
          ? stats[card.secondaryKey]
          : null;

        const content = (
          <Card className="transition duration-300 hover:shadow-lg hover:scale-105 cursor-pointer">
            <CardContent className="p-6">
              <div className="flex justify-between items-center mb-4">
                <h3 className="text-sm font-medium text-muted-foreground">
                  {translate(card.titleKey)}
                </h3>
                <div
                  className={`${card.color} text-white p-2 rounded-full transition duration-300 hover:rotate-12`}
                >
                  <Icon className="h-5 w-5" />
                </div>
              </div>
              <p className="text-2xl font-bold text-foreground">
                {typeof value === "number" ? value.toLocaleString() : value}
                {card.showBadge && secondaryValue !== null && (
                  <span className="ml-2 text-sm font-normal text-yellow-600">
                    ({secondaryValue} {translate("dashboard.stats.pending")})
                  </span>
                )}
                {card.showSuccess && secondaryValue !== null && (
                  <span className="ml-2 text-sm font-normal text-emerald-600 dark:text-emerald-400">
                    ({secondaryValue} {translate("dashboard.stats.completed")})
                  </span>
                )}
              </p>
            </CardContent>
          </Card>
        );

        if (card.link) {
          return (
            <Link
              key={card.key as string}
              href={card.link}
              className="block"
            >
              {content}
            </Link>
          );
        }

        return (
          <div key={card.key as string} className="block">
            {content}
          </div>
        );
      })}
    </div>
  );
}

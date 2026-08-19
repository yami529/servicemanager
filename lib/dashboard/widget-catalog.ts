import { GraphQLError } from "graphql";

export type DashboardWidgetCategory = "stat" | "chart";

export interface DashboardWidget {
  key: string;
  label: string;
  category: DashboardWidgetCategory;
}

export const DASHBOARD_WIDGETS: DashboardWidget[] = [
  { key: "activeSessions", label: "Active Sessions", category: "stat" },
  { key: "totalMobileUsers", label: "Total Mobile Users", category: "stat" },
  { key: "totalAccounts", label: "Total Accounts", category: "stat" },
  { key: "totalDevices", label: "Total Devices", category: "stat" },
  { key: "totalRegistrationRequests", label: "Registration Requests", category: "stat" },
  { key: "totalCheckbookRequests", label: "Checkbook Requests", category: "stat" },
  { key: "totalBillerTransactions", label: "Biller Transactions", category: "stat" },
  { key: "totalLoginAttempts", label: "Login Attempts (30d)", category: "stat" },
  { key: "successfulLogins", label: "Successful Logins (30d)", category: "stat" },
  { key: "failedLogins", label: "Failed Logins (30d)", category: "stat" },
  { key: "transactionVolumeChart", label: "Transaction Volume", category: "chart" },
  { key: "transactionStatusChart", label: "Transaction Status", category: "chart" },
  { key: "transactionTypesChart", label: "Transaction Types", category: "chart" },
  { key: "registrationTrendChart", label: "Registration Trend", category: "chart" },
  { key: "billerStatusChart", label: "Biller Transaction Status", category: "chart" },
];

const VALID_WIDGET_KEYS = new Set(DASHBOARD_WIDGETS.map((w) => w.key));

export function validateDashboardWidgetKeys(widgets: string[]): void {
  for (const key of widgets) {
    if (!VALID_WIDGET_KEYS.has(key)) {
      throw new GraphQLError(`Unknown dashboard widget key: '${key}'`, {
        extensions: { code: "BAD_USER_INPUT" },
      });
    }
  }
}

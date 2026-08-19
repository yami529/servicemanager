import { describe, it, expect } from "vitest";
import { DASHBOARD_WIDGETS, validateDashboardWidgetKeys } from "@/lib/dashboard/widget-catalog";

describe("DASHBOARD_WIDGETS", () => {
  it("contains exactly 15 widgets", () => {
    expect(DASHBOARD_WIDGETS).toHaveLength(15);
  });

  it("contains the stat-card keys that must match components/dashboard/stats-cards.tsx exactly", () => {
    const keys = DASHBOARD_WIDGETS.map((w) => w.key);
    expect(keys).toEqual(
      expect.arrayContaining([
        "activeSessions",
        "totalMobileUsers",
        "totalAccounts",
        "totalDevices",
        "totalRegistrationRequests",
        "totalCheckbookRequests",
        "totalBillerTransactions",
        "totalLoginAttempts",
        "successfulLogins",
        "failedLogins",
      ])
    );
  });

  it("contains the 5 chart keys", () => {
    const keys = DASHBOARD_WIDGETS.map((w) => w.key);
    expect(keys).toEqual(
      expect.arrayContaining([
        "transactionVolumeChart",
        "transactionStatusChart",
        "transactionTypesChart",
        "registrationTrendChart",
        "billerStatusChart",
      ])
    );
  });

  it("has no duplicate keys", () => {
    const keys = DASHBOARD_WIDGETS.map((w) => w.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("validateDashboardWidgetKeys", () => {
  it("does not throw for valid keys", () => {
    expect(() =>
      validateDashboardWidgetKeys(["activeSessions", "transactionVolumeChart"])
    ).not.toThrow();
  });

  it("does not throw for an empty array", () => {
    expect(() => validateDashboardWidgetKeys([])).not.toThrow();
  });

  it("throws with BAD_USER_INPUT for an unknown key", () => {
    try {
      validateDashboardWidgetKeys(["notARealWidget"]);
      expect.unreachable("expected validateDashboardWidgetKeys to throw");
    } catch (error: any) {
      expect(error.message).toContain("notARealWidget");
      expect(error.extensions.code).toBe("BAD_USER_INPUT");
    }
  });
});

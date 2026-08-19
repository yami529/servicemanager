import { describe, it, expect } from "vitest";
import { requireAuth } from "@/lib/graphql/auth-guard";

describe("requireAuth with revokedReason", () => {
  it("throws generic message when no revokedReason", () => {
    try {
      requireAuth({ loaders: {} as any } as any);
      expect.unreachable("should have thrown");
    } catch (e: any) {
      expect(e.extensions.code).toBe("UNAUTHENTICATED");
      expect(e.message).toBe("Authentication required");
      expect(e.extensions.revokedReason).toBeNull();
    }
  });

  it("uses revokedReason as the error message", () => {
    try {
      requireAuth({
        loaders: {} as any,
        revokedReason: "Replaced by new login on another device",
      } as any);
      expect.unreachable("should have thrown");
    } catch (e: any) {
      expect(e.message).toBe("Replaced by new login on another device");
      expect(e.extensions.revokedReason).toBe(
        "Replaced by new login on another device"
      );
    }
  });

  it("passes through all defined revocation reasons", () => {
    const reasons = [
      "Replaced by new login on another device",
      "Password was changed",
      "Password was reset",
      "Token rotated",
      "Session expired due to inactivity",
      "Device revoked by user",
      "Device disabled by user",
      "Session revoked by user",
      "All other sessions revoked by user",
      "User blocked by administrator",
      "User deregistered by administrator",
      "Device revoked by administrator",
      "Device deleted by administrator",
      "Device revoked (approved request)",
      "Device deleted (approved request)",
      "User blocked (approved request)",
      "User deregistered (approved request)",
      "User deactivated by third-party",
      "Merchant user removed by third-party",
      "All sessions revoked by administrator",
      "Device sessions revoked by administrator",
    ];

    for (const reason of reasons) {
      try {
        requireAuth({
          loaders: {} as any,
          revokedReason: reason,
        } as any);
        expect.unreachable(`should have thrown for: ${reason}`);
      } catch (e: any) {
        expect(e.message).toBe(reason);
        expect(e.extensions.revokedReason).toBe(reason);
      }
    }
  });

  it("all reasons are unique", () => {
    const reasons = [
      "Replaced by new login on another device",
      "Password was changed",
      "Password was reset",
      "Token rotated",
      "Session expired due to inactivity",
      "Device revoked by user",
      "Device disabled by user",
      "Session revoked by user",
      "All other sessions revoked by user",
      "User blocked by administrator",
      "User deregistered by administrator",
      "Device revoked by administrator",
      "Device deleted by administrator",
      "Device revoked (approved request)",
      "Device deleted (approved request)",
      "User blocked (approved request)",
      "User deregistered (approved request)",
      "User deactivated by third-party",
      "Merchant user removed by third-party",
      "All sessions revoked by administrator",
      "Device sessions revoked by administrator",
    ];
    expect(new Set(reasons).size).toBe(reasons.length);
  });
});

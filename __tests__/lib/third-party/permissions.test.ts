import { describe, it, expect } from "vitest";
import {
  findPermission,
  PERMISSION_TO_APPROVAL_TYPE,
  type ThirdPartyPermission,
} from "@/lib/third-party/permissions";
import { ApprovalRequestType } from "@/lib/approval/types";

describe("findPermission", () => {
  const permissions: ThirdPartyPermission[] = [
    { key: "users:read", requiresApproval: false },
    { key: "users:create", requiresApproval: true },
    { key: "forex:update", requiresApproval: true },
  ];

  it("returns matching permission by key", () => {
    const result = findPermission(permissions, "users:read");
    expect(result).toEqual({ key: "users:read", requiresApproval: false });
  });

  it("returns null when key not present", () => {
    expect(findPermission(permissions, "merchants:create")).toBeNull();
  });

  it("wildcard *:* matches any key", () => {
    const withWildcard: ThirdPartyPermission[] = [
      { key: "*:*", requiresApproval: false },
    ];
    const result = findPermission(withWildcard, "users:delete");
    expect(result).toEqual({ key: "*:*", requiresApproval: false });
  });

  it("wildcard takes precedence over exact match", () => {
    const mixed: ThirdPartyPermission[] = [
      { key: "users:read", requiresApproval: true },
      { key: "*:*", requiresApproval: false },
    ];
    const result = findPermission(mixed, "users:read");
    expect(result).toEqual({ key: "*:*", requiresApproval: false });
  });
});

describe("PERMISSION_TO_APPROVAL_TYPE", () => {
  it("maps users:create to THIRD_PARTY_USER_CREATE", () => {
    expect(PERMISSION_TO_APPROVAL_TYPE["users:create"]).toBe(
      ApprovalRequestType.THIRD_PARTY_USER_CREATE
    );
  });

  it("maps users:delete to THIRD_PARTY_USER_DEREGISTER", () => {
    expect(PERMISSION_TO_APPROVAL_TYPE["users:delete"]).toBe(
      ApprovalRequestType.THIRD_PARTY_USER_DEREGISTER
    );
  });

  it("maps forex:update to THIRD_PARTY_FOREX_UPDATE", () => {
    expect(PERMISSION_TO_APPROVAL_TYPE["forex:update"]).toBe(
      ApprovalRequestType.THIRD_PARTY_FOREX_UPDATE
    );
  });

  it("maps all 15 write permissions", () => {
    const expectedKeys = [
      "users:create", "users:update", "users:deactivate", "users:delete", "users:reactivate", "users:reset-password",
      "merchants:create", "merchants:update", "merchants:delete",
      "merchant-users:assign", "merchant-users:remove",
      "forex:create", "forex:update", "forex:delete",
      "admin-users:create",
    ];
    expect(Object.keys(PERMISSION_TO_APPROVAL_TYPE)).toEqual(expectedKeys);
  });
});

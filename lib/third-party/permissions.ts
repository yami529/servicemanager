import { ApprovalRequestType } from "@/lib/approval/types";

export interface ThirdPartyPermission {
  key: string;
  requiresApproval: boolean;
}

export const PERMISSION_TO_APPROVAL_TYPE: Record<string, ApprovalRequestType> = {
  "users:create":              ApprovalRequestType.THIRD_PARTY_USER_CREATE,
  "users:update":              ApprovalRequestType.THIRD_PARTY_USER_UPDATE,
  "users:deactivate":          ApprovalRequestType.THIRD_PARTY_USER_BLOCK,
  "users:delete":              ApprovalRequestType.THIRD_PARTY_USER_DEREGISTER,
  "users:reactivate":          ApprovalRequestType.THIRD_PARTY_USER_REACTIVATE,
  "users:reset-password":      ApprovalRequestType.THIRD_PARTY_USER_PASSWORD_RESET,
  "merchants:create":          ApprovalRequestType.THIRD_PARTY_MERCHANT_CREATE,
  "merchants:update":          ApprovalRequestType.THIRD_PARTY_MERCHANT_UPDATE,
  "merchants:delete":          ApprovalRequestType.THIRD_PARTY_MERCHANT_DELETE,
  "merchant-users:assign":     ApprovalRequestType.THIRD_PARTY_MERCHANT_USER_ASSIGN,
  "merchant-users:remove":     ApprovalRequestType.THIRD_PARTY_MERCHANT_USER_REMOVE,
  "forex:create":              ApprovalRequestType.THIRD_PARTY_FOREX_CREATE,
  "forex:update":              ApprovalRequestType.THIRD_PARTY_FOREX_UPDATE,
  "forex:delete":              ApprovalRequestType.THIRD_PARTY_FOREX_DELETE,
  "admin-users:create":        ApprovalRequestType.THIRD_PARTY_ADMIN_USER_CREATE,
};

export function findPermission(
  permissions: (ThirdPartyPermission | string)[],
  key: string
): ThirdPartyPermission | null {
  if (!Array.isArray(permissions)) return null;

  // Check for wildcard
  const wildcard = permissions.find((p) => {
    if (typeof p === "string") return p === "*:*";
    return (p as ThirdPartyPermission)?.key === "*:*";
  });

  if (wildcard) {
    return typeof wildcard === "string"
      ? { key: wildcard, requiresApproval: false }
      : (wildcard as ThirdPartyPermission);
  }

  // Check for specific key
  const found = permissions.find((p) => {
    if (typeof p === "string") return p === key;
    return (p as ThirdPartyPermission)?.key === key;
  });

  if (!found) return null;

  return typeof found === "string"
    ? { key: found, requiresApproval: false }
    : (found as ThirdPartyPermission);
}

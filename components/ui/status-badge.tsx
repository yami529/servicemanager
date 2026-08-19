"use client";

import {
  CheckCircle,
  XCircle,
  Clock,
  AlertTriangle,
  Ban,
  Info,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

export type StatusTone = "success" | "error" | "warning" | "info" | "neutral";

const TONE_ICONS: Record<StatusTone, LucideIcon> = {
  success: CheckCircle,
  error: XCircle,
  warning: AlertTriangle,
  info: Info,
  neutral: Clock,
};

const TONE_STYLES: Record<StatusTone, string> = {
  success:
    "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400",
  error: "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400",
  warning:
    "bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-400",
  info: "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400",
  neutral: "bg-gray-100 text-foreground dark:bg-gray-800",
};

/**
 * Maps common status strings to a visual tone.
 * Covers statuses used across the admin dashboard.
 */
export const STATUS_TONE_MAP: Record<string, StatusTone> = {
  // Success
  SUCCESS: "success",
  ACTIVE: "success",
  PRIMARY: "info",
  VERIFIED: "success",
  COMPLETED: "success",
  APPROVED: "success",
  ENABLED: "success",
  PAID: "success",
  FULLY_APPROVED: "success",
  USER_LOGIN: "success",
  USER_UNLOCKED: "success",
  ACCOUNT_UNFROZEN: "success",
  TRANSACTION_COMPLETED: "success",

  // Error
  FAILED: "error",
  FAILED_CREDENTIALS: "error",
  FAILED_OTP: "error",
  FAILED_DEVICE_BLOCKED: "error",
  FAILED_DEVICE_PENDING: "error",
  REJECTED: "error",
  INACTIVE: "error",
  DISABLED: "error",
  EXPIRED: "error",
  BLOCKED: "error",
  CANCELLED: "error",
  USER_LOCKED: "error",
  TRANSACTION_FAILED: "error",
  ERROR: "error",

  // Warning / Pending
  PENDING: "warning",
  PENDING_VERIFICATION: "warning",
  PENDING_APPROVAL: "warning",

  // Info
  INFO: "info",

  // Neutral
  UNKNOWN: "neutral",
  NEUTRAL: "neutral",
  DUPLICATED: "neutral",
  LOGOUT: "neutral",
};

export function getStatusTone(status: string | null | undefined): StatusTone {
  if (!status) return "neutral";
  const normalized = status.trim().toUpperCase();
  return STATUS_TONE_MAP[normalized] || "neutral";
}

type StatusBadgeProps = {
  /** Raw status string (auto-mapped to tone) or explicit tone. */
  status: string | StatusTone;
  /** Override the displayed text. Defaults to the status value. */
  label?: string;
  /** Override the tone auto-detection. */
  tone?: StatusTone;
  /** Override the icon. */
  icon?: LucideIcon;
  /** Size variant. */
  size?: "sm" | "default";
  className?: string;
};

export function StatusBadge({
  status,
  label,
  tone: toneProp,
  icon: iconProp,
  size = "sm",
  className,
}: StatusBadgeProps) {
  const tone =
    toneProp ??
    (Object.keys(TONE_STYLES).includes(status as StatusTone)
      ? (status as StatusTone)
      : getStatusTone(status));

  const Icon = iconProp ?? TONE_ICONS[tone];
  const displayLabel = label ?? status;

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full font-medium w-fit whitespace-nowrap shrink-0",
        size === "sm" && "px-2.5 py-0.5 text-xs",
        size === "default" && "px-3 py-1 text-sm",
        TONE_STYLES[tone],
        className
      )}
    >
      <Icon
        className={cn(
          "shrink-0",
          size === "sm" ? "h-3.5 w-3.5" : "h-4 w-4"
        )}
      />
      {displayLabel}
    </span>
  );
}

export const auditLogs = {
  title: "Audit Logs",
  subtitle: "Track and monitor all system activities",
  trail: "Audit Trail",
  loading: "Loading audit logs...",
  noLogs: "No audit logs found",
  noLogsDesc: "Logs will appear here once actions are performed in the system",
  errorLoading: "Unable to load audit logs. MongoDB may be unavailable.",
  searchPlaceholder: "Search by action, user, or entity...",
  retention: "Retention",
  daysCount: "{count} days",
  stats: {
    total: "Total Logs",
    today: "Today",
    shown: "Shown",
  },
  filters: {
    eventType: "Event type",
    allEvents: "All Events",
    allStatus: "All Status",
  },
  eventTypes: {
    // Authentication
    "user.login": "Login",
    "user.logout": "Logout",
    "user.login_failed": "Login Failed",
    "user.locked": "User Blocked",
    "user.unlocked": "User Unblocked",

    // OTP
    "otp.sent": "OTP Sent",
    "otp.verified": "OTP Verified",
    "otp.failed": "OTP Failed",
    "otp.expired": "OTP Expired",

    // Passkey
    "passkey.registered": "Passkey Registered",
    "passkey.used": "Passkey Used",
    "passkey.removed": "Passkey Removed",

    // Transactions
    "transaction.initiated": "Transaction Started",
    "transaction.pending": "Transaction Pending",
    "transaction.completed": "Transaction Completed",
    "transaction.failed": "Transaction Failed",
    "transaction.reversed": "Transaction Reversed",
    "transaction.cancelled": "Transaction Cancelled",
    "transfer.internal": "Internal Transfer",
    "transfer.external": "External Transfer",
    "transfer.wallet": "Wallet Transfer",
    "airtime.purchase": "Airtime Purchase",
    "bill.payment": "Bill Payment",

    // Account
    "account.balance_viewed": "Balance Viewed",
    "account.statement_viewed": "Statement Viewed",
    "account.details_viewed": "Account Details Viewed",
    "account.linked": "Account Linked",
    "account.unlinked": "Account Unlinked",
    "account.primary_changed": "Primary Account Changed",
    "account.frozen": "Account Frozen",
    "account.unfrozen": "Account Unfrozen",

    // Beneficiary
    "beneficiary.added": "Beneficiary Added",
    "beneficiary.updated": "Beneficiary Updated",
    "beneficiary.removed": "Beneficiary Removed",

    // Profile
    "profile.updated": "Profile Updated",
    "password.changed": "Password Changed",
    "pin.changed": "PIN Changed",
    "notification.settings_changed": "Notification Settings Changed",
    "alert.settings_changed": "Alert Settings Changed",

    // Wallet
    "wallet.created": "Wallet Created",
    "wallet.topup": "Wallet Top-up",
    "wallet.withdrawal": "Wallet Withdrawal",
    "wallet.transfer": "Wallet Transfer",
    "wallet.tier_upgraded": "Wallet Tier Upgraded",

    // Scheduled Payments
    "scheduled.payment_created": "Scheduled Payment Created",
    "scheduled.payment_executed": "Scheduled Payment Executed",
    "scheduled.payment_failed": "Scheduled Payment Failed",
    "scheduled.payment_cancelled": "Scheduled Payment Cancelled",

    // Admin
    "admin.login": "Admin Login",
    "admin.logout": "Admin Logout",
    "admin.login_failed": "Admin Login Failed",
    "admin.user_created": "Admin User Created",
    "admin.user_updated": "Admin User Updated",
    "admin.user_deleted": "Admin User Deleted",
    "admin.config_changed": "Config Changed",
    "admin.registration_approved": "Registration Approved",
    "admin.registration_rejected": "Registration Rejected",
    "admin.account_frozen": "Account Frozen (Admin)",
    "admin.account_unfrozen": "Account Unfrozen (Admin)",

    // Workflow
    "workflow.started": "Workflow Started",
    "workflow.step_executed": "Workflow Step Executed",
    "workflow.completed": "Workflow Completed",
    "workflow.failed": "Workflow Failed",
    "workflow.cancelled": "Workflow Cancelled",

    // System
    "api.call": "API Call",
    "background.job_started": "Background Job Started",
    "background.job_completed": "Background Job Completed",
    "background.job_failed": "Background Job Failed",
    "system.error": "System Error",
    "system.backup_create": "Backup Created",
    "system.backup_restore": "Backup Restored",
    "system.backup_delete": "Backup Deleted",
    "system.backup_test": "Backup Tested",

    // Role
    "role.created": "Role Created",
    "role.updated": "Role Updated",
    "role.deleted": "Role Deleted",

    // Cardless Withdrawal
    "cardless_withdrawal.generated": "Cardless Withdrawal Generated",
    "cardless_withdrawal.claimed": "Cardless Withdrawal Claimed",
    "cardless_withdrawal.expired": "Cardless Withdrawal Expired",
    "cardless_withdrawal.cancelled": "Cardless Withdrawal Cancelled",

    // Approval
    "approval.requested": "Approval Requested",
    "approval.granted": "Approval Granted",
    "approval.denied": "Approval Denied",
    "approval.executed": "Approval Executed",
    "approval.cancelled": "Approval Cancelled",
    "approval.expired": "Approval Expired",

    UNKNOWN: "Unknown Event",
  },
}

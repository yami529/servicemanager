export const accounts = {
  title: "Accounts",
  subtitle: "All accounts linked to mobile banking users",
  totalCount: "({count} total)",
  searchPlaceholder: "Search by account number, holder name, type...",
  noAccounts: "No accounts found in the system.",
  overview: {
    title: "Account Overview",
    working: "Working",
    viewUser: "View Account Holder",
  },
  settings: {
    title: "Account Settings",
    primary: {
      title: "Primary Account",
      desc: "Set as the user's primary account",
      alreadyPrimary: "Primary",
      setAsPrimary: "Set Primary",
    },
    status: {
      activateDesc: "Activate mobile banking access",
      deactivateDesc: "Deactivate mobile banking access",
    },
    sync: {
      title: "Sync with T24",
      desc: "Refresh account data from core banking",
      action: "Sync",
    },
    remove: {
      title: "Remove Account",
      desc: "Remove from mobile banking access",
    },
  },
  transactions: {
    load: "Load Transactions",
    prompt: "Select a date range and click Load Transactions to view statement history.",
  },
  alerts: {
    title: "Account Alerts",
    saveSuccess: "Alert settings saved",
    saveFailed: "Failed to save alert settings",
    threshold: "Threshold",
    lowBalance: {
      title: "Low Balance",
      desc: "Alert when balance falls below threshold",
    },
    largeTransaction: {
      title: "Large Transaction",
      desc: "Alert when transaction exceeds threshold",
      debitOnly: "Debits only",
    },
    suspicious: {
      title: "Suspicious Activity",
      location: "Unusual location (>100km)",
      failedLogins: "Multiple failed logins",
      newDevice: "Transaction from new device",
    },
    paymentReminders: {
      title: "Payment Reminders",
      oneWeek: "1 week before",
      threeDays: "3 days before",
      oneDay: "1 day before",
    },
    loginNotifications: {
      title: "Login Notifications",
      every: "Every login",
      newDevice: "New device only",
      newLocation: "New location only",
    },
  },
}

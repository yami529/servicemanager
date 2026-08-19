export const approvalLevels = {
  title: "Approval Levels",
  subtitle: "Configure the number of approval levels and expiry times for various system operations.",
  columns: {
    operationType: "Operation Type",
    requiredLevels: "Required Levels",
    expiryHours: "Expiry (Hours)",
    status: "Status",
    lastUpdated: "Last Updated",
  },
  dialogs: {
    editTitle: "Edit Approval Configuration",
    editDescription: "Adjust settings for",
    requiredLevelsLabel: "Required Approval Levels",
    requiredLevelsHint: "Number of independent approvers required before the action is executed.",
    expiryHoursLabel: "Expiry Time (Hours)",
    expiryHoursHint: "How long the request remains valid for approval.",
    activeStatusLabel: "Active Status",
    activeStatusHint: "Enable or disable the maker-checker flow for this operation.",
  },
  status: {
    active: "Active",
    disabled: "Disabled",
  },
}

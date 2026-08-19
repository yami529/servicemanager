export const merchants = {
  title: "Merchants",
  description: "Manage system merchants and their KYC status",
  searchPlaceholder: "Search merchants...",
  totalMerchants: "{count} total",
  
  columns: {
    name: "Name",
    account: "Account #",
    status: "Status",
    kyc: "KYC",
    actions: "Actions",
  },
  
  status: {
    active: "Active",
    inactive: "Inactive",
    verified: "Verified",
    pending: "Pending",
  },
  
  dialogs: {
    create: {
      title: "Create Merchant",
      description: "Add a new merchant to the platform",
      submit: "Create Merchant",
    },
    edit: {
      title: "Edit Merchant",
      description: "Update merchant details",
      submit: "Save Changes",
    },
    delete: {
      title: "Delete Merchant",
      description: "This action cannot be undone. All associated data will be permanently removed.",
      submit: "Delete",
    },
  },
  
  form: {
    name: "Name *",
    description: "Description",
    paymentAccount: "Payment Account Number",
    customerNumber: "Customer Number",
    isActive: "Active",
  },
  
  pendingCreations: {
    title: "Pending Merchant Creations",
    description: "These merchant creations are awaiting approval before they are created.",
  },
  
  messages: {
    nameRequired: "Name is required",
  },
};

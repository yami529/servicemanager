export const adminUsers = {
  title: "Admin Web Users",
  subtitle: "Manage administrator accounts for the FDH Bank Admin Panel",
  searchPlaceholder: "Search admin users...",
  actions: {
    addAdminUser: "Add Admin User",
    createUser: "Create User",
    saveRole: "Save Role",
    assignRole: "Assign Role",
  },
  columns: {
    identifier: "Identifier",
    email: "Email",
    name: "Name",
    status: "Status",
    createdAt: "Created At",
  },
  dialogs: {
    addUser: {
      title: "Add Admin User",
      description: "A secure setup link will be sent to the user's email. They will set their own password.",
      nameLabel: "Full Name",
      emailLabel: "Email Address",
      roleLabel: "Role",
      superAdminOption: "Super Admin",
      roleHint: "Leave as \"Super Admin\" for full system access",
      noteTitle: "Note:",
      noteBody: "The user will receive a setup link via email to create their own password. The link expires in 48 hours.",
    },
    assignRole: {
      title: "Assign Role",
      description: "Change the role for",
      roleLabel: "Role",
      selectRolePlaceholder: "Select a role",
      currentRole: "Current role:",
    },
    resetPassword: {
      title: "Reset Password",
      description: "Are you sure you want to reset the password for",
      note: "A secure reset link will be sent to their email address. The link will expire in 24 hours.",
    },
  },
}

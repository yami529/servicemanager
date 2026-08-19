export const adminTypeDefs = `#graphql
  type AdminWebUser {
    id: ID!
    email: String!
    name: String
    isActive: Boolean!
    roleId: Int
    role: Role
    createdAt: String!
    updatedAt: String!
    approvalLock: EntityLock
    branches: [BranchLocation!]!
    lockedAt: String
    failedLoginAttempts: Int!
    hasPassword: Boolean!
  }

  type Role {
    id: ID!
    name: String!
    description: String
    isSystem: Boolean!
    isActive: Boolean!
    permissions: [Permission!]!
    enabledDashboardWidgets: [String!]!
    createdAt: String!
    updatedAt: String!
    approvalLock: EntityLock
  }

  type Permission {
    id: ID!
    resource: String!
    action: String!
    description: String
  }

  type PermissionCheck {
    allowed: Boolean!
    roleName: String
    isSuperAdmin: Boolean!
  }

  input CreateRoleInput {
    name: String!
    description: String
    permissionIds: [Int!]!
    enabledDashboardWidgets: [String!]
  }

  input UpdateRoleInput {
    name: String
    description: String
    isActive: Boolean
    permissionIds: [Int!]
    enabledDashboardWidgets: [String!]
  }

  input AdminWebCreateUserInput {
    email: String!
    name: String!
    roleId: Int!
  }

  input AdminWebUpdateUserInput {
    name: String
    roleId: Int
    isActive: Boolean
  }

  type AdminWebCreateUserResult {
    success: Boolean!
    message: String
    emailSent: Boolean
    user: AdminWebUser
  }

  type AdminWebPasswordLinkResult {
    success: Boolean!
    message: String
    emailSent: Boolean
  }

  input AdminWebLoginInput {
    email: String!
    password: String!
  }

  type AdminWebLoginResult {
    success: Boolean!
    user: AdminWebUser
    token: String
    message: String
    passwordExpired: Boolean
  }

  input AdminWebPasswordResetRequestInput {
    email: String!
  }

  input AdminWebPasswordResetInput {
    token: String!
    newPassword: String!
  }

  type AdminUsersResult {
    data: [AdminWebUser!]!
    pagination: Pagination!
  }

  extend type Query {
    adminWebUsers(page: Int, pageSize: Int, search: String): AdminUsersResult! @auth(type: ADMIN, resource: "admin_users", action: "read")
    roles: [Role!]! @auth(type: ADMIN, resource: "roles", action: "read")
    role(id: ID!): Role @auth(type: ADMIN, resource: "roles", action: "read")
    permissions: [Permission!]! @auth(type: ADMIN, resource: "roles", action: "read")
    checkPermission(resource: String!, action: String!): PermissionCheck! @auth(type: ADMIN)
    myPermissions: [Permission!]! @auth(type: ADMIN)
    myDashboardWidgets: [String!]! @auth(type: ADMIN)
  }

  extend type Mutation {
    adminWebLogin(input: AdminWebLoginInput!): AdminWebLoginResult! @auth(type: PUBLIC)
    adminWebCreateUser(input: AdminWebCreateUserInput!): AdminWebCreateUserResult! @auth(type: ADMIN, resource: "admin_users", action: "create")
    createRole(input: CreateRoleInput!): Role! @auth(type: ADMIN, resource: "roles", action: "create")
    updateRole(id: ID!, input: UpdateRoleInput!): Role! @auth(type: ADMIN, resource: "roles", action: "update")
    deleteRole(id: ID!): Boolean! @auth(type: ADMIN, resource: "roles", action: "delete")
    adminWebUpdateUser(id: ID!, input: AdminWebUpdateUserInput!): AdminWebUser! @auth(type: ADMIN, resource: "admin_users", action: "update")
    adminWebSendPasswordResetLink(userId: ID!): AdminWebPasswordLinkResult! @auth(type: ADMIN, resource: "admin_users", action: "update")
    setAdminUserBranches(userId: ID!, branchIds: [ID!]!): AdminWebUser! @auth(type: ADMIN, resource: "system_config", action: "update")
    adminWebRequestPasswordReset(input: AdminWebPasswordResetRequestInput!): Boolean! @auth(type: PUBLIC)
    adminWebResetPassword(input: AdminWebPasswordResetInput!): Boolean! @auth(type: PUBLIC)
    adminWebUnlockUser(id: ID!): AdminWebUser! @auth(type: ADMIN, resource: "admin_users", action: "update")
  }
`;

export interface HeaderDefinition {
  name: string;
  value: string;
  required: boolean;
  description: string;
}

export interface BodyFieldDefinition {
  name: string;
  type: string;
  required: boolean;
  description: string;
}

export interface ParamDefinition {
  name: string;
  type: string;
  required: boolean;
  description: string;
}

export interface ResponseDefinition {
  name: string;
  status: number;
  body: object;
}

export interface EndpointDefinition {
  permission: string;
  method: string;
  path: string;
  description: string;
  headers: HeaderDefinition[];
  body?: BodyFieldDefinition[];
  params?: ParamDefinition[];
  responses: ResponseDefinition[];
}

export const THIRD_PARTY_ENDPOINTS: EndpointDefinition[] = [
  {
    permission: "registrations:create",
    method: "POST",
    path: "/api/registrations",
    description: "Create a new registration request",
    headers: [
      {
        name: "Authorization",
        value: "Bearer <token>",
        required: true,
        description: "JWT Bearer token",
      },
      {
        name: "Content-Type",
        value: "application/json",
        required: true,
        description: "Request body format",
      },
    ],
    body: [
      { name: "phone", type: "string", required: true, description: "Primary phone number (MobileUser.phoneNumber)" },
      { name: "customerNumber", type: "string", required: true, description: "Unique customer number" },
      { name: "secondaryPhone", type: "string", required: false, description: "Secondary/OTP phone (MobileUserProfile.secondaryPhone)" },
      { name: "emailAddress", type: "string", required: false, description: "Email address" },
      { name: "firstName", type: "string", required: false, description: "First name" },
      { name: "lastName", type: "string", required: false, description: "Last name" },
      { name: "profileType", type: "string", required: false, description: "Profile type" },
      { name: "company", type: "string", required: false, description: "Branch code alias; resolves to MobileUser.registeredAtBranchId" },
      { name: "branchCode", type: "string", required: false, description: "Branch code" },
      { name: "createdBy", type: "string", required: false, description: "Creator identifier" },
      { name: "authorisedBy", type: "string", required: false, description: "Authoriser identifier" },
    ],
    responses: [
      {
        name: "Created",
        status: 201,
        body: {
          success: true,
          data: { id: 1, phone: "+265999000111", secondaryPhone: "+265999000222", customerNumber: "C001", status: "PENDING" },
          message: "Registration request created and processing started",
        },
      },
      {
        name: "Pending Approval",
        status: 202,
        body: { success: true, status: "pending_approval", approvalId: "abc123", message: "Operation submitted for approval" },
      },
      {
        name: "Bad Request",
        status: 400,
        body: { success: false, error: "phone and customerNumber are required", message: "phone and customerNumber are required" },
      },
      {
        name: "Conflict",
        status: 409,
        body: { success: false, error: "Duplicate registration request", message: "A pending registration already exists for this customer", existingRequest: { id: 1, createdAt: "2024-01-01T00:00:00Z", status: "PENDING" } },
      },
      {
        name: "Internal Server Error",
        status: 500,
        body: { error: "Failed to create registration request" },
      },
    ],
  },
  {
    permission: "registrations:read",
    method: "GET",
    path: "/api/registrations/status",
    description: "Check registration request status by customerNumber or phoneNumber",
    headers: [
      {
        name: "Authorization",
        value: "Bearer <token>",
        required: true,
        description: "JWT Bearer token",
      },
    ],
    params: [
      { name: "customerNumber", type: "string", required: false, description: "Customer number (required if phoneNumber not provided)" },
      { name: "phoneNumber", type: "string", required: false, description: "Phone number (required if customerNumber not provided)" },
    ],
    responses: [
      {
        name: "Success",
        status: 200,
        body: {
          success: true,
          data: {
            registrationId: 1,
            status: "COMPLETED",
            customerNumber: "C001",
            phoneNumber: "+265999000111",
            createdAt: "2024-01-01T00:00:00Z",
            processedAt: "2024-01-01T00:01:00Z",
          },
          message: "Registration completed successfully",
        },
      },
      {
        name: "Bad Request",
        status: 400,
        body: { success: false, error: "Either customerNumber or phoneNumber is required" },
      },
      {
        name: "Not Found",
        status: 404,
        body: { success: false, error: "No registration request found", message: "No registration request found for the provided criteria" },
      },
      {
        name: "Internal Server Error",
        status: 500,
        body: { success: false, error: "Failed to check registration status", message: "An internal error occurred while checking the registration status" },
      },
    ],
  },
  {
    permission: "registrations:list",
    method: "GET",
    path: "/api/registrations",
    description: "List registration requests with filters and pagination",
    headers: [
      {
        name: "Authorization",
        value: "Bearer <token>",
        required: true,
        description: "JWT Bearer token",
      },
    ],
    params: [
      { name: "status", type: "string", required: false, description: "Filter by status (PENDING, COMPLETED, FAILED, etc.)" },
      { name: "customerNumber", type: "string", required: false, description: "Filter by customer number" },
      { name: "phoneNumber", type: "string", required: false, description: "Filter by phone number" },
      { name: "sourceIp", type: "string", required: false, description: "Filter by source IP" },
      { name: "page", type: "integer", required: false, description: "Page number (default: 1)" },
      { name: "pageSize", type: "integer", required: false, description: "Items per page (default: 20)" },
    ],
    responses: [
      {
        name: "Success",
        status: 200,
        body: {
          success: true,
          data: [],
          pagination: { page: 1, pageSize: 20, total: 0, totalPages: 0 },
        },
      },
      {
        name: "Internal Server Error",
        status: 500,
        body: { error: "Failed to fetch registrations" },
      },
    ],
  },
  {
    permission: "users:create",
    method: "POST",
    path: "/api/users",
    description: "Create a new user (via registration request)",
    headers: [
      {
        name: "Authorization",
        value: "Bearer <token>",
        required: true,
        description: "JWT Bearer token",
      },
      {
        name: "Content-Type",
        value: "application/json",
        required: true,
        description: "Request body format",
      },
    ],
    body: [
      { name: "phone", type: "string", required: true, description: "Primary phone number (MobileUser.phoneNumber)" },
      { name: "customerNumber", type: "string", required: true, description: "Unique customer number" },
      { name: "secondaryPhone", type: "string", required: false, description: "Secondary/OTP phone (MobileUserProfile.secondaryPhone)" },
      { name: "emailAddress", type: "string", required: false, description: "Email address" },
      { name: "firstName", type: "string", required: false, description: "First name" },
      { name: "lastName", type: "string", required: false, description: "Last name" },
      { name: "profileType", type: "string", required: false, description: "Profile type" },
      { name: "company", type: "string", required: false, description: "Branch code alias; resolves to MobileUser.registeredAtBranchId" },
      { name: "branchCode", type: "string", required: false, description: "Branch code" },
      { name: "createdBy", type: "string", required: false, description: "Creator identifier" },
      { name: "authorisedBy", type: "string", required: false, description: "Authoriser identifier" },
    ],
    responses: [
      {
        name: "Created",
        status: 201,
        body: {
          success: true,
          data: { id: 1, customerNumber: "C001", phone: "+265999000111", secondaryPhone: "+265999000222", status: "PENDING" },
          message: "Registration request created and processing started",
        },
      },
      {
        name: "Pending Approval",
        status: 202,
        body: { success: true, status: "pending_approval", approvalId: "abc123", message: "Operation submitted for approval" },
      },
      {
        name: "Bad Request",
        status: 400,
        body: { success: false, error: "Validation failed", message: "phone and customerNumber are required" },
      },
      {
        name: "Conflict",
        status: 409,
        body: { success: false, error: "Duplicate registration", message: "A pending registration already exists for this customer" },
      },
      {
        name: "Internal Server Error",
        status: 500,
        body: { success: false, error: "Internal server error", message: "Failed to create registration" },
      },
    ],
  },
  {
    permission: "users:read",
    method: "GET",
    path: "/api/users/{customerNumber}",
    description: "Get user details by customer number",
    headers: [
      {
        name: "Authorization",
        value: "Bearer <token>",
        required: true,
        description: "JWT Bearer token",
      },
    ],
    params: [
      { name: "customerNumber", type: "string", required: true, description: "Customer number (path parameter)" },
    ],
    responses: [
      {
        name: "Success",
        status: 200,
        body: {
          success: true,
          data: {
            id: 1,
            customerNumber: "C001",
            username: "user001",
            phoneNumber: "+265****0111",
            context: "CONSUMER",
            isActive: true,
            isBlocked: false,
            blockReason: null,
            isDeregistered: false,
            deregisteredAt: null,
            profile: { firstName: "John", lastName: "Doe", email: "john@example.com", secondaryPhone: "+265****0222" },
            accounts: [],
            createdAt: "2024-01-01T00:00:00Z",
            updatedAt: "2024-01-01T00:00:00Z",
          },
        },
      },
      {
        name: "Not Found",
        status: 404,
        body: { success: false, error: "Not found", message: "User not found" },
      },
      {
        name: "Internal Server Error",
        status: 500,
        body: { success: false, error: "Internal server error", message: "Failed to retrieve user" },
      },
    ],
  },
  {
    permission: "users:update",
    method: "PATCH",
    path: "/api/users/{customerNumber}",
    description: "Update user details",
    headers: [
      {
        name: "Authorization",
        value: "Bearer <token>",
        required: true,
        description: "JWT Bearer token",
      },
      {
        name: "Content-Type",
        value: "application/json",
        required: true,
        description: "Request body format",
      },
    ],
    params: [
      { name: "customerNumber", type: "string", required: true, description: "Customer number (path parameter)" },
    ],
    body: [
      { name: "firstName", type: "string", required: false, description: "First name" },
      { name: "lastName", type: "string", required: false, description: "Last name" },
      { name: "email", type: "string", required: false, description: "Email address" },
      { name: "phone", type: "string", required: false, description: "Primary phone number (MobileUser.phoneNumber)" },
      { name: "secondaryPhone", type: "string", required: false, description: "Secondary/OTP phone (MobileUserProfile.secondaryPhone)" },
    ],
    responses: [
      {
        name: "Success",
        status: 200,
        body: {
          success: true,
          data: { id: 1, customerNumber: "C001", phone: "+265****0111", secondaryPhone: "+265****0222" },
          message: "User updated successfully",
        },
      },
      {
        name: "Pending Approval",
        status: 202,
        body: { success: true, status: "pending_approval", approvalId: "abc123", message: "Operation submitted for approval" },
      },
      {
        name: "Not Found",
        status: 404,
        body: { success: false, error: "Not found", message: "User not found" },
      },
      {
        name: "Internal Server Error",
        status: 500,
        body: { success: false, error: "Internal server error", message: "Failed to update user" },
      },
    ],
  },
  {
    permission: "users:deactivate",
    method: "POST",
    path: "/api/users/{customerNumber}/deactivate",
    description: "Block a user account (sets isBlocked: true, isActive: false, revokes active sessions). Use DELETE /api/users/{customerNumber} to deregister.",
    headers: [
      {
        name: "Authorization",
        value: "Bearer <token>",
        required: true,
        description: "JWT Bearer token",
      },
      {
        name: "Content-Type",
        value: "application/json",
        required: true,
        description: "Request body format",
      },
    ],
    params: [
      { name: "customerNumber", type: "string", required: true, description: "Customer number (path parameter)" },
    ],
    body: [
      { name: "blockReason", type: "string", required: false, description: "Optional reason for blocking the user" },
    ],
    responses: [
      {
        name: "Success",
        status: 200,
        body: { success: true, message: "1 user(s) blocked successfully", blockedCount: 1 },
      },
      {
        name: "Pending Approval",
        status: 202,
        body: { success: true, status: "pending_approval", approvalId: "abc123", message: "Operation submitted for approval" },
      },
      {
        name: "Not Found",
        status: 404,
        body: { success: false, error: "Not found", message: "No users found for this customer number" },
      },
      {
        name: "Conflict",
        status: 409,
        body: { success: false, error: "Conflict", message: "All users are already blocked" },
      },
      {
        name: "Internal Server Error",
        status: 500,
        body: { success: false, error: "Internal server error", message: "Failed to block users" },
      },
    ],
  },
  {
    permission: "users:reactivate",
    method: "POST",
    path: "/api/users/{customerNumber}/reactivate",
    description: "Reactivate a blocked user and send new login credentials via SMS/email",
    headers: [
      {
        name: "Authorization",
        value: "Bearer <token>",
        required: true,
        description: "JWT Bearer token",
      },
    ],
    params: [
      { name: "customerNumber", type: "string", required: true, description: "Customer number (path parameter)" },
    ],
    responses: [
      {
        name: "Success",
        status: 200,
        body: { success: true, data: { userIds: [1] }, message: "1 user(s) reactivated successfully", reactivatedCount: 1 },
      },
      {
        name: "Pending Approval",
        status: 202,
        body: { success: true, status: "pending_approval", approvalId: "abc123", message: "Operation submitted for approval" },
      },
      {
        name: "Not Found",
        status: 404,
        body: { success: false, error: "Not found", message: "User not found" },
      },
      {
        name: "Conflict",
        status: 409,
        body: { success: false, error: "Conflict", message: "No deregistered users found for this customer number" },
      },
      {
        name: "Internal Server Error",
        status: 500,
        body: { success: false, error: "Internal server error", message: "Failed to reactivate user" },
      },
    ],
  },
  {
    permission: "users:reset-password",
    method: "POST",
    path: "/api/users/{customerNumber}/reset-password",
    description: "Reset a user's password and optionally their memorable word. Sends temporary password via SMS/email.",
    headers: [
      {
        name: "Authorization",
        value: "Bearer <token>",
        required: true,
        description: "JWT Bearer token",
      },
      {
        name: "Content-Type",
        value: "application/json",
        required: true,
        description: "Request body format",
      },
    ],
    params: [
      { name: "customerNumber", type: "string", required: true, description: "Customer number (path parameter)" },
    ],
    body: [
      { name: "resetMemorableWord", type: "boolean", required: false, description: "Also reset the user's memorable word (memo word)" },
    ],
    responses: [
      {
        name: "Success",
        status: 200,
        body: { success: true, resetCount: 1, resetMemorableWord: false, message: "1 user(s) password reset successfully" },
      },
      {
        name: "Pending Approval",
        status: 202,
        body: { success: true, status: "pending_approval", approvalId: "abc123", message: "Operation submitted for approval" },
      },
      {
        name: "Not Found",
        status: 404,
        body: { success: false, error: "Not found", message: "No users found for this customer number" },
      },
      {
        name: "Conflict",
        status: 409,
        body: { success: false, error: "Conflict", message: "All users are deregistered" },
      },
      {
        name: "Internal Server Error",
        status: 500,
        body: { success: false, error: "Internal server error", message: "Failed to reset user passwords" },
      },
    ],
  },
  {
    permission: "users:delete",
    method: "DELETE",
    path: "/api/users/{customerNumber}",
    description: "Deregister a user permanently",
    headers: [
      {
        name: "Authorization",
        value: "Bearer <token>",
        required: true,
        description: "JWT Bearer token",
      },
    ],
    params: [
      { name: "customerNumber", type: "string", required: true, description: "Customer number (path parameter)" },
    ],
    responses: [
      {
        name: "Success",
        status: 200,
        body: { success: true, data: null, message: "User deregistered successfully" },
      },
      {
        name: "Pending Approval",
        status: 202,
        body: { success: true, status: "pending_approval", approvalId: "abc123", message: "Operation submitted for approval" },
      },
      {
        name: "Not Found",
        status: 404,
        body: { success: false, error: "Not found", message: "User not found" },
      },
      {
        name: "Internal Server Error",
        status: 500,
        body: { success: false, error: "Internal server error", message: "Failed to deregister user" },
      },
    ],
  },
  {
    permission: "merchants:create",
    method: "POST",
    path: "/api/merchants",
    description: "Create a new merchant",
    headers: [
      {
        name: "Authorization",
        value: "Bearer <token>",
        required: true,
        description: "JWT Bearer token",
      },
      {
        name: "Content-Type",
        value: "application/json",
        required: true,
        description: "Request body format",
      },
    ],
    body: [
      { name: "name", type: "string", required: true, description: "Merchant name" },
      { name: "description", type: "string", required: false, description: "Merchant description" },
      { name: "paymentAccountNumber", type: "string", required: false, description: "Payment account number" },
      { name: "customerNumber", type: "string", required: true, description: "Associated customer number (required)" },
      { name: "isActive", type: "boolean", required: false, description: "Active status" },
    ],
    responses: [
      {
        name: "Created",
        status: 201,
        body: { success: true, data: { id: "merchant-1", name: "Acme Corp", customerNumber: "C001" }, message: "Merchant created successfully" },
      },
      {
        name: "Pending Approval",
        status: 202,
        body: { success: true, status: "pending_approval", approvalId: "abc123", message: "Operation submitted for approval" },
      },
      {
        name: "Bad Request",
        status: 400,
        body: { success: false, error: "Validation failed", message: "name and customerNumber are required" },
      },
      {
        name: "Internal Server Error",
        status: 500,
        body: { success: false, error: "Internal server error", message: "Failed to create merchant" },
      },
    ],
  },
  {
    permission: "merchants:read",
    method: "GET",
    path: "/api/merchants/{customerNumber}",
    description: "Get merchant details by customerNumber",
    headers: [
      {
        name: "Authorization",
        value: "Bearer <token>",
        required: true,
        description: "JWT Bearer token",
      },
    ],
    params: [
      { name: "customerNumber", type: "string", required: true, description: "Merchant customerNumber (path parameter)" },
    ],
    responses: [
      {
        name: "Success",
        status: 200,
        body: { success: true, data: { id: "merchant-1", name: "Acme Corp", accounts: [], users: [] } },
      },
      {
        name: "Not Found",
        status: 404,
        body: { success: false, error: "Not found", message: "Merchant not found" },
      },
      {
        name: "Internal Server Error",
        status: 500,
        body: { success: false, error: "Internal server error", message: "Failed to retrieve merchant" },
      },
    ],
  },
  {
    permission: "merchants:update",
    method: "PATCH",
    path: "/api/merchants/{customerNumber}",
    description: "Update merchant details by customerNumber",
    headers: [
      {
        name: "Authorization",
        value: "Bearer <token>",
        required: true,
        description: "JWT Bearer token",
      },
      {
        name: "Content-Type",
        value: "application/json",
        required: true,
        description: "Request body format",
      },
    ],
    params: [
      { name: "customerNumber", type: "string", required: true, description: "Merchant customerNumber (path parameter)" },
    ],
    body: [
      { name: "name", type: "string", required: false, description: "Merchant name" },
      { name: "description", type: "string", required: false, description: "Merchant description" },
      { name: "paymentAccountNumber", type: "string", required: false, description: "Payment account number" },
      { name: "isActive", type: "boolean", required: false, description: "Active status" },
    ],
    responses: [
      {
        name: "Success",
        status: 200,
        body: { success: true, data: { id: "merchant-1", name: "Acme Corp Updated" }, message: "Merchant updated successfully" },
      },
      {
        name: "Pending Approval",
        status: 202,
        body: { success: true, status: "pending_approval", approvalId: "abc123", message: "Operation submitted for approval" },
      },
      {
        name: "Not Found",
        status: 404,
        body: { success: false, error: "Not found", message: "Merchant not found" },
      },
      {
        name: "Internal Server Error",
        status: 500,
        body: { success: false, error: "Internal server error", message: "Failed to update merchant" },
      },
    ],
  },
  {
    permission: "merchants:delete",
    method: "DELETE",
    path: "/api/merchants/{customerNumber}",
    description: "Deactivate a merchant by customerNumber",
    headers: [
      {
        name: "Authorization",
        value: "Bearer <token>",
        required: true,
        description: "JWT Bearer token",
      },
    ],
    params: [
      { name: "customerNumber", type: "string", required: true, description: "Merchant customerNumber (path parameter)" },
    ],
    responses: [
      {
        name: "Success",
        status: 200,
        body: { success: true, message: "Merchant deactivated successfully" },
      },
      {
        name: "Pending Approval",
        status: 202,
        body: { success: true, status: "pending_approval", approvalId: "abc123", message: "Operation submitted for approval" },
      },
      {
        name: "Not Found",
        status: 404,
        body: { success: false, error: "Not found", message: "Merchant not found" },
      },
      {
        name: "Internal Server Error",
        status: 500,
        body: { success: false, error: "Internal server error", message: "Failed to deactivate merchant" },
      },
    ],
  },
  {
    permission: "merchant-users:assign",
    method: "POST",
    path: "/api/merchants/{customerNumber}/users",
    description: "Create a user linked to a merchant. customer_number must match the merchant's customerNumber.",
    headers: [
      {
        name: "Authorization",
        value: "Bearer <token>",
        required: true,
        description: "JWT Bearer token",
      },
      {
        name: "Content-Type",
        value: "application/json",
        required: true,
        description: "Request body format",
      },
    ],
    params: [
      { name: "customerNumber", type: "string", required: true, description: "Merchant customerNumber (path parameter)" },
    ],
    body: [
      { name: "phoneNumber", type: "string", required: true, description: "User phone number" },
      { name: "customerNumber", type: "string", required: true, description: "Customer number (must match merchant)" },
      { name: "emailAddress", type: "string", required: false, description: "Email address" },
      { name: "firstName", type: "string", required: false, description: "First name" },
      { name: "lastName", type: "string", required: false, description: "Last name" },
      { name: "profileType", type: "string", required: false, description: "Profile type" },
      { name: "company", type: "string", required: false, description: "Branch code alias; resolves to MobileUser.registeredAtBranchId" },
      { name: "branchCode", type: "string", required: false, description: "Branch code" },
      { name: "createdBy", type: "string", required: false, description: "Creator identifier" },
      { name: "authorisedBy", type: "string", required: false, description: "Authoriser identifier" },
    ],
    responses: [
      {
        name: "Created",
        status: 201,
        body: { success: true, data: { id: 1, customerNumber: "C001", phoneNumber: "+265****0111", status: "PENDING" }, message: "Merchant user registration created and processing started" },
      },
      {
        name: "Pending Approval",
        status: 202,
        body: { success: true, status: "pending_approval", approvalId: "abc123", message: "Operation submitted for approval" },
      },
      {
        name: "Bad Request",
        status: 400,
        body: { success: false, error: "Validation failed", message: "phoneNumber and customerNumber are required" },
      },
      {
        name: "Not Found",
        status: 404,
        body: { success: false, error: "Not found", message: "Merchant not found" },
      },
      {
        name: "Internal Server Error",
        status: 500,
        body: { success: false, error: "Internal server error", message: "Failed to assign merchant user" },
      },
    ],
  },
  {
    permission: "merchant-users:remove",
    method: "DELETE",
    path: "/api/merchants/{customerNumber}/users/{userCustomerNumber}",
    description: "Deregister a merchant user. userCustomerNumber must match the merchant's customerNumber.",
    headers: [
      {
        name: "Authorization",
        value: "Bearer <token>",
        required: true,
        description: "JWT Bearer token",
      },
    ],
    params: [
      { name: "customerNumber", type: "string", required: true, description: "Merchant customerNumber (path parameter)" },
      { name: "userCustomerNumber", type: "string", required: true, description: "Customer number of the user to deregister (path parameter)" },
    ],
    responses: [
      {
        name: "Success",
        status: 200,
        body: { success: true, message: "Merchant user deregistered successfully" },
      },
      {
        name: "Pending Approval",
        status: 202,
        body: { success: true, status: "pending_approval", approvalId: "abc123", message: "Operation submitted for approval" },
      },
      {
        name: "Not Found",
        status: 404,
        body: { success: false, error: "Not found", message: "Merchant or user not found" },
      },
      {
        name: "Internal Server Error",
        status: 500,
        body: { success: false, error: "Internal server error", message: "Failed to remove merchant user" },
      },
    ],
  },
  {
    permission: "forex:read",
    method: "GET",
    path: "/api/forex",
    description: "Get all active exchange rates",
    headers: [
      {
        name: "Authorization",
        value: "Bearer <token>",
        required: true,
        description: "JWT Bearer token",
      },
    ],
    responses: [
      {
        name: "Success",
        status: 200,
        body: { success: true, data: [{ currency: "USD", name: "US Dollar", buying: 800, selling: 820 }] },
      },
      {
        name: "Internal Server Error",
        status: 500,
        body: { success: false, error: "Internal server error", message: "Failed to retrieve exchange rates" },
      },
    ],
  },
  {
    permission: "forex:create",
    method: "POST",
    path: "/api/forex",
    description: "Create a new exchange rate",
    headers: [
      {
        name: "Authorization",
        value: "Bearer <token>",
        required: true,
        description: "JWT Bearer token",
      },
      {
        name: "Content-Type",
        value: "application/json",
        required: true,
        description: "Request body format",
      },
    ],
    body: [
      { name: "currency", type: "string", required: true, description: "Currency code (e.g. USD)" },
      { name: "name", type: "string", required: true, description: "Currency name" },
      { name: "buying", type: "number", required: true, description: "Buying rate" },
      { name: "selling", type: "number", required: true, description: "Selling rate" },
      { name: "smallNoteBuying", type: "number", required: true, description: "Small note buying rate" },
      { name: "smallNoteSelling", type: "number", required: true, description: "Small note selling rate" },
      { name: "effectiveDate", type: "string", required: false, description: "Effective date (ISO 8601)" },
    ],
    responses: [
      {
        name: "Created",
        status: 201,
        body: { success: true, data: { currency: "USD", name: "US Dollar", buying: 800, selling: 820 }, message: "Exchange rate created successfully" },
      },
      {
        name: "Pending Approval",
        status: 202,
        body: { success: true, status: "pending_approval", approvalId: "abc123", message: "Operation submitted for approval" },
      },
      {
        name: "Bad Request",
        status: 400,
        body: { success: false, error: "Validation failed", message: "Missing required fields: currency, name" },
      },
      {
        name: "Internal Server Error",
        status: 500,
        body: { success: false, error: "Internal server error", message: "Failed to create exchange rate" },
      },
    ],
  },
  {
    permission: "forex:update",
    method: "PATCH",
    path: "/api/forex/{currency}",
    description: "Update an exchange rate",
    headers: [
      {
        name: "Authorization",
        value: "Bearer <token>",
        required: true,
        description: "JWT Bearer token",
      },
      {
        name: "Content-Type",
        value: "application/json",
        required: true,
        description: "Request body format",
      },
    ],
    params: [
      { name: "currency", type: "string", required: true, description: "Currency code (path parameter)" },
    ],
    body: [
      { name: "buying", type: "number", required: false, description: "Buying rate" },
      { name: "selling", type: "number", required: false, description: "Selling rate" },
      { name: "smallNoteBuying", type: "number", required: false, description: "Small note buying rate" },
      { name: "smallNoteSelling", type: "number", required: false, description: "Small note selling rate" },
      { name: "effectiveDate", type: "string", required: false, description: "Effective date (ISO 8601)" },
      { name: "isActive", type: "boolean", required: false, description: "Active status" },
    ],
    responses: [
      {
        name: "Success",
        status: 200,
        body: { success: true, data: { currency: "USD", buying: 810, selling: 830 }, message: "Exchange rate updated successfully" },
      },
      {
        name: "Pending Approval",
        status: 202,
        body: { success: true, status: "pending_approval", approvalId: "abc123", message: "Operation submitted for approval" },
      },
      {
        name: "Not Found",
        status: 404,
        body: { success: false, error: "Not found", message: "Exchange rate not found" },
      },
      {
        name: "Internal Server Error",
        status: 500,
        body: { success: false, error: "Internal server error", message: "Failed to update exchange rate" },
      },
    ],
  },
  {
    permission: "forex:delete",
    method: "DELETE",
    path: "/api/forex/{currency}",
    description: "Deactivate an exchange rate",
    headers: [
      {
        name: "Authorization",
        value: "Bearer <token>",
        required: true,
        description: "JWT Bearer token",
      },
    ],
    params: [
      { name: "currency", type: "string", required: true, description: "Currency code (path parameter)" },
    ],
    responses: [
      {
        name: "Success",
        status: 200,
        body: { success: true, message: "Exchange rate deleted successfully" },
      },
      {
        name: "Pending Approval",
        status: 202,
        body: { success: true, status: "pending_approval", approvalId: "abc123", message: "Operation submitted for approval" },
      },
      {
        name: "Not Found",
        status: 404,
        body: { success: false, error: "Not found", message: "Exchange rate not found" },
      },
      {
        name: "Internal Server Error",
        status: 500,
        body: { success: false, error: "Internal server error", message: "Failed to delete exchange rate" },
      },
    ],
  },
  {
    permission: "admin-users:create",
    method: "POST",
    path: "/api/admin-users",
    description: "Create a new admin user",
    headers: [
      {
        name: "Authorization",
        value: "Bearer <token>",
        required: true,
        description: "JWT Bearer token",
      },
      {
        name: "Content-Type",
        value: "application/json",
        required: true,
        description: "Request body format",
      },
    ],
    body: [
      { name: "email", type: "string", required: true, description: "Admin email address" },
      { name: "name", type: "string", required: true, description: "Admin name" },
      { name: "roleId", type: "integer", required: true, description: "Role ID" },
    ],
    responses: [
      {
        name: "Created",
        status: 201,
        body: { success: true, data: { id: 1, email: "admin@example.com", name: "Admin" }, message: "Admin user created" },
      },
      {
        name: "Pending Approval",
        status: 202,
        body: { success: true, status: "pending_approval", approvalId: "abc123", message: "Operation submitted for approval" },
      },
      {
        name: "Bad Request",
        status: 400,
        body: { success: false, error: "Validation failed", message: "email, name, and roleId are required" },
      },
      {
        name: "Conflict",
        status: 409,
        body: { success: false, error: "Duplicate user", message: "An admin user with this email already exists" },
      },
      {
        name: "Internal Server Error",
        status: 500,
        body: { success: false, error: "Internal server error", message: "Failed to create admin user" },
      },
    ],
  },
];

/**
 * Filter endpoints by permission keys.
 * Supports wildcard "*:*" to return all endpoints.
 */
export function getEndpointsForPermissions(permissions: string[]): EndpointDefinition[] {
  if (permissions.includes("*:*")) {
    return THIRD_PARTY_ENDPOINTS;
  }
  return THIRD_PARTY_ENDPOINTS.filter((endpoint) => permissions.includes(endpoint.permission));
}

/**
 * Generate a Postman v2.1 collection from endpoint definitions.
 */
export function generatePostmanCollection(
  clientName: string,
  endpoints: EndpointDefinition[]
): object {
  const host = "{{baseUrl}}";

  const items = endpoints.map((endpoint) => {
    // Build URL object for Postman
    const pathSegments = endpoint.path.split("/").filter(Boolean);
    const urlPath = pathSegments.map((segment) => {
      if (segment.startsWith("{") && segment.endsWith("}")) {
        return {
          key: segment.slice(1, -1),
          value: segment,
          description: endpoint.params?.find((p) => p.name === segment.slice(1, -1))?.description || "",
        };
      }
      return segment;
    });

    const url: any = {
      raw: `${host}${endpoint.path}`,
      host: [host],
      path: urlPath,
    };

    // Add query params if any
    if (endpoint.params) {
      const queryParams = endpoint.params.filter((p) =>
        endpoint.path.includes("?") || !endpoint.path.includes(`{${p.name}}`)
      );
      // For this API, params that are not in the path are query params
      const nonPathParams = endpoint.params.filter((p) => !endpoint.path.includes(`{${p.name}}`));
      if (nonPathParams.length > 0) {
        url.query = nonPathParams.map((p) => ({
          key: p.name,
          value: "",
          description: p.description,
          disabled: !p.required,
        }));
      }
    }

    // Build headers
    const header = endpoint.headers.map((h) => ({
      key: h.name,
      value: h.value,
      description: h.description,
      type: "text",
    }));

    // Build body
    let body: any = undefined;
    if (endpoint.body && endpoint.body.length > 0) {
      const bodyObj: Record<string, any> = {};
      for (const field of endpoint.body) {
        bodyObj[field.name] = field.type === "number" ? 0 : field.type === "boolean" ? true : "";
      }
      body = {
        mode: "raw",
        raw: JSON.stringify(bodyObj, null, 2),
        options: {
          raw: {
            language: "json",
          },
        },
      };
    }

    // Build response examples
    const response = endpoint.responses.map((resp) => ({
      name: resp.name,
      originalRequest: {
        method: endpoint.method,
        header: header,
        url: {
          raw: `${host}${endpoint.path}`,
          host: [host],
          path: urlPath,
        },
      },
      status: resp.name,
      code: resp.status,
      _postman_previewlanguage: "json",
      header: [
        {
          key: "Content-Type",
          value: "application/json",
        },
      ],
      body: JSON.stringify(resp.body, null, 2),
    }));

    return {
      name: `${endpoint.method} ${endpoint.path}`,
      request: {
        method: endpoint.method,
        header: header,
        url: url,
        description: endpoint.description,
        ...(body ? { body } : {}),
      },
      response: response,
    };
  });

  return {
    info: {
      name: clientName,
      schema: "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
    },
    item: items,
  };
}

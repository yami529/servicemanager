export const kycTypeDefs = `#graphql
  enum RegistrationStatus {
    PENDING
    APPROVED
    COMPLETED
    FAILED
    DUPLICATE
  }

  enum RegistrationSource {
    MOBILE_APP
    USSD
    WEB
    BRANCH
    AGENT
    THIRD_PARTY_API
    ADMIN_PORTAL
    SELF_SERVICE
    T24_SYNC
  }

  type RequestedRegistration {
    id: ID!
    sourceIp: String
    requestBody: JSON
    source: RegistrationSource!
    context: MobileUserContext!
    phoneNumber: String!
    customerNumber: String
    emailAddress: String
    firstName: String
    lastName: String
    profileType: String
    company: String
    
    # Wallet fields
    password: String
    idNumber: String
    idImage: String
    
    # Device info
    deviceId: String
    deviceName: String
    deviceModel: String
    deviceOs: String
    
    # Status
    status: RegistrationStatus!
    processedAt: DateTime
    mobileUserId: Int
    errorMessage: String
    retryCount: Int!
    lastRetryAt: DateTime
    processedBy: Int
    notes: String
    processLog: JSON
    
    createdAt: DateTime!
    updatedAt: DateTime!
    
    mobileUser: MobileUser
    processedByUser: AdminWebUser
  }

  type RegistrationConnection {
    data: [RequestedRegistration!]!
    totalCount: Int!
    pageInfo: PageInfo!
  }

  type RegistrationRequestsResult {
    data: [RequestedRegistration!]!
    pagination: Pagination!
  }

  input RegistrationFilterInput {
    status: RegistrationStatus
    source: RegistrationSource
    context: MobileUserContext
    customerNumber: String
    phoneNumber: String
    sourceIp: String
    fromDate: DateTime
    toDate: DateTime
  }

  type KycVerificationResponse {
    data: [MobileUserKYC!]!
    pagination: Pagination!
  }

  input WalletRegistrationInput {
    phoneNumber: String!
    firstName: String!
    lastName: String!
    password: String!
    idNumber: String
    idImage: String
    # Device info
    deviceId: String
    deviceName: String
    deviceModel: String
    deviceOs: String
  }

  type WalletRegistrationResult {
    success: Boolean!
    message: String
    registrationId: Int
    requiresOtp: Boolean
  }

  extend type Query {
    pendingKycVerifications(page: Int, pageSize: Int, search: String): KycVerificationResponse! @auth(type: ADMIN, resource: "wallet", action: "read")
    
    registrations(
      filter: RegistrationFilterInput
      page: Int = 1
      limit: Int = 20
    ): RegistrationConnection! @auth(type: ADMIN, resource: "registration_requests", action: "read")

    registration(id: ID!): RequestedRegistration @auth(type: ADMIN, resource: "registration_requests", action: "read")
    
    registrationRequests(
      page: Int
      pageSize: Int
      status: RegistrationStatus
      search: String
      dateFrom: DateTime
      dateTo: DateTime
    ): RegistrationRequestsResult! @auth(type: ADMIN, resource: "registration_requests", action: "read")
    registrationRequest(id: ID!): RequestedRegistration @auth(type: ADMIN, resource: "registration_requests", action: "read")
  }

  extend type Mutation {
    updateMobileUserKYC(mobileUserId: Int!, input: UpdateMobileUserKYCInput!): MobileUserKYC! @auth(type: ADMIN, resource: "wallet", action: "update")
    approveMobileUserKyc(mobileUserId: Int!, notes: String): MobileUserKYC! @auth(type: ADMIN, resource: "wallet", action: "update")
    rejectMobileUserKyc(mobileUserId: Int!, reason: String!): MobileUserKYC! @auth(type: ADMIN, resource: "wallet", action: "update")
    upgradeWalletUserTier(mobileUserId: Int!, newTierId: Int!): MobileUserKYC! @auth(type: ADMIN, resource: "wallet", action: "update")
    
    createWalletRegistration(input: WalletRegistrationInput!): WalletRegistrationResult! @auth(type: PUBLIC)
    processRegistration(id: ID!, status: RegistrationStatus!, notes: String): RequestedRegistration! @auth(type: ADMIN, resource: "registration_requests", action: "update")
  }
`;

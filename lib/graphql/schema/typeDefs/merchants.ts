export const merchantsTypeDefs = `#graphql
  type Merchant {
    id: ID!
    name: String!
    description: String
    paymentAccountNumber: String
    customerNumber: String!
    isActive: Boolean!
    kyc: MerchantKYC
    accounts: [MerchantAccount!]!
    users: [MobileUser!]!
    requiredForms: [MerchantRequiredForm!]!
    globalRequirements: [MerchantGlobalRequirement!]!
    approvalLock: EntityLock
    createdAt: DateTime!
    updatedAt: DateTime!
  }

  type MerchantGlobalRequirement {
    id: Int!
    formId: ID!
    position: Int!
    isRequired: Boolean!
    form: Form
    createdAt: DateTime!
    updatedAt: DateTime!
  }

  type MerchantAccount {
    id: ID!
    merchantId: ID!
    accountNumber: String!
    accountName: String
    accountType: String
    currency: String!
    isPrimary: Boolean!
    isActive: Boolean!
    createdAt: DateTime!
    updatedAt: DateTime!
  }

  type QRPayload {
    type: String!
    username: String
    accountNumber: String
    name: String
    amount: Decimal
    merchantId: String
    merchantName: String
  }

  input InitiateQrPaymentInput {
    payload: String!
    sourceAccountNumber: String!
    amount: Float
  }

  type InitiateQrPaymentResult {
    sessionId: String!
    merchantName: String!
    merchantAccountNumber: String!
    amount: Float!
  }

  input ConfirmQrPaymentInput {
    sessionId: String!
    otp: String!
  }

  type ConfirmQrPaymentResult {
    success: Boolean!
    transactionId: String
    message: String
  }

  type MerchantKYC {
    id: Int!
    merchantId: ID!
    idNumber: String
    dateOfRegistration: DateTime
    idImage: String
    kycComplete: Boolean!
    kycVerifiedAt: DateTime
    formSubmissions: [MerchantKYCFormSubmission!]!
    createdAt: DateTime!
    updatedAt: DateTime!
  }

  type MerchantRequiredForm {
    id: Int!
    merchantId: ID!
    formId: ID!
    position: Int!
    form: Form
  }

  type MerchantKYCFormSubmission {
    id: ID!
    formId: ID!
    formName: String!
    position: Int!
    responses: JSON!
    isStale: Boolean!
    formUpdatedAt: DateTime!
    createdAt: DateTime!
    updatedAt: DateTime!
  }

  type MerchantConnection {
    items: [Merchant!]!
    totalCount: Int!
  }

  type MerchantPayResult {
    success: Boolean!
    transactionId: String
    message: String
  }

  type PullMerchantAccountsResult {
    success: Boolean!
    message: String!
    accountsAdded: Int!
    accountsDeactivated: Int!
  }

  input CreateMerchantInput {
    name: String!
    description: String
    paymentAccountNumber: String
    customerNumber: String!
    isActive: Boolean
  }

  input UpdateMerchantInput {
    name: String
    description: String
    paymentAccountNumber: String
    customerNumber: String
    isActive: Boolean
  }

  input SubmitMerchantKYCInput {
    idNumber: String!
    dateOfRegistration: DateTime!
    idImage: String!
  }

  input MerchantPayInput {
    username: String!
    amount: Decimal!
    sourceAccountNumber: String!
    description: String
  }

  input GenerateMerchantQRInput {
    amount: Decimal
  }

  input GenerateTransferQRInput {
    accountNumber: String!
    name: String
    amount: Decimal
  }

  extend type Query {
    merchants(
      page: Int
      pageSize: Int
      search: String
      isActive: Boolean
    ): MerchantConnection! @auth(type: ADMIN, resource: "merchants", action: "read")
    merchant(id: ID!): Merchant @auth(type: ADMIN, resource: "merchants", action: "read")
    merchantGlobalRequirements: [MerchantGlobalRequirement!]! @auth(type: ADMIN, resource: "merchants", action: "read")

    # Mobile
    myMerchant: Merchant @auth(type: MOBILE_USER)
    merchantsList(search: String): [Merchant!]! @auth(type: MOBILE_USER)
    resolveQRPayload(payload: String!): QRPayload! @auth(type: MOBILE_USER)
  }

  extend type Mutation {
    createMerchant(input: CreateMerchantInput!): Merchant! @auth(type: ADMIN, resource: "merchants", action: "create")
    updateMerchant(id: ID!, input: UpdateMerchantInput!): Merchant! @auth(type: ADMIN, resource: "merchants", action: "update")
    deleteMerchant(id: ID!): Boolean! @auth(type: ADMIN, resource: "merchants", action: "delete")
    verifyMerchantKYC(merchantId: ID!): MerchantKYC! @auth(type: ADMIN, resource: "merchants", action: "update")
    addMerchantRequiredForm(merchantId: ID!, formId: ID!, position: Int!): MerchantRequiredForm! @auth(type: ADMIN, resource: "merchants", action: "update")
    removeMerchantRequiredForm(merchantId: ID!, formId: ID!): Boolean! @auth(type: ADMIN, resource: "merchants", action: "update")
    reorderMerchantRequiredForms(merchantId: ID!, formIds: [ID!]!): [MerchantRequiredForm!]! @auth(type: ADMIN, resource: "merchants", action: "update")

    # Merchant Accounts
    addMerchantAccount(merchantId: ID!, accountNumber: String!, accountName: String, accountType: String, isPrimary: Boolean): MerchantAccount! @auth(type: ADMIN, resource: "merchants", action: "update")
    removeMerchantAccount(id: ID!): Boolean! @auth(type: ADMIN, resource: "merchants", action: "update")
    setPrimaryMerchantAccount(id: ID!): MerchantAccount! @auth(type: ADMIN, resource: "merchants", action: "update")
    pullMerchantAccounts(merchantId: ID!): PullMerchantAccountsResult! @auth(type: ADMIN, resource: "merchants", action: "update")

    # Merchant Global Requirements
    addMerchantGlobalRequirement(formId: ID!, position: Int!, isRequired: Boolean): MerchantGlobalRequirement! @auth(type: ADMIN, resource: "merchants", action: "update")
    removeMerchantGlobalRequirement(id: Int!): Boolean! @auth(type: ADMIN, resource: "merchants", action: "update")
    reorderMerchantGlobalRequirements(formIds: [ID!]!): [MerchantGlobalRequirement!]! @auth(type: ADMIN, resource: "merchants", action: "update")

    # Mobile
    submitMerchantKYC(input: SubmitMerchantKYCInput!): MerchantKYC! @auth(type: MOBILE_USER)
    submitMerchantKYCForm(formId: ID!, responses: JSON!): MerchantKYCFormSubmission! @auth(type: MOBILE_USER)
    merchantPay(input: MerchantPayInput!): MerchantPayResult! @auth(type: MOBILE_USER)
    generateMerchantQRPayload(input: GenerateMerchantQRInput!): String! @auth(type: MOBILE_USER)
    generateTransferQRPayload(input: GenerateTransferQRInput!): String! @auth(type: MOBILE_USER)
    initiateQrPayment(input: InitiateQrPaymentInput!): InitiateQrPaymentResult! @auth(type: MOBILE_USER)
    confirmQrPayment(input: ConfirmQrPaymentInput!): ConfirmQrPaymentResult! @auth(type: MOBILE_USER)
  }
`;

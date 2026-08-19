export const billersTypeDefs = `#graphql
  enum BillerEndpointType {
    LOOKUP
    PAYMENT
    VALIDATION
    STATEMENT
    OTHER
  }

  enum BillerTransactionStatus {
    PENDING
    PROCESSING
    COMPLETED
    FAILED
  }

  type Biller {
    id: ID!
    name: String!
    slug: String!
    displayName: String
    description: String
    suspenseAccount: String!
    baseUrl: String!
    currency: String!
    username: String
    endpoints: [BillerEndpoint!]!
    approvalLock: EntityLock
  }

  type BillerEndpoint {
    id: ID!
    name: String!
    endpointType: BillerEndpointType!
    method: String!
    path: String!
    description: String
    contentType: String
    bodyTemplate: String
    responseMapping: JSON
    reserveAmount: Boolean!
    isActive: Boolean!
    encodePath: Boolean!
  }

  type BillerInfo {
    type: String!
    name: String!
    displayName: String!
    description: String
    isActive: Boolean!
    supportedCurrencies: [String!]!
    defaultCurrency: String!
    supportsAccountLookup: Boolean!
  }

  type BillerPaymentResult {
    success: Boolean!
    transactionId: String
    externalReference: String
    message: String
    transaction: BillerTransaction!
  }

  type BillerTransaction {
    id: ID!
    ourTransactionId: String!
    externalTransactionId: String
    billerType: String!
    billerName: String!
    accountNumber: String!
    amount: Float
    currency: String!
    status: BillerTransactionStatus!
    transactionType: String!
    accountType: String
    customerAccountName: String
    errorMessage: String
    errorCode: String
    requestPayload: JSON
    responsePayload: JSON
    completedAt: DateTime
    createdAt: DateTime!
    updatedAt: DateTime!
  }

  type BillerTransactionsResult {
    transactions: [BillerTransaction!]!
    total: Int!
    hasMore: Boolean!
  }

  type BillerTransactionsListResult {
    transactions: [BillerTransaction!]!
    totalCount: Int!
  }

  type BillerTransactionStat {
    billerType: String!
    status: String!
    count: Int!
  }

  type BillerInvoice {
    invoiceNumber: String!
    accountNumber: String!
    amount: String!
    dueDate: String
    description: String
    details: JSON
  }

  type BillerBundle {
    bundleId: String!
    name: String!
    description: String!
    amount: String!
    validity: String
    dataAmount: String
  }

  type PurchaseAirtimeResponse {
    success: Boolean!
    message: String
    transactionId: String
    reference: String
    status: String
    transaction: BillerTransaction
  }

  input BillerAccountLookupInput {
    billerType: String!
    accountNumber: String!
    accountType: String
  }

  input BillerPaymentInput {
    billerType: String!
    accountNumber: String!
    amount: Float!
    currency: String
    accountType: String
    creditAccount: String
    creditAccountType: String
    debitAccount: String!
    debitAccountType: String!
    customerAccountNumber: String
    customerAccountName: String
    metadata: JSON
  }

  input BillerInvoiceInput {
    billerType: String!
    accountNumber: String!
  }

  input BillerInvoiceConfirmInput {
    billerType: String!
    invoiceNumber: String!
    accountNumber: String!
    amount: Float!
    currency: String
    debitAccount: String!
    debitAccountType: String!
  }

  input BillerBundleInput {
    bundleId: String!
  }

  input BillerBundlePurchaseInput {
    bundleId: String!
    phoneNumber: String!
    amount: Float!
    debitAccount: String!
    debitAccountType: String!
  }

  input PurchaseAirtimeInput {
    providerId: ID!
    msisdn: String!
    amount: Decimal!
    sourceAccountNumber: String!
    bundleId: String
  }

  extend type Query {
    billers: [Biller!]! @auth(type: EITHER)
    availableBillers: [BillerInfo!]! @auth(type: EITHER)
    billerInfo(type: String!): BillerInfo @auth(type: EITHER)
    billerAccountLookup(input: BillerAccountLookupInput!): AccountLookupResult! @auth(type: EITHER)
    billerInvoice(input: BillerInvoiceInput!): BillerInvoice! @auth(type: EITHER)
    billerBundle(input: BillerBundleInput!): BillerBundle! @auth(type: EITHER)
    
    myBillerTransactions(billerType: String, status: BillerTransactionStatus, limit: Int, offset: Int): BillerTransactionsResult! @auth(type: MOBILE_USER)
    billerTransaction(id: ID!): BillerTransaction @auth(type: MOBILE_USER)
    billerTransactions(limit: Int, offset: Int): BillerTransactionsListResult! @auth(type: ADMIN)
    billerTransactionStats(dateFrom: String, dateTo: String): [BillerTransactionStat!]! @auth(type: ADMIN)
  }

  extend type Mutation {
    billerPayment(input: BillerPaymentInput!): BillerPaymentResult! @auth(type: MOBILE_USER)
    billerInvoiceConfirm(input: BillerInvoiceConfirmInput!): BillerPaymentResult! @auth(type: MOBILE_USER)
    billerBundlePurchase(input: BillerBundlePurchaseInput!): BillerPaymentResult! @auth(type: MOBILE_USER)
    billerRetryTransaction(transactionId: ID!): BillerPaymentResult! @auth(type: MOBILE_USER)
    purchaseAirtime(input: PurchaseAirtimeInput!): PurchaseAirtimeResponse! @auth(type: MOBILE_USER)
  }
`;

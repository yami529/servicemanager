export const transactionTypeDefs = `#graphql
  # ========================================
  # TRANSACTIONS (T24)
  # ========================================

  type T24Transaction {
    transactionId: ID!
    accountNumber: String!
    transactionDate: String!
    valueDate: String!
    amount: String!
    debitAmount: String
    creditAmount: String
    type: String!
    description: String!
    reference: String!
    balance: String
    currency: String!
    status: String
    narrative: String
  }

  type T24TransactionConnection {
    transactions: [T24Transaction!]!
    totalCount: Int!
    accountNumber: String!
    balance: String
    status: String!
  }

  type ExchangeRate {
    id: ID!
    currency: String!
    name: String!
    buying: Float!
    selling: Float!
    smallNoteBuying: Float!
    smallNoteSelling: Float!
    effectiveDate: String!
    isActive: Boolean!
    createdAt: String!
    updatedAt: String!
    approvalLock: EntityLock
  }

  input CreateExchangeRateInput {
    currency: String!
    name: String!
    buying: Float!
    selling: Float!
    smallNoteBuying: Float!
    smallNoteSelling: Float!
    isActive: Boolean
  }

  input UpdateExchangeRateInput {
    name: String
    buying: Float
    selling: Float
    smallNoteBuying: Float
    smallNoteSelling: Float
    isActive: Boolean
  }

  # ============================================
  # TRANSACTION SYSTEM (PROXY)
  # ============================================

  enum TransactionType {
    DEBIT
    CREDIT
    TRANSFER
    WALLET_TRANSFER
    WALLET_DEBIT
    WALLET_CREDIT
    ACCOUNT_TO_WALLET
    WALLET_TO_ACCOUNT
    AIRTIME
    BILL_PAYMENT
    MERCHANT_PAYMENT
    QR_PAYMENT
  }

  enum TransactionStatus {
    PENDING
    PROCESSING
    COMPLETED
    FAILED
    FAILED_PERMANENT
    REVERSED
  }

  enum TransactionSource {
    MOBILE_BANKING
    WALLET
    ADMIN
    API
  }

  enum TransferType {
    FDH_BANK
    EXTERNAL_BANK
    FDH_WALLET
    EXTERNAL_WALLET
    SELF
  }

  type Transaction {
    id: ID!
    reference: String!
    type: TransactionType!
    source: TransactionSource!
    status: TransactionStatus!

    transferType: TransferType
    transferContext: MobileUserContext
    
    amount: Decimal!
    currency: String!
    description: String!
    
    fromAccountId: Int
    fromAccountNumber: String
    fromWalletId: Int
    fromWalletNumber: String
    
    toAccountId: Int
    toAccountNumber: String
    toAccountName: String
    toWalletId: Int
    toWalletNumber: String
    
    t24Reference: String
    t24Response: JSON
    t24RequestBody: JSON
    
    retryCount: Int!
    maxRetries: Int!
    nextRetryAt: DateTime
    lastRetryAt: DateTime
    
    errorMessage: String
    errorCode: String
    
    isReversal: Boolean!
    originalTxnId: String
    reversalReason: String
    
    statusHistory: [TransactionStatusHistory!]!
    
    createdAt: DateTime!
    updatedAt: DateTime!
    completedAt: DateTime

    fromAccount: Account
    toAccount: Account
    fromWallet: MobileUser
    toWallet: MobileUser
    initiatedBy: MobileUser
  }

  type TransactionStatusHistory {
    id: ID!
    fromStatus: TransactionStatus!
    toStatus: TransactionStatus!
    reason: String
    retryNumber: Int
    createdAt: DateTime!
  }

  input CreateTransferInput {
    idempotencyKey: String
    type: TransferType!
    context: MobileUserContext!
    amount: Decimal!
    currency: String
    description: String

    fromAccountNumber: String
    toAccountNumber: String
    
    bankCode: String
    bankName: String

    verifiedToken: String!
  }

  input TransactionFilterInput {
    status: TransactionStatus
    type: TransactionType
    source: TransactionSource
    context: MobileUserContext
    dateFrom: DateTime
    dateTo: DateTime
    minAmount: Decimal
    maxAmount: Decimal
    accountId: Int
    walletId: Int
    search: String
  }

  type CreateTransactionResponse {
    success: Boolean!
    transaction: Transaction
    message: String!
    errors: [String!]
  }

  type TransactionConnection {
    transactions: [Transaction!]!
    totalCount: Int!
    balance: String
    pageInfo: PageInfo!
  }

  type ProofOfPayment {
    transactionId: ID!
    reference: String!
    t24Reference: String
    type: TransactionType!
    status: TransactionStatus!
    amount: Decimal!
    currency: String!
    description: String!
    createdAt: DateTime!
    completedAt: DateTime
    
    fromAccountNumber: String
    fromAccountName: String
    toAccountNumber: String
    toAccountName: String
    
    billerName: String
    billerType: String
    externalReference: String
    
    fee: Decimal
    memo: String
  }

  type RetryStats {
    totalRetryable: Int!
    totalFailed: Int!
    totalPending: Int!
    nextRetryTime: DateTime
  }

  # ============================================================================
  # Cardless Withdrawals
  # ============================================================================

  enum CardlessWithdrawalStatus {
    PENDING
    CLAIMED
    EXPIRED
    CANCELLED
  }

  enum CardlessWithdrawalChannel {
    ATM
    AGENT
    BRANCH
  }

  type CardlessWithdrawal {
    id: ID!
    reference: String!
    mobileUserId: Int!
    accountNumber: String!
    amount: Decimal!
    currency: String!
    channel: CardlessWithdrawalChannel!
    status: CardlessWithdrawalStatus!
    expiresAt: String!
    claimedAt: String
    claimedBy: String
    holdReference: String
    cancelledAt: String
    cancelledBy: String
    notes: String
    createdAt: String!
    updatedAt: String!
    mobileUser: MobileUser
  }

  type CardlessWithdrawalGenerateResult {
    withdrawal: CardlessWithdrawal!
    pin: String!
  }

  type CardlessWithdrawalConnection {
    items: [CardlessWithdrawal!]!
    pagination: Pagination!
  }

  input GenerateCardlessWithdrawalInput {
    accountNumber: String!
    amount: Decimal!
    currency: String
    channel: CardlessWithdrawalChannel
    verifiedToken: String!
  }

  extend type Query {
    accountTransactions(accountNumber: String!): T24TransactionConnection! @auth(type: EITHER)
    exchangeRates: [ExchangeRate!]! @auth(type: PUBLIC)
    exchangeRate(currency: String!): ExchangeRate @auth(type: PUBLIC)

    proxyTransaction(id: ID!): Transaction @auth(type: EITHER)
    proxyTransactionByReference(reference: String!, accountNumber: String): Transaction @auth(type: EITHER)
    proofOfPayment(reference: String!, accountNumber: String): ProofOfPayment @auth(type: MOBILE_USER)
    proxyTransactions(
      filter: TransactionFilterInput
      page: Int = 1
      limit: Int = 20
    ): TransactionConnection! @auth(type: EITHER)

    proxyAccountTransactions(
      accountId: Int!
      page: Int = 1
      limit: Int = 20
    ): TransactionConnection! @auth(type: EITHER)

    walletTransactions(
      walletId: Int!
      page: Int = 1
      limit: Int = 20
    ): TransactionConnection! @auth(type: EITHER)

    retryableTransactions(limit: Int = 100): [Transaction!]! @auth(type: PUBLIC)
    transactionRetryStats: RetryStats! @auth(type: PUBLIC)

    cardlessWithdrawals(
      status: CardlessWithdrawalStatus
      mobileUserId: Int
      page: Int
      pageSize: Int
      search: String
    ): CardlessWithdrawalConnection! @auth(type: ADMIN, resource: "cardless_withdrawals", action: "read")

    cardlessWithdrawal(id: ID!): CardlessWithdrawal @auth(type: ADMIN, resource: "cardless_withdrawals", action: "read")
  }

  extend type Mutation {
    createTransfer(input: CreateTransferInput!): CreateTransactionResponse! @auth(type: MOBILE_USER)
    reverseTransaction(id: ID!, reason: String!): CreateTransactionResponse! @auth(type: ADMIN)
    retryTransaction(id: ID!): CreateTransactionResponse! @auth(type: ADMIN, resource: "transactions", action: "update")

    createExchangeRate(input: CreateExchangeRateInput!): ExchangeRate! @auth(type: ADMIN, resource: "exchange_rates", action: "update")
    updateExchangeRate(id: ID!, input: UpdateExchangeRateInput!): ExchangeRate! @auth(type: ADMIN, resource: "exchange_rates", action: "update")
    deleteExchangeRate(id: ID!): Boolean! @auth(type: ADMIN, resource: "exchange_rates", action: "update")

    generateCardlessWithdrawal(input: GenerateCardlessWithdrawalInput!): CardlessWithdrawalGenerateResult! @auth(type: MOBILE_USER)
    cancelCardlessWithdrawal(id: ID!, notes: String): Boolean! @auth(type: ADMIN, resource: "cardless_withdrawals", action: "update")
  }
`;

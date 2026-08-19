export const paymentTypeDefs = `#graphql
  enum ScheduledPaymentStatus {
    PENDING
    PROCESSING
    COMPLETED
    FAILED
    CANCELLED
  }

  type ScheduledPayment {
    id: ID!
    name: String!
    paymentType: TransactionType!
    transferType: TransferType
    fromAccountNumber: String
    toAccountNumber: String
    bankCode: String
    bankName: String
    billerType: String
    billerName: String
    billerAccountNumber: String
    amount: Decimal!
    currency: String!
    description: String
    scheduledFor: DateTime!
    executedAt: DateTime
    status: ScheduledPaymentStatus!
    transactionId: String
    errorMessage: String
    createdAt: DateTime!
    mobileUser: MobileUser
  }

  type ScheduledPaymentConnection {
    items: [ScheduledPayment!]!
    totalCount: Int!
  }

  enum RecurrenceFrequency {
    DAILY
    WEEKLY
    BIWEEKLY
    MONTHLY
    QUARTERLY
    YEARLY
  }

  enum SubscriptionStatus {
    ACTIVE
    PAUSED
    CANCELLED
    EXPIRED
  }

  type RecurringSubscription {
    id: ID!
    name: String!
    paymentType: TransactionType!
    transferType: TransferType
    fromAccountNumber: String
    toAccountNumber: String
    bankCode: String
    bankName: String
    billerType: String
    billerName: String
    billerAccountNumber: String
    amount: Decimal!
    currency: String!
    description: String
    frequency: RecurrenceFrequency!
    startDate: DateTime!
    endDate: DateTime
    nextExecutionDate: DateTime!
    lastExecutedAt: DateTime
    status: SubscriptionStatus!
    executionCount: Int!
    failureCount: Int!
    maxFailures: Int!
    createdAt: DateTime!
    updatedAt: DateTime!
    mobileUser: MobileUser
    executions: [SubscriptionExecution!]
  }

  type SubscriptionExecution {
    id: ID!
    subscriptionId: String!
    executedAt: DateTime!
    success: Boolean!
    transactionId: String
    errorMessage: String
    amount: Decimal
  }

  type RecurringSubscriptionConnection {
    items: [RecurringSubscription!]!
    totalCount: Int!
  }

  input CreateScheduledTransferInput {
    name: String!
    transferType: TransferType!
    fromAccountNumber: String!
    toAccountNumber: String!
    bankCode: String
    bankName: String
    amount: Decimal!
    currency: String
    description: String
    scheduledFor: DateTime!
  }

  input CreateScheduledBillPaymentInput {
    name: String!
    billerType: String!
    fromAccountNumber: String!
    billerAccountNumber: String!
    amount: Decimal!
    currency: String
    description: String
    scheduledFor: DateTime!
  }

  input CreateSubscriptionTransferInput {
    name: String!
    transferType: TransferType!
    fromAccountNumber: String!
    toAccountNumber: String!
    bankCode: String
    bankName: String
    amount: Decimal!
    currency: String
    description: String
    frequency: RecurrenceFrequency!
    startDate: DateTime!
    endDate: DateTime
  }

  input CreateSubscriptionBillPaymentInput {
    name: String!
    billerType: String!
    fromAccountNumber: String!
    billerAccountNumber: String!
    amount: Decimal!
    currency: String
    description: String
    frequency: RecurrenceFrequency!
    startDate: DateTime!
    endDate: DateTime
  }

  input UpdateSubscriptionInput {
    name: String
    amount: Decimal
    endDate: DateTime
  }

  extend type Query {
    myScheduledPayments(status: ScheduledPaymentStatus): [ScheduledPayment!]! @auth(type: MOBILE_USER)
    myScheduledPayment(id: ID!): ScheduledPayment @auth(type: MOBILE_USER)
    myUpcomingScheduledPayments(limit: Int = 5): [ScheduledPayment!]! @auth(type: MOBILE_USER)
    
    scheduledPayments(
      mobileUserId: Int
      status: ScheduledPaymentStatus
      paymentType: TransactionType
      page: Int = 1
      pageSize: Int = 20
      dateFrom: DateTime
      dateTo: DateTime
    ): ScheduledPaymentConnection! @auth(type: ADMIN)
    scheduledPayment(id: ID!): ScheduledPayment @auth(type: ADMIN)
    
    mySubscriptions(status: SubscriptionStatus): [RecurringSubscription!]! @auth(type: MOBILE_USER)
    mySubscription(id: ID!): RecurringSubscription @auth(type: MOBILE_USER)
    myActiveSubscriptions(limit: Int = 5): [RecurringSubscription!]! @auth(type: MOBILE_USER)
    subscriptionExecutions(subscriptionId: ID!, limit: Int = 20): [SubscriptionExecution!]! @auth(type: MOBILE_USER)
    
    subscriptions(
      mobileUserId: Int
      status: SubscriptionStatus
      paymentType: TransactionType
      page: Int = 1
      pageSize: Int = 20
    ): RecurringSubscriptionConnection! @auth(type: ADMIN)
    subscription(id: ID!): RecurringSubscription @auth(type: ADMIN)
  }

  extend type Mutation {
    createScheduledTransfer(input: CreateScheduledTransferInput!): ScheduledPayment! @auth(type: MOBILE_USER)
    createScheduledBillPayment(input: CreateScheduledBillPaymentInput!): ScheduledPayment! @auth(type: MOBILE_USER)
    cancelScheduledPayment(id: ID!): ScheduledPayment! @auth(type: MOBILE_USER)
    
    createSubscriptionTransfer(input: CreateSubscriptionTransferInput!): RecurringSubscription! @auth(type: MOBILE_USER)
    createSubscriptionBillPayment(input: CreateSubscriptionBillPaymentInput!): RecurringSubscription! @auth(type: MOBILE_USER)
    pauseSubscription(id: ID!): RecurringSubscription! @auth(type: MOBILE_USER)
    resumeSubscription(id: ID!): RecurringSubscription! @auth(type: MOBILE_USER)
    cancelSubscription(id: ID!): RecurringSubscription! @auth(type: MOBILE_USER)
    updateSubscription(id: ID!, input: UpdateSubscriptionInput!): RecurringSubscription! @auth(type: MOBILE_USER)
  }
`;

export const subscriptionTypeDefs = `#graphql
  enum SubscriptionStatus {
    ACTIVE
    PAUSED
    CANCELLED
    EXPIRED
  }

  type RecurringSubscription {
    id: ID!
    userId: Int!
    type: TransactionType!
    status: SubscriptionStatus!
    amount: Decimal!
    currency: String!
    description: String!
    
    # Schedule
    frequency: RecurrenceFrequency!
    startDate: DateTime!
    endDate: DateTime
    nextBillingDate: DateTime
    lastBillingDate: DateTime
    
    # Destination
    toAccountNumber: String
    toBankCode: String
    toBankName: String
    
    # Biller specific
    billerId: String
    billerName: String
    
    createdAt: DateTime!
    updatedAt: DateTime!
    
    user: MobileUser!
    executions: [SubscriptionExecution!]!
  }

  type SubscriptionExecution {
    id: ID!
    subscriptionId: String!
    transactionId: String
    status: TransactionStatus!
    amount: Decimal!
    billingDate: DateTime!
    errorMessage: String
    createdAt: DateTime!
    
    transaction: Transaction
  }

  input CreateSubscriptionTransferInput {
    amount: Decimal!
    currency: String
    description: String!
    frequency: RecurrenceFrequency!
    startDate: DateTime!
    endDate: DateTime
    fromAccountNumber: String!
    toAccountNumber: String!
    transferType: TransferType!
  }

  input CreateSubscriptionBillPaymentInput {
    amount: Decimal!
    currency: String
    description: String!
    frequency: RecurrenceFrequency!
    startDate: DateTime!
    endDate: DateTime
    fromAccountNumber: String!
    billerId: String!
    metadata: JSON
  }

  input UpdateSubscriptionInput {
    status: SubscriptionStatus
    amount: Decimal
    description: String
  }

  extend type Query {
    mySubscriptions: [RecurringSubscription!]! @auth(type: MOBILE_USER)
    mySubscription(id: ID!): RecurringSubscription @auth(type: MOBILE_USER)
    myActiveSubscriptions: [RecurringSubscription!]! @auth(type: MOBILE_USER)
    
    subscriptionExecutions(subscriptionId: ID!): [SubscriptionExecution!]! @auth(type: MOBILE_USER)
  }

  extend type Mutation {
    createSubscriptionTransfer(input: CreateSubscriptionTransferInput!): RecurringSubscription! @auth(type: MOBILE_USER)
    createSubscriptionBillPayment(input: CreateSubscriptionBillPaymentInput!): RecurringSubscription! @auth(type: MOBILE_USER)
    pauseSubscription(id: ID!): RecurringSubscription! @auth(type: MOBILE_USER)
    resumeSubscription(id: ID!): RecurringSubscription! @auth(type: MOBILE_USER)
    cancelSubscription(id: ID!): RecurringSubscription! @auth(type: MOBILE_USER)
    updateSubscription(id: ID!, input: UpdateSubscriptionInput!): RecurringSubscription! @auth(type: MOBILE_USER)
  }
`;

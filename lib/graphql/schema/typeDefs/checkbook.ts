export const checkbookTypeDefs = `#graphql
  enum CheckbookRequestStatus {
    PENDING
    APPROVED
    READY_FOR_COLLECTION
    COLLECTED
    CANCELLED
    REJECTED
  }

  type CheckbookRequest {
    id: ID!
    mobileUserId: Int!
    accountNumber: String!
    numberOfCheckbooks: Int!
    collectionPoint: String!
    
    status: CheckbookRequestStatus!
    requestedAt: DateTime!
    approvedAt: DateTime
    approvedBy: Int
    readyAt: DateTime
    collectedAt: DateTime
    cancelledAt: DateTime
    rejectedAt: DateTime
    
    notes: String
    rejectionReason: String
    cancelReason: String
    
    createdAt: DateTime!
    updatedAt: DateTime!
    
    mobileUser: MobileUser
    approvedByUser: AdminWebUser
    pickupBranch: BranchLocation
  }

  type CheckbookRequestConnection {
    requests: [CheckbookRequest!]!
    total: Int!
    page: Int!
    pageSize: Int!
    totalPages: Int!
  }

  type CheckbookRequestStats {
    total: Int!
    PENDING: Int!
    APPROVED: Int!
    READY_FOR_COLLECTION: Int!
    COLLECTED: Int!
    CANCELLED: Int!
    REJECTED: Int!
  }

  type CheckbookRequestResult {
    success: Boolean!
    message: String!
    requestId: String
  }

  input CheckbookRequestFilterInput {
    status: CheckbookRequestStatus
    accountNumber: String
    mobileUserId: Int
    collectionPoint: String
  }

  input CreateCheckbookRequestInput {
    accountNumber: String!
    numberOfCheckbooks: Int
    collectionPoint: String!
    notes: String
  }

  input UpdateCheckbookRequestInput {
    status: CheckbookRequestStatus
    numberOfCheckbooks: Int
    collectionPoint: String
    notes: String
    rejectionReason: String
  }

  extend type Query {
    myCheckbookRequests(
      status: CheckbookRequestStatus
      page: Int = 1
      pageSize: Int = 20
    ): CheckbookRequestConnection! @auth(type: MOBILE_USER)
    
    myCheckbookRequest(id: ID!): CheckbookRequest @auth(type: MOBILE_USER)
    
    checkbookRequests(
      filter: CheckbookRequestFilterInput
      page: Int = 1
      pageSize: Int = 20
      search: String
      dateFrom: DateTime
      dateTo: DateTime
    ): CheckbookRequestConnection! @auth(type: ADMIN, resource: "checkbook_requests", action: "read")
    
    checkbookRequest(id: ID!): CheckbookRequest @auth(type: ADMIN, resource: "checkbook_requests", action: "read")
    checkbookRequestStats: CheckbookRequestStats! @auth(type: ADMIN, resource: "checkbook_requests", action: "read")
    checkbookRequestCollectionPoints: [String!]! @auth(type: ADMIN, resource: "checkbook_requests", action: "read")
  }

  extend type Mutation {
    requestCheckbook(
      accountNumber: String!
      numberOfCheckbooks: Int!
      collectionPoint: String!
      notes: String
    ): CheckbookRequestResult! @auth(type: MOBILE_USER)
    
    createCheckbookRequest(input: CreateCheckbookRequestInput!): CheckbookRequest! @auth(type: MOBILE_USER)
    updateCheckbookRequest(id: ID!, input: UpdateCheckbookRequestInput!): CheckbookRequest! @auth(type: ADMIN, resource: "checkbook_requests", action: "approve")
    cancelMyCheckbookRequest(id: ID!): CheckbookRequest! @auth(type: MOBILE_USER)

  }
`;

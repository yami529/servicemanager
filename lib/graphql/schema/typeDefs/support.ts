export const supportTypeDefs = `#graphql
  enum TicketStatus {
    OPEN
    IN_PROGRESS
    RESOLVED
    CLOSED
  }

  enum TicketPriority {
    LOW
    MEDIUM
    HIGH
    CRITICAL
  }

  enum MessageSenderType {
    USER
    ADMIN
  }

  type SupportTicket {
    id: ID!
    subject: String!
    status: TicketStatus!
    priority: TicketPriority!
    context: MobileUserContext!
    category: String
    user: MobileUser
    messages: [TicketMessage!]!
    lastMessage: String
    createdAt: DateTime!
    updatedAt: DateTime!
    unreadCount: Int!
  }

  type TicketMessage {
    id: ID!
    ticketId: Int!
    message: String!
    senderType: MessageSenderType!
    senderId: Int
    attachmentUrl: String
    createdAt: DateTime!
    readAt: DateTime
  }

  type TicketResponse {
    tickets: [SupportTicket!]!
    total: Int!
    page: Int!
    pages: Int!
  }

  enum BranchLocationType {
    ATM
    BRANCH
    BRANCH_AND_ATM
  }

  type BranchLocation {
    id: ID!
    branchCode: String
    name: String!
    type: BranchLocationType!
    latitude: Float!
    longitude: Float!
    address: String
    isActive: Boolean!
    createdAt: String!
    updatedAt: String!
    admins: [AdminWebUser!]!
  }

  input CreateBranchLocationInput {
    branchCode: String
    name: String!
    type: BranchLocationType!
    latitude: Float!
    longitude: Float!
    address: String
  }

  input UpdateBranchLocationInput {
    branchCode: String
    name: String
    type: BranchLocationType
    latitude: Float
    longitude: Float
    address: String
    isActive: Boolean
  }

  type FAQ {
    id: ID!
    question: String!
    answer: String!
    category: String
    isActive: Boolean!
    order: Int!
    createdAt: String!
    updatedAt: String!
  }

  input CreateFAQInput {
    question: String!
    answer: String!
    category: String
    isActive: Boolean
    order: Int
  }

  input UpdateFAQInput {
    question: String
    answer: String
    category: String
    isActive: Boolean
    order: Int
  }

  type Form {
    id: ID!
    name: String!
    description: String
    category: String
    schema: JSON!
    isActive: Boolean!
    createdBy: Int!
    version: Int!
    createdAt: String!
    updatedAt: String!
  }

  input CreateFormInput {
    name: String!
    description: String
    category: String
    schema: JSON!
    isActive: Boolean
  }

  input UpdateFormInput {
    name: String
    description: String
    category: String
    schema: JSON
    isActive: Boolean
  }

  type FormsResult {
    forms: [Form!]!
    total: Int!
  }

  extend type Query {
    tickets(status: TicketStatus, context: MobileUserContext, search: String, page: Int, limit: Int): TicketResponse! @auth(type: ADMIN, resource: "support_tickets", action: "read")
    ticket(id: ID!): SupportTicket @auth(type: EITHER)
    myTickets(page: Int, limit: Int): TicketResponse! @auth(type: MOBILE_USER)
    
    branchLocations: [BranchLocation!]! @auth(type: ADMIN, resource: "system_config", action: "read")
    branchLocation(id: ID!): BranchLocation @auth(type: ADMIN, resource: "system_config", action: "read")
    activeBranchLocations: [BranchLocation!]! @auth(type: PUBLIC)
    
    faqs(category: String, activeOnly: Boolean): [FAQ!]! @auth(type: PUBLIC)
    faq(id: ID!): FAQ @auth(type: EITHER)
    
    forms(isActive: Boolean, category: String, page: Int, limit: Int): FormsResult! @auth(type: PUBLIC)
    form(id: ID!): Form @auth(type: PUBLIC)
  }

  extend type Mutation {
    createTicket(subject: String!, category: String, priority: TicketPriority!, message: String!): SupportTicket! @auth(type: MOBILE_USER)
    replyToTicket(ticketId: ID!, message: String!): TicketMessage! @auth(type: EITHER)
    sendTicketMessage(ticketId: ID!, message: String!): TicketMessage! @auth(type: MOBILE_USER)
    updateTicketStatus(ticketId: ID!, status: TicketStatus!): SupportTicket! @auth(type: ADMIN, resource: "support_tickets", action: "update")
    
    createBranchLocation(input: CreateBranchLocationInput!): BranchLocation! @auth(type: ADMIN, resource: "system_config", action: "create")
    updateBranchLocation(id: ID!, input: UpdateBranchLocationInput!): BranchLocation! @auth(type: ADMIN, resource: "system_config", action: "update")
    deleteBranchLocation(id: ID!): Boolean! @auth(type: ADMIN, resource: "system_config", action: "delete")
    addUserToBranch(branchId: ID!, userId: ID!): BranchLocation! @auth(type: ADMIN, resource: "system_config", action: "update")
    
    createFAQ(input: CreateFAQInput!): FAQ! @auth(type: ADMIN)
    updateFAQ(id: ID!, input: UpdateFAQInput!): FAQ! @auth(type: ADMIN)
    deleteFAQ(id: ID!): Boolean! @auth(type: ADMIN)
    
    createForm(input: CreateFormInput!): Form! @auth(type: EITHER)
    updateForm(id: ID!, input: UpdateFormInput!): Form! @auth(type: ADMIN)
    deleteForm(id: ID!): Boolean! @auth(type: ADMIN)
    toggleFormActive(id: ID!): Form! @auth(type: ADMIN)
    duplicateForm(id: ID!, name: String!): Form! @auth(type: EITHER)
  }

  extend type Subscription {
    ticketMessageAdded(ticketId: ID!): TicketMessage! @auth(type: EITHER)
    ticketUpdated: Boolean! @auth(type: ADMIN, resource: "support_tickets", action: "read")
  }
`;

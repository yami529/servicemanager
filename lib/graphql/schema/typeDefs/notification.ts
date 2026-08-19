export const notificationTypeDefs = `#graphql
  enum NotificationType {
    ACCOUNT_ALERT
    TRANSACTION_COMPLETE
    TRANSACTION_FAILED
    CHECKBOOK_STATUS
    ACCOUNT_FROZEN
    LOGIN_ALERT
    SECURITY_ALERT
    PAYMENT_DUE
    PROMOTION
    SYSTEM_ANNOUNCEMENT
    NEW_DEVICE_ATTEMPT
    DEVICE_APPROVED
    DEVICE_DENIED
    TICKET_REPLY
    TERMS_UPDATED
    PRIVACY_UPDATED
  }

  enum NotificationPriority {
    LOW
    NORMAL
    HIGH
    URGENT
  }

  enum NotificationStatus {
    PENDING
    SENT
    DELIVERED
    FAILED
    READ
  }

  type PushNotification {
    id: ID!
    type: NotificationType!
    subType: String
    category: String
    priority: NotificationPriority!
    title: String!
    body: String!
    imageUrl: String
    actionUrl: String
    actionData: JSON
    status: NotificationStatus!
    sentAt: String
    deliveredAt: String
    readAt: String
    createdAt: String!
  }

  type PushNotificationConnection {
    items: [PushNotification!]!
    totalCount: Int!
    page: Int!
    pageSize: Int!
    totalPages: Int!
  }

  input SendNotificationInput {
    userId: Int!
    type: NotificationType!
    priority: NotificationPriority
    title: String!
    body: String!
    imageUrl: String
    actionUrl: String
    actionData: JSON
  }

  type NotificationChannelConfig {
    id: ID!
    notificationType: NotificationType!
    pushEnabled: Boolean!
    smsEnabled: Boolean!
    emailEnabled: Boolean!
  }

  input NotificationChannelConfigEntryInput {
    notificationType: NotificationType!
    pushEnabled: Boolean!
    smsEnabled: Boolean!
    emailEnabled: Boolean!
  }

  input UpdateNotificationChannelConfigsInput {
    entries: [NotificationChannelConfigEntryInput!]!
  }

  type UpdateNotificationChannelConfigsResult {
    success: Boolean!
    configs: [NotificationChannelConfig!]!
  }

  extend type Query {
    myNotifications(
      type: NotificationType
      page: Int = 1
      pageSize: Int = 20
    ): PushNotificationConnection! @auth(type: MOBILE_USER)

    unreadNotificationCount: Int! @auth(type: MOBILE_USER)

    notificationChannelConfigs: [NotificationChannelConfig!]! @auth(type: ADMIN)
  }

  extend type Mutation {
    markNotificationAsRead(id: ID!): Boolean! @auth(type: MOBILE_USER)
    markAllNotificationsAsRead: Boolean! @auth(type: MOBILE_USER)
    deleteNotification(id: ID!): Boolean! @auth(type: MOBILE_USER)

    registerDeviceForPush(fcmToken: String!, deviceId: String!): Boolean! @auth(type: MOBILE_USER)
    unregisterDeviceFromPush(deviceId: String!): Boolean! @auth(type: MOBILE_USER)
    testPushNotification(deviceId: String): Boolean! @auth(type: MOBILE_USER)
    adminTestPushNotification(userId: ID!, deviceId: String): Boolean! @auth(type: ADMIN)

    # Admin
    sendPushNotification(input: SendNotificationInput!): PushNotification! @auth(type: ADMIN)
    updateNotificationChannelConfigs(input: UpdateNotificationChannelConfigsInput!): UpdateNotificationChannelConfigsResult!
      @auth(type: ADMIN)
  }

  extend type Subscription {
    notificationReceived: PushNotification! @auth(type: MOBILE_USER)
  }

  type NotificationLogSummaryChannel {
    total: Int!
    sent: Int!
    failed: Int!
  }

  type NotificationLogSummary {
    push: NotificationLogSummaryChannel!
    sms: NotificationLogSummaryChannel!
    email: NotificationLogSummaryChannel!
  }

  type PushNotificationLog {
    id: ID!
    type: NotificationType!
    title: String!
    body: String!
    status: NotificationStatus!
    sentAt: String
    deliveredAt: String
    readAt: String
    failedAt: String
    failureReason: String
    createdAt: String!
    mobileUserId: Int!
    mobileUser: MobileUser
  }

  type SMSNotificationLog {
    id: ID!
    userId: Int!
    msisdn: String!
    message: String!
    status: String!
    sentAt: String
    attemptCount: Int!
    details: JSON
    createdAt: String!
  }

  type EmailLogEntry {
    id: ID!
    to: String!
    subject: String!
    status: String!
    sentAt: String
    attemptCount: Int!
    details: JSON
    createdAt: String!
  }

  type PushNotificationLogsResult {
    data: [PushNotificationLog!]!
    pagination: Pagination!
  }

  type SMSNotificationLogsResult {
    data: [SMSNotificationLog!]!
    pagination: Pagination!
  }

  type EmailNotificationLogsResult {
    data: [EmailLogEntry!]!
    pagination: Pagination!
  }

  extend type Query {
    notificationLogSummary: NotificationLogSummary!
      @auth(type: ADMIN, resource: "admin_users", action: "read")

    pushNotificationLogs(
      page: Int
      pageSize: Int
      status: String
      search: String
      startDate: String
      endDate: String
    ): PushNotificationLogsResult!
      @auth(type: ADMIN, resource: "admin_users", action: "read")

    smsNotificationLogs(
      page: Int
      pageSize: Int
      status: String
      search: String
      startDate: String
      endDate: String
    ): SMSNotificationLogsResult!
      @auth(type: ADMIN, resource: "admin_users", action: "read")

    emailNotificationLogs(
      page: Int
      pageSize: Int
      status: String
      search: String
      startDate: String
      endDate: String
    ): EmailNotificationLogsResult!
      @auth(type: ADMIN, resource: "admin_users", action: "read")
  }
`;

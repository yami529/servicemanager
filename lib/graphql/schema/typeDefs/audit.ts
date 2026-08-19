export const auditTypeDefs = `#graphql
  type AuditLog {
    id: ID!
    eventType: String!
    timestamp: String!
    userId: Int
    username: String
    userType: String
    action: String
    entityType: String
    entityId: String
    entityName: String
    status: String
    details: String
    ipAddress: String
    deviceId: String
    source: String
  }

  type AuditLogsResult {
    logs: [AuditLog!]!
    total: Int!
  }

  type AuditLogEventTypeCount {
    eventType: String!
    count: Int!
  }

  type AuditLogStats {
    totalLogs: Int!
    logsToday: Int!
    topEventTypes: [AuditLogEventTypeCount!]!
  }

  extend type Query {
    auditLogs(
      limit: Int
      offset: Int
      eventType: String
      status: String
      userId: Int
      search: String
      startDate: String
      endDate: String
    ): AuditLogsResult! @auth(type: ADMIN, resource: "system_config", action: "read")
    auditLogStats: AuditLogStats! @auth(type: ADMIN, resource: "system_config", action: "read")
  }

  extend type Subscription {
    auditLogCreated: Boolean! @auth(type: ADMIN, resource: "system_config", action: "read")
  }
`;

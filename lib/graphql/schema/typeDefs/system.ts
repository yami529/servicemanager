export const systemTypeDefs = `#graphql
  type DatabaseConnection {
    id: ID!
    name: String!
    engine: String!
    host: String!
    port: Int!
    database: String!
    username: String!
    isReadOnly: Boolean!
    createdAt: String!
    updatedAt: String!
    lastTestedAt: String
    lastTestOk: Boolean
    lastTestMessage: String
  }

  input DatabaseConnectionInput {
    name: String!
    engine: String!
    host: String!
    port: Int!
    database: String!
    username: String!
    password: String
    isReadOnly: Boolean
  }

  enum CoreBankingAuthType {
    BASIC
    BEARER
  }

  type CoreBankingConnection {
    id: ID!
    name: String!
    username: String!
    baseUrl: String!
    isActive: Boolean!
    authType: CoreBankingAuthType!
    createdAt: String!
    updatedAt: String!
    lastTestedAt: String
    lastTestOk: Boolean
    lastTestMessage: String
    endpoints: [CoreBankingEndpoint!]!
  }

  input CoreBankingConnectionInput {
    name: String!
    username: String
    password: String
    baseUrl: String!
    isActive: Boolean
    authType: CoreBankingAuthType
    token: String
  }

  type CoreBankingEndpoint {
    id: ID!
    connectionId: Int!
    name: String!
    method: String!
    path: String!
    bodyTemplate: String
    responseSchema: JSON
    isActive: Boolean!
    createdAt: String!
    updatedAt: String!
  }

  input CoreBankingEndpointInput {
    connectionId: Int!
    name: String!
    method: String!
    path: String!
    bodyTemplate: String
    responseSchema: JSON
    isActive: Boolean
  }

  type DatabaseTable {
    schema: String!
    name: String!
  }

  type TableColumn {
    name: String!
    dataType: String!
    isNullable: Boolean
    defaultValue: String
  }

  type TableRow {
    values: [String!]!
  }

  type TableData {
    columns: [TableColumn!]!
    rows: [TableRow!]!
  }

  enum MigrationStatus {
    PENDING
    RUNNING
    COMPLETED
    FAILED
  }

  type Migration {
    id: ID!
    name: String!
    description: String
    sourceConnectionId: Int!
    sourceConnectionName: String!
    sourceQuery: String!
    targetTable: String!
    targetInsertQuery: String!
    status: MigrationStatus!
    lastRunAt: String
    lastRunSuccess: Boolean
    lastRunMessage: String
    lastRunRowsAffected: Int
    createdAt: String!
    updatedAt: String!
    isRecurring: Boolean!
    cronExpression: String
    nextRunAt: String
  }

  input MigrationInput {
    name: String!
    description: String
    sourceConnectionId: Int!
    sourceQuery: String!
    targetTable: String!
    targetInsertQuery: String!
  }

  type MigrationRunResult {
    ok: Boolean!
    message: String
    rowsAffected: Int
  }

  enum DuplicateStrategy {
    FAIL_ON_DUPLICATE
    SKIP_DUPLICATES
    UPDATE_EXISTING
  }

  type BackupCreator {
    userId: String!
    email: String!
    name: String!
  }

  type BackupTableStat {
    tableName: String!
    rowCount: Int!
  }

  type BackupCreateResult {
    filename: String!
    tables: [BackupTableStat!]!
    totalRows: Int!
    sizeBytes: String!
    createdAt: String!
  }

  type Backup {
    filename: String!
    sizeBytes: String!
    createdAt: String!
    storageUrl: String!
    type: String!
    createdBy: BackupCreator
  }

  type BackupSchedule {
    id: ID!
    enabled: Boolean!
    time: String!
    timeZone: String!
    isRunning: Boolean!
    lastRunAt: String
    lastRunDate: String
    createdAt: String!
    updatedAt: String!
  }

  type BackupTestResult {
    valid: Boolean!
    message: String!
    fileSize: String
    hasSchema: Boolean
    hasData: Boolean
    isPgDump: Boolean
    backupVersion: String
    currentVersion: String
    versionMatch: Boolean
    versionWarning: String
  }

  type TableRestoreSummary {
    tableName: String!
    beforeCount: Int!
    afterCount: Int!
    status: String!
    error: String
  }

  type RestoreSummary {
    success: Boolean!
    tables: [TableRestoreSummary!]!
    totalRowsRestored: Int!
    errors: [String!]!
  }

  type RestoreJob {
    jobId: String!
    status: String!
    result: RestoreSummary
    error: String
    createdAt: DateTime!
    updatedAt: DateTime!
  }

  type BackupVerificationTable {
    tableName: String!
    sourceCount: Int!
    backupCount: Int!
    match: Boolean!
    difference: Int!
  }

  type BackupVerificationResult {
    verified: Boolean!
    sourceTableCount: Int!
    backupTableCount: Int!
    sourceTotalRows: Int!
    backupTotalRows: Int!
    tables: [BackupVerificationTable!]!
    errors: [String!]!
    duration: Int!
  }

  input BackupScheduleInput {
    enabled: Boolean
    time: String
    timeZone: String
  }

  type TermsAndConditions {
    id: ID!
    filename: String!
    url: String!
    sizeBytes: String!
    createdAt: String!
    createdBy: BackupCreator
    isPublished: Boolean!
    isArchived: Boolean!
    publishedAt: String
  }

  type PrivacyPolicy {
    id: ID!
    filename: String!
    url: String!
    sizeBytes: String!
    createdAt: String!
    createdBy: BackupCreator
    isPublished: Boolean!
    isArchived: Boolean!
    publishedAt: String
  }

  type AppBanner {
    id: ID!
    url: String!
    context: MobileUserContext!
    sortOrder: Int!
    createdAt: String!
  }

  extend type Query {
    dbConnections: [DatabaseConnection!]! @auth(type: ADMIN, resource: "system_config", action: "read")
    dbConnection(id: ID!): DatabaseConnection @auth(type: ADMIN, resource: "system_config", action: "read")
    dbConnectionTables(id: ID!): [DatabaseTable!]! @auth(type: ADMIN, resource: "system_config", action: "read")
    dbConnectionTableData(id: ID!, schema: String!, table: String!): TableData! @auth(type: ADMIN, resource: "system_config", action: "read")
    previewSourceQuery(connectionId: Int!, query: String!): TableData! @auth(type: ADMIN, resource: "system_config", action: "read")
    appDatabaseTables: [DatabaseTable!]! @auth(type: ADMIN, resource: "system_config", action: "read")
    appTableColumns(table: String!): [TableColumn!]! @auth(type: ADMIN, resource: "system_config", action: "read")

    migrations: [Migration!]! @auth(type: ADMIN, resource: "system_config", action: "read")
    migration(id: ID!): Migration @auth(type: ADMIN, resource: "system_config", action: "read")

    coreBankingConnections: [CoreBankingConnection!]! @auth(type: ADMIN, resource: "system_config", action: "read")
    coreBankingConnection(id: ID!): CoreBankingConnection @auth(type: ADMIN, resource: "system_config", action: "read")
    coreBankingEndpoints(connectionId: Int!): [CoreBankingEndpoint!]! @auth(type: ADMIN, resource: "system_config", action: "read")
    coreBankingEndpoint(id: ID!): CoreBankingEndpoint @auth(type: ADMIN, resource: "system_config", action: "read")

    backups: [Backup!]! @auth(type: ADMIN, resource: "backups", action: "read")
    backupSchedule: BackupSchedule! @auth(type: ADMIN, resource: "backups", action: "read")
    restoreJobStatus(jobId: String!): RestoreJob! @auth(type: ADMIN, resource: "backups", action: "read")

    termsAndConditions: [TermsAndConditions!]! @auth(type: PUBLIC)
    latestTermsAndConditions: TermsAndConditions @auth(type: PUBLIC)
    privacyPolicies: [PrivacyPolicy!]! @auth(type: PUBLIC)
    latestPrivacyPolicy: PrivacyPolicy @auth(type: PUBLIC)
    appBanners(context: MobileUserContext!): [AppBanner!]! @auth(type: PUBLIC)
  }

  extend type Mutation {
    createDbConnection(input: DatabaseConnectionInput!): DatabaseConnection! @auth(type: ADMIN, resource: "system_config", action: "create")
    updateDbConnection(id: ID!, input: DatabaseConnectionInput!): DatabaseConnection! @auth(type: ADMIN, resource: "system_config", action: "update")
    deleteDbConnection(id: ID!): Boolean! @auth(type: ADMIN, resource: "system_config", action: "delete")
    testDbConnection(id: ID!): TestResult! @auth(type: ADMIN, resource: "system_config", action: "read")

    createCoreBankingConnection(input: CoreBankingConnectionInput!): CoreBankingConnection! @auth(type: ADMIN, resource: "system_config", action: "create")
    updateCoreBankingConnection(id: ID!, input: CoreBankingConnectionInput!): CoreBankingConnection! @auth(type: ADMIN, resource: "system_config", action: "update")
    deleteCoreBankingConnection(id: ID!): Boolean! @auth(type: ADMIN, resource: "system_config", action: "delete")
    testCoreBankingConnection(id: ID!): TestResult! @auth(type: ADMIN, resource: "system_config", action: "read")
    testCoreBankingEndpoint(id: ID!, variablesJson: String): TestResult! @auth(type: ADMIN, resource: "system_config", action: "read")
    createCoreBankingEndpoint(input: CoreBankingEndpointInput!): CoreBankingEndpoint! @auth(type: ADMIN, resource: "system_config", action: "create")
    updateCoreBankingEndpoint(id: ID!, input: CoreBankingEndpointInput!): CoreBankingEndpoint! @auth(type: ADMIN, resource: "system_config", action: "update")
    deleteCoreBankingEndpoint(id: ID!): Boolean! @auth(type: ADMIN, resource: "system_config", action: "delete")

    createMigration(input: MigrationInput!): Migration! @auth(type: ADMIN)
    updateMigration(id: ID!, input: MigrationInput!): Migration! @auth(type: ADMIN)
    deleteMigration(id: ID!): Boolean! @auth(type: ADMIN)
    runMigration(id: ID!, duplicateStrategy: DuplicateStrategy): MigrationRunResult! @auth(type: ADMIN)
    scheduleMigration(id: ID!, cron: String!): Migration! @auth(type: ADMIN)
    unscheduleMigration(id: ID!): Migration! @auth(type: ADMIN)

    createBackup: BackupCreateResult! @auth(type: ADMIN, resource: "backups", action: "create")
    testBackup(filename: String!): BackupTestResult! @auth(type: ADMIN, resource: "backups", action: "read")
    verifyBackup(filename: String!): BackupVerificationResult! @auth(type: ADMIN, resource: "backups", action: "read")
    restoreBackup(filename: String!): RestoreJob! @auth(type: ADMIN, resource: "backups", action: "restore")
    deleteBackup(filename: String!): Boolean! @auth(type: ADMIN, resource: "backups", action: "delete")
    updateBackupSchedule(input: BackupScheduleInput!): BackupSchedule! @auth(type: ADMIN, resource: "backups", action: "create")

    uploadTermsAndConditions(file: Upload!): TermsAndConditions! @auth(type: ADMIN)
    publishTermsAndConditions(id: ID!): TermsAndConditions! @auth(type: ADMIN)
    uploadPrivacyPolicy(file: Upload!): PrivacyPolicy! @auth(type: ADMIN)
    publishPrivacyPolicy(id: ID!): PrivacyPolicy! @auth(type: ADMIN)
    uploadBanner(file: Upload!, context: MobileUserContext!): AppBanner! @auth(type: ADMIN)
    deleteBanner(id: ID!): Boolean! @auth(type: ADMIN)
  }

  extend type Subscription {
    restoreJobUpdated(jobId: String!): RestoreJob! @auth(type: ADMIN, resource: "backups", action: "read")
    migrationUpdated: Boolean! @auth(type: ADMIN)
  }
`;

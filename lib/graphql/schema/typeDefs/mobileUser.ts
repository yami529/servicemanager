export const mobileUserTypeDefs = `#graphql
  type Account {
    id: ID!
    context: MobileUserContext!
    accountNumber: String!
    accountName: String
    accountType: String
    currency: String!
    categoryId: String
    categoryName: String
    accountStatus: String
    holderName: String
    nickName: String
    balance: String
    workingBalance: String
    frozen: Boolean!
    isHidden: Boolean!
    isPrimary: Boolean!
    isActive: Boolean!
    qrPayload: String
    nib: String
    nuit: String
    nuib: String
    swiftCode: String
    mobileUserId: String!
    createdAt: String!
    updatedAt: String!
  }

  type DeregisteredByClient {
    id: String!
    name: String!
  }

  type AccountCategory {
    id: ID!
    category: String!
    categoryName: String
    displayToMobile: Boolean!
    dailyLimit: Float!
    weeklyLimit: Float!
    monthlyLimit: Float!
    createdAt: String!
    updatedAt: String!
    approvalLock: EntityLock
  }

  type TransactionTypeLimit {
    id: ID!
    categoryId: String!
    transactionType: LimitTransactionType!
    maxTransactionAmount: Float!
    dailyLimit: Float!
    weeklyLimit: Float!
    monthlyLimit: Float!
  }

  enum LimitTransactionType {
    FDH_BANK
    EXTERNAL_BANK
    FDH_WALLET
    EXTERNAL_WALLET
    SELF
    BILLERS
  }

  type AccountLookupResult {
    accountNumber: String!
    customerName: String!
    balance: String
    status: String!
    billerDetails: JSON
  }

  type BankAccountLookupResult {
    success: Boolean!
    message: String!
    accountNumber: String!
    holderName: String
    accountStatus: String
    currency: String
    categoryId: String
    categoryName: String
  }

  type WalletAccountLookupResult {
    success: Boolean!
    message: String!
    phoneNumber: String!
    holderName: String
    accountStatus: String
  }

  type AccountsUpdatePayload {
    userId: ID!
    accounts: [Account!]!
    timestamp: String!
  }

  type MobileUser {
    id: ID!
    context: MobileUserContext!
    username: String
    phoneNumber: String
    customerNumber: String
    accounts: [Account!]!
    primaryAccount: Account
    profile: MobileUserProfile
    walletTier: MobileUserWalletTier
    isActive: Boolean!
    isBlocked: Boolean!
    isDeregistered: Boolean!
    deregisteredAt: DateTime
    deregisteredBy: String
    deregisteredByAdmin: AdminWebUser
    deregisteredByClient: DeregisteredByClient
    blockedAt: DateTime
    blockedBy: Int
    blockReason: String
    onboardedBy: Int
    onboardedByAdmin: AdminWebUser
    registeredAtBranch: BranchLocation
    hasSecret: Boolean!
    allowMultiSession: Boolean!
    merchant: Merchant
    createdAt: String!
    updatedAt: String!
    approvalLock: EntityLock
  }

  type MobileUsersResult {
    data: [MobileUser!]!
    pagination: Pagination!
  }

  type MobileUserDevicesResult {
    data: [MobileDevice!]!
    pagination: Pagination!
  }

  type MobileUserAccountsResult {
    data: [Account!]!
    pagination: Pagination!
  }

  type BeneficiariesResult {
    data: [Beneficiary!]!
    pagination: Pagination!
  }

  type MobileUserWalletTier {
    id: Int!
    name: String!
    position: Int!
    isDefault: Boolean!
    allowSelfRegistration: Boolean!
    allowSelfUpgradeTo: Boolean!
    maximumBalance: Float!
    maxTransactionAmount: Float!
    dailyTransactionLimit: Float!
    monthlyTransactionLimit: Float!
  }

  type MobileUserProfile {
    id: ID!
    mobileUserId: Int!
    firstName: String
    lastName: String
    email: String
    phone: String
    secondaryPhone: String
    dateOfBirth: DateTime
    gender: String
    address: String
    city: String
    country: String
    zip: String
    occupation: String
    employerName: String
    sourceOfFunds: String
    idType: String
    idNumber: String
    idImage: String
    profileImageUrl: String
    createdAt: String!
    updatedAt: String!
  }

  type MobileDevice {
    id: ID!
    name: String
    model: String
    os: String
    deviceId: String
    credentialId: String!
    transports: [String!]
    fcmToken: String
    isActive: Boolean!
    isPrimary: Boolean!
    pushEnabled: Boolean!
    lastUsedAt: String
    createdAt: String!
    updatedAt: String!
  }

  type DeviceSession {
    id: ID!
    deviceId: String!
    lastActivityAt: String!
    createdAt: String!
    expiresAt: String!
    ipAddress: String
    userAgent: String
  }

  type MyDevice {
    id: ID!
    deviceId: String!
    name: String
    model: String
    os: String
    isActive: Boolean!
    isPrimary: Boolean!
    isCurrent: Boolean!
    isDenied: Boolean!
    pushEnabled: Boolean!
    lastUsedAt: String
    credentialId: String
    createdAt: String!
    updatedAt: String!
    activeSessions: [MySession!]!
  }

  type MySession {
    id: ID!
    deviceId: String!
    lastActivityAt: String!
    createdAt: String!
    expiresAt: String!
    ipAddress: String
    isActive: Boolean!
    isCurrent: Boolean!
  }

  type ValidateBeneficiaryResult {
    success: Boolean!
    accountName: String
    message: String
  }

  type Beneficiary {
    id: ID!
    userId: Int!
    user: MobileUser
    name: String!
    beneficiaryType: String!
    accountNumber: String
    externalBank: ExternalBank
    externalBankType: ExternalBankType
    externalBankId: String
    description: String
    isActive: Boolean!
    createdAt: String!
    updatedAt: String!
  }

  type AccountAlertSettings {
    id: ID!
    mobileUserId: Int!
    accountNumber: String!
    lowBalanceEnabled: Boolean!
    lowBalanceThreshold: String
    lowBalanceChannels: [NotificationChannel!]!
    largeTransactionEnabled: Boolean!
    largeTransactionThreshold: String
    largeTransactionChannels: [NotificationChannel!]!
    largeTransactionDebitOnly: Boolean!
    alertUnusualLocation: Boolean!
    alertMultipleFailedAttempts: Boolean!
    alertNewDeviceTransaction: Boolean!
    suspiciousActivityChannels: [NotificationChannel!]!
    paymentDueEnabled: Boolean!
    paymentDueChannels: [NotificationChannel!]!
    paymentReminderInterval: PaymentReminderInterval!
    loginAlertMode: LoginAlertMode!
    loginAlertChannels: [NotificationChannel!]!
    quietHoursEnabled: Boolean!
    quietHoursStart: String
    quietHoursEnd: String
    createdAt: String!
    updatedAt: String!
  }

  type AccountAlert {
    id: ID!
    mobileUserId: Int!
    accountNumber: String
    alertType: AlertType!
    alertData: JSON!
    status: AlertStatus!
    channelsSent: [NotificationChannel!]!
    sentAt: String
    deliveryStatus: JSON
    acknowledgedAt: String
    userAction: UserAction
    triggeredAt: String!
    createdAt: String!
    updatedAt: String!
  }

  type SuspiciousActivityLog {
    id: ID!
    alertId: Int
    mobileUserId: Int!
    accountNumber: String
    suspicionReason: SuspicionReason!
    riskScore: Int!
    detectionDetails: JSON!
    relatedTransactionIds: [String!]!
    deviceId: String
    ipAddress: String
    location: String
    isResolved: Boolean!
    resolvedAt: String
    resolutionAction: ResolutionAction
    adminNotes: String
    detectedAt: String!
    createdAt: String!
  }

  type AccountAlertsResult {
    alerts: [AccountAlert!]!
    totalCount: Int!
  }

  type LoginResult {
    success: Boolean!
    user: MobileUser
    token: String
    secret: String
    message: String
    devicePending: Boolean!
    requiresVerification: Boolean
    verificationMethod: String
    maskedContact: String
    verificationToken: String
    requiresApproval: Boolean
    appStructure: [AppScreen!]
  }
  
  type VerifyDeviceOtpResult {
    success: Boolean!
    token: String!
    secret: String
    user: MobileUser
    device: MobileDevice
    message: String
    appStructure: [AppScreen!]
  }
  
  type DeviceLoginAttempt {
    id: ID!
    mobileUserId: Int
    username: String
    context: String
    deviceId: String
    deviceName: String
    deviceModel: String
    deviceOs: String
    ipAddress: String
    location: String
    attemptType: String!
    status: String!
    failureReason: String
    otpCode: String
    otpSentTo: String
    otpSentAt: String
    otpExpiresAt: String
    otpVerifiedAt: String
    otpAttempts: Int!
    verificationToken: String
    attemptedAt: String!
    mobileUser: MobileUser
  }
  
  type LoginAttemptsResult {
    data: [DeviceLoginAttempt!]!
    pagination: Pagination!
  }

  type MobileUserResponse {
    success: Boolean!
    message: String
    user: MobileUser
    token: String
    appStructure: [AppScreen!]
  }

  type PasswordVerificationResult {
    success: Boolean!
    message: String!
  }

  type ResetMobileUserPasswordResult {
    success: Boolean!
    tempPassword: String!
    message: String
  }

  type RotateTokenResult {
    success: Boolean!
    token: String
    message: String
  }

  enum BeneficiaryType {
    FDH_BANK
    EXTERNAL_BANK
    FDH_WALLET
    EXTERNAL_WALLET
    AIRTEL_AIRTIME
    TNM_AIRTIME
    SELF
    REGISTER_GENERAL
    BWB_POSTPAID
    LWB_POSTPAID
    SRWB_POSTPAID
    SRWB_PREPAID
    MASM
    TNM_BUNDLES
  }

  enum ExternalBankType {
    WALLET
    BANK
  }

  type ExternalBank {
    id: ID!
    name: String!
    code: String!
    institutionCode: String
    type: ExternalBankType!
    isActive: Boolean!
    createdAt: String!
    updatedAt: String!
    approvalLock: EntityLock
  }

  enum DeviceApprovalStatus {
    APPROVED
    DENIED
  }

  type DeviceApprovalResult {
    deviceId: String!
    status: DeviceApprovalStatus!
    message: String
  }

  type NotificationSettings {
    smsNotifications: Boolean!
    emailNotifications: Boolean!
    pushNotifications: Boolean!
  }

  type RevokeSessionsResult {
    success: Boolean!
    message: String
  }

  type ChangePasswordResult {
    success: Boolean!
    message: String!
  }

  type InitiatePasswordResetResult {
    success: Boolean!
    message: String!
    resetToken: String
    otpSentTo: String
  }

  type VerifyResetOTPResult {
    success: Boolean!
    message: String!
    verifiedToken: String
  }

  type CompletePasswordResetResult {
    success: Boolean!
    message: String!
    token: String
  }

  type TriggerAccountDiscoveryResult {
    success: Boolean!
    message: String
    accountsAdded: Int!
    accountsDeactivated: Int!
  }

  type PasskeyRegistrationResult {
    success: Boolean!
    device: MobileDevice
  }

  input SecureRotateTokenInput {
    currentToken: String!
    deviceId: String!
  }

  input CreateMobileUserInput {
    context: MobileUserContext!
    username: String
    phoneNumber: String
    passwordHash: String
  }
  
  input CreateWalletUserInput {
    phoneNumber: String!
    walletTierId: Int!
    firstName: String
    lastName: String
    email: String
    idNumber: String
    idImage: String
    dateOfBirth: DateTime
    occupation: String
    employerName: String
    sourceOfFunds: String
    autoApproveKyc: Boolean
  }
  
  type CreateWalletUserResult {
    user: MobileUser!
    tempPassword: String!
  }

  input UpdateMobileUserInput {
    id: ID!
    isActive: Boolean
  }

  input BlockMobileUserInput {
    userId: ID!
    reason: String
  }

  input ResetMobileUserPasswordInput {
    userId: ID!
    resetMemorableWord: Boolean
  }

  input LoginInput {
    username: String!
    password: String!
    context: MobileUserContext!
    deviceId: String!
    deviceName: String!
    ipAddress: String
    location: String
    deviceModel: String
    deviceOs: String
  }

input CreateAccountCategoryInput {
  category: String!
  categoryName: String
  displayToMobile: Boolean
  dailyLimit: Float
  weeklyLimit: Float
  monthlyLimit: Float
}

 input UpdateAccountCategoryInput {
  id: ID!
  category: String
  categoryName: String
  displayToMobile: Boolean
  dailyLimit: Float
  weeklyLimit: Float
  monthlyLimit: Float
}

  input TransactionTypeLimitEntryInput {
    categoryId: String!
    transactionType: LimitTransactionType!
    maxTransactionAmount: Float
    dailyLimit: Float
    weeklyLimit: Float
    monthlyLimit: Float
  }

  input UpdateTransactionTypeLimitsInput {
    entries: [TransactionTypeLimitEntryInput!]!
  }

  type UpdateTransactionTypeLimitsResult {
    success: Boolean!
    limits: [TransactionTypeLimit!]!
  }

  input CreateMobileUserProfileInput {
    mobileUserId: Int!
    firstName: String
    lastName: String
    email: String
    phone: String
    secondaryPhone: String
    address: String
    city: String
    country: String
    zip: String
    profileImageUrl: String
  }

  input UpdateMobileUserProfileInput {
    mobileUserId: ID!
    firstName: String
    lastName: String
    email: String
    phone: String
    secondaryPhone: String
    address: String
    city: String
    country: String
    zip: String
    profileImageUrl: String
    dateOfBirth: DateTime
    gender: String
    occupation: String
    employerName: String
    sourceOfFunds: String
  }

  input BeneficiaryInput {
    userId: Int
    name: String!
    beneficiaryType: String!
    accountNumber: String
    externalBankId: String
    externalBankType: ExternalBankType
    description: String
    isActive: Boolean
    confirmationToken: String
  }

  input AccountAlertSettingsInput {
    accountNumber: String!
    lowBalanceEnabled: Boolean
    lowBalanceThreshold: String
    lowBalanceChannels: [NotificationChannel!]
    largeTransactionEnabled: Boolean
    largeTransactionThreshold: String
    largeTransactionChannels: [NotificationChannel!]
    largeTransactionDebitOnly: Boolean
    alertUnusualLocation: Boolean
    alertMultipleFailedAttempts: Boolean
    alertNewDeviceTransaction: Boolean
    suspiciousActivityChannels: [NotificationChannel!]
    paymentDueEnabled: Boolean
    paymentDueChannels: [NotificationChannel!]
    paymentReminderInterval: PaymentReminderInterval
    loginAlertMode: LoginAlertMode
    loginAlertChannels: [NotificationChannel!]
    quietHoursEnabled: Boolean
    quietHoursStart: String
    quietHoursEnd: String
  }

  input NotificationSettingsInput {
    smsNotifications: Boolean
    emailNotifications: Boolean
    pushNotifications: Boolean
  }

  input ValidateBeneficiaryInput {
    accountNumber: String
    beneficiaryType: String!
    phoneNumber: String
    bankCode: String
  }

  input UpdateMyProfileInput {
    firstName: String
    lastName: String
    email: String
    phone: String
    secondaryPhone: String
    address: String
    city: String
    country: String
    zip: String
    profileImageUrl: String
  }

  input ChangePasswordInput {
    oldPassword: String!
    newPassword: String!
    confirmPassword: String!
    verifiedToken: String!
  }

  input InitiatePasswordResetInput {
    username: String!
    secret: String
    context: MobileUserContext!
    phoneNumber: String
    deviceId: String!
    deviceName: String
  }

  input VerifyResetOTPInput {
    resetToken: String!
    otp: String!
    deviceId: String!
  }

  input CompletePasswordResetInput {
    verifiedToken: String!
    newPassword: String!
    deviceId: String!
  }

  extend type Query {
    me: MobileUser @auth(type: MOBILE_USER)
    mobileUser(id: ID!): MobileUser @auth(type: ADMIN, resource: "mobile_users", action: "read")
    mobileUsers(page: Int, pageSize: Int, search: String, context: MobileUserContext, customerNumber: String, status: String, createdFrom: String, createdTo: String): MobileUsersResult! @auth(type: ADMIN, resource: "mobile_users", action: "read")
    mobileUserDevices(userId: ID!, page: Int, pageSize: Int, search: String): MobileUserDevicesResult! @auth(type: ADMIN, resource: "mobile_users", action: "read")
    mobileUserAccounts(userId: ID!, page: Int, pageSize: Int, search: String, status: String, category: String): MobileUserAccountsResult! @auth(type: ADMIN, resource: "mobile_users", action: "read")
    allMobileUserAccounts(context: MobileUserContext, page: Int, pageSize: Int, search: String, status: String, category: String): MobileUserAccountsResult! @auth(type: ADMIN, resource: "mobile_users", action: "read")
    mobileUserAccount(accountNumber: String!): Account @auth(type: ADMIN, resource: "mobile_users", action: "read")
    activeSessions(userId: ID!): [DeviceSession!]! @auth(type: ADMIN, resource: "mobile_users", action: "read")
    loginAttempts(page: Int, pageSize: Int, search: String, status: String): LoginAttemptsResult! @auth(type: ADMIN, resource: "mobile_users", action: "read")
    accountCategories: [AccountCategory!]! @auth(type: EITHER)
    accountCategory(id: ID!): AccountCategory @auth(type: EITHER)
    transactionTypeLimits: [TransactionTypeLimit!]! @auth(type: ADMIN)
    
    # Mobile
    myDevices: [MyDevice!]! @auth(type: MOBILE_USER)
    myDevice(deviceId: String!): MyDevice @auth(type: MOBILE_USER)
    mySessions: [MySession!]! @auth(type: MOBILE_USER)
    myProfile: MobileUserProfile @auth(type: MOBILE_USER)
    myAccounts: [Account!]! @auth(type: MOBILE_USER)
    myPrimaryAccount: Account @auth(type: MOBILE_USER)
    myBeneficiaries(type: String): [Beneficiary!]! @auth(type: MOBILE_USER)
    beneficiaries(userId: ID!, type: String): [Beneficiary!]! @auth(type: EITHER)
    beneficiariesPaginated(userId: ID!, type: String, page: Int, pageSize: Int, search: String): BeneficiariesResult! @auth(type: EITHER)
    allBeneficiaries(type: String): [Beneficiary!]! @auth(type: ADMIN)
    beneficiary(id: ID!): Beneficiary @auth(type: EITHER)
    myNotificationSettings: NotificationSettings! @auth(type: MOBILE_USER)
    
    accountAlertSettings(accountNumber: String!): AccountAlertSettings @auth(type: EITHER)
    accountAlerts(accountNumber: String, alertType: AlertType, startDate: String, endDate: String, limit: Int, offset: Int): AccountAlertsResult! @auth(type: EITHER)
    suspiciousActivities(mobileUserId: Int, isResolved: Boolean, limit: Int, offset: Int): [SuspiciousActivityLog!]! @auth(type: EITHER)
    
    bankAccountLookup(accountNumber: String!): BankAccountLookupResult! @auth(type: MOBILE_USER)
    walletAccountLookup(phoneNumber: String!): WalletAccountLookupResult! @auth(type: MOBILE_USER)
    
    externalBanks: [ExternalBank!]! @auth(type: EITHER)
    externalBankProviders: [ExternalBank!]! @auth(type: EITHER)
    externalWalletProviders: [ExternalBank!]! @auth(type: EITHER)
  }

  extend type Mutation {
    login(input: LoginInput!): LoginResult! @auth(type: PUBLIC)
    createMobileUser(input: CreateMobileUserInput!): MobileUser! @auth(type: ADMIN, resource: "mobile_users", action: "create")
    createWalletUser(input: CreateWalletUserInput!): CreateWalletUserResult! @auth(type: ADMIN, resource: "mobile_users", action: "create")
    updateMobileUser(input: UpdateMobileUserInput!): MobileUser! @auth(type: ADMIN, resource: "mobile_users", action: "update")
    blockMobileUser(input: BlockMobileUserInput!): MobileUser! @auth(type: ADMIN, resource: "mobile_users", action: "update")
    unblockMobileUser(userId: ID!): MobileUser! @auth(type: ADMIN, resource: "mobile_users", action: "update")
    deregisterMobileUser(userId: ID!): MobileUser! @auth(type: ADMIN, resource: "mobile_users", action: "update")
    resetMobileUserPassword(input: ResetMobileUserPasswordInput!): ResetMobileUserPasswordResult! @auth(type: ADMIN)
    
    createAccountCategory(input: CreateAccountCategoryInput!): AccountCategory! @auth(type: ADMIN)
    updateAccountCategory(input: UpdateAccountCategoryInput!): AccountCategory! @auth(type: ADMIN)
    deleteAccountCategory(id: ID!): Boolean! @auth(type: ADMIN)
    updateTransactionTypeLimits(input: UpdateTransactionTypeLimitsInput!): UpdateTransactionTypeLimitsResult! @auth(type: ADMIN)
    
    createMobileUserProfile(input: CreateMobileUserProfileInput!): MobileUserProfile! @auth(type: EITHER)
    updateMobileUserProfile(input: UpdateMobileUserProfileInput!): MobileUserProfile! @auth(type: EITHER)
    deleteMobileUserProfile(mobileUserId: ID!): Boolean! @auth(type: EITHER)
    
    createBeneficiary(input: BeneficiaryInput!): Beneficiary! @auth(type: EITHER)
    updateBeneficiary(id: ID!, input: BeneficiaryInput!): Beneficiary! @auth(type: EITHER)
    deleteBeneficiary(id: ID!): Boolean! @auth(type: EITHER)
    toggleBeneficiaryStatus(id: ID!): Beneficiary! @auth(type: EITHER)
    validateBeneficiary(input: ValidateBeneficiaryInput!): ValidateBeneficiaryResult! @auth(type: MOBILE_USER)
    
    updateAccountAlertSettings(settings: AccountAlertSettingsInput!): AccountAlertSettings! @auth(type: EITHER)
    acknowledgeAlert(alertId: ID!, action: UserAction): Boolean! @auth(type: EITHER)
    testAlert(accountNumber: String!, alertType: AlertType!): Boolean! @auth(type: EITHER)
    resolveSuspiciousActivity(logId: ID!, action: ResolutionAction!, adminNotes: String): Boolean! @auth(type: ADMIN)
    updateMyNotificationSettings(input: NotificationSettingsInput!): NotificationSettings! @auth(type: MOBILE_USER)
    
    updateMyProfile(input: UpdateMyProfileInput!): MobileUserProfile! @auth(type: MOBILE_USER)
    revokeMyDevice(deviceId: String!): Boolean! @auth(type: MOBILE_USER)
    renameMyDevice(deviceId: String!, name: String!): MyDevice! @auth(type: MOBILE_USER)
    approveMyDevice(deviceId: String!): Boolean! @auth(type: MOBILE_USER)
    denyMyDevice(deviceId: String!): Boolean! @auth(type: MOBILE_USER)
    disableMyDevice(deviceId: String!): Boolean! @auth(type: MOBILE_USER)
    enableMyDevice(deviceId: String!): Boolean! @auth(type: MOBILE_USER)
    toggleMultiDeviceSession(enabled: Boolean!): Boolean! @auth(type: MOBILE_USER)
    revokeMySession(sessionId: String!): Boolean! @auth(type: MOBILE_USER)
    revokeAllMyOtherSessions: RevokeSessionsResult! @auth(type: MOBILE_USER)
    changePassword(input: ChangePasswordInput!): ChangePasswordResult! @auth(type: MOBILE_USER)
    
    initiatePasswordReset(input: InitiatePasswordResetInput!): InitiatePasswordResetResult! @auth(type: PUBLIC)
    verifyResetOTP(input: VerifyResetOTPInput!): VerifyResetOTPResult! @auth(type: PUBLIC)
    completePasswordReset(input: CompletePasswordResetInput!): CompletePasswordResetResult! @auth(type: PUBLIC)
    
    secureRotateUserToken(input: SecureRotateTokenInput!): RotateTokenResult! @auth(type: PUBLIC)
    revokeAllUserSessions(userId: ID!): RevokeSessionsResult! @auth(type: ADMIN, resource: "mobile_users", action: "update")
    revokeDeviceSessions(userId: ID!, deviceId: String!): RevokeSessionsResult! @auth(type: ADMIN, resource: "mobile_users", action: "update")
    
    linkAccountToUser(userId: ID!, accountNumber: String!, accountName: String, accountType: String, isPrimary: Boolean): Account! @auth(type: EITHER)
    unlinkAccountFromUser(userId: ID!, accountId: ID!): Boolean! @auth(type: EITHER)
    setPrimaryAccount(userId: ID!, accountId: ID!): Boolean! @auth(type: EITHER)
    updateAccount(accountId: ID!, accountName: String, accountType: String): Account! @auth(type: EITHER)
    setAccountNickname(accountId: ID!, nickName: String!): Account! @auth(type: EITHER)
    freezeAccount(accountId: ID!): Account! @auth(type: EITHER)
    unfreezeAccount(accountId: ID!): Account! @auth(type: EITHER)
    hideAccount(accountId: ID!): Account! @auth(type: EITHER)
    unhideAccount(accountId: ID!): Account! @auth(type: EITHER)
    
    verifyDeviceOtp(verificationToken: String!, otpCode: String!): VerifyDeviceOtpResult! @auth(type: PUBLIC)
    resendDeviceOtp(verificationToken: String!): Boolean! @auth(type: PUBLIC)
    triggerAccountDiscovery(userId: ID!): TriggerAccountDiscoveryResult! @auth(type: ADMIN, resource: "mobile_users", action: "update")
    
    registerPasskeyStart(username: String!, context: MobileUserContext!): String! @auth(type: PUBLIC)
    registerPasskeyComplete(username: String!, context: MobileUserContext!, response: String!, deviceInfo: String): PasskeyRegistrationResult! @auth(type: PUBLIC)
    loginWithPasskeyStart(username: String!, context: MobileUserContext!): String! @auth(type: PUBLIC)
    loginWithPasskeyComplete(username: String!, context: MobileUserContext!, response: String!): LoginResult! @auth(type: PUBLIC)
    
    revokeDevice(deviceId: ID!): Boolean! @auth(type: ADMIN, resource: "mobile_users", action: "update")
    approveDevice(deviceId: ID!): Boolean! @auth(type: ADMIN, resource: "mobile_users", action: "update")
    deleteDevice(deviceId: ID!): Boolean! @auth(type: ADMIN, resource: "mobile_users", action: "update")
    requestPrimaryDeviceOtp(deviceId: String!): OtpVerificationResponse! @auth(type: MOBILE_USER)
    setPrimaryDevice(deviceId: String!, otpCode: String!, verificationToken: String!): MobileDevice! @auth(type: MOBILE_USER)
    
    verifyPassword(password: String!): PasswordVerificationResult! @auth(type: MOBILE_USER)
    setMemoWord(memoWord: String!, verifiedToken: String): MobileUserResponse! @auth(type: MOBILE_USER)
  }

  extend type Subscription {
    mobileUserCreated: MobileUser! @auth(type: ADMIN, resource: "mobile_users", action: "read")
    mobileUserUpdated: MobileUser! @auth(type: ADMIN, resource: "mobile_users", action: "read")
    deviceApprovalStatus(deviceId: String!): DeviceApprovalResult! @auth(type: PUBLIC)
    accountsUpdated(userId: ID!): AccountsUpdatePayload! @auth(type: EITHER)
    beneficiariesUpdated(userId: ID!): [Beneficiary!]! @auth(type: EITHER)
    appStructureUpdated: [AppScreen!]! @auth(type: PUBLIC)
    loginAttemptRecorded: Boolean! @auth(type: ADMIN, resource: "mobile_users", action: "read")
  }
`;

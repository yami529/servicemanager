export const coreTypeDefs = `#graphql
  enum AuthType {
    PUBLIC
    MOBILE_USER
    ADMIN
    EITHER
  }

  directive @auth(type: AuthType!, resource: String, action: String) on FIELD_DEFINITION

  type Query {
    _empty: String @auth(type: PUBLIC)
  }

  type Mutation {
    _empty: String @auth(type: PUBLIC)
  }

  type Subscription {
    _empty: String @auth(type: PUBLIC)
  }

  scalar JSON
  scalar DateTime
  scalar Decimal
  scalar Upload

  # Generic OTP flow (authenticated mobile users)
  enum OtpPurpose {
    TRANSFER
    PASSWORD_CHANGE
    MEMO_WORD
    PASSWORD_RESET
    MERCHANT_PAYMENT
    QR_PAYMENT
  }

  type OtpRequestResult {
    success: Boolean!
    message: String!
  }

  type OtpVerifyResult {
    success: Boolean!
    verifiedToken: String
    message: String!
  }

  type OtpVerificationResponse {
    success: Boolean!
    verificationToken: String
    maskedContact: String
    verificationMethod: String
  }

  enum MobileUserContext {
    MOBILE_BANKING
    WALLET
    VILLAGE_BANKING
    AGENT
    MERCHANT
  }

  enum AlertType {
    LOW_BALANCE
    LARGE_TRANSACTION
    SUSPICIOUS_ACTIVITY
    PAYMENT_DUE
    ACCOUNT_LOGIN
  }

  enum NotificationChannel {
    PUSH
    SMS
    EMAIL
  }

  enum AlertStatus {
    PENDING
    SENT
    FAILED
    ACKNOWLEDGED
  }

  enum SuspicionReason {
    UNUSUAL_LOCATION
    MULTIPLE_FAILED_ATTEMPTS
    NEW_DEVICE_TRANSACTION
  }

  enum PaymentType {
    BILL
    LOAN
    SUBSCRIPTION
    RECURRING
  }

  enum PaymentReminderInterval {
    ONE_WEEK
    THREE_DAYS
    ONE_DAY
  }

  enum LoginAlertMode {
    EVERY_LOGIN
    NEW_DEVICE
    NEW_LOCATION
  }

  enum LoginMethod {
    PASSWORD
    BIOMETRIC
    PASSKEY
    OTP
  }

  enum UserAction {
    DISMISSED
    THIS_WAS_ME
    REPORT_FRAUD
    QUICK_PAY
  }

  enum ResolutionAction {
    CONFIRMED_LEGITIMATE
    FRAUD_REPORTED
    ACCOUNT_LOCKED
  }

  type PageInfo {
    hasNextPage: Boolean!
    hasPreviousPage: Boolean!
    currentPage: Int!
    totalPages: Int!
  }

  type Pagination {
    page: Int!
    pageSize: Int!
    total: Int!
    totalPages: Int!
  }

  type TestResult {
    ok: Boolean!
    message: String

    # Optional HTTP request/response details (used by core banking tests)
    url: String
    method: String
    requestHeadersJson: String
    requestBody: String
    statusCode: Int
    statusText: String
    responseBody: String
  }
`;

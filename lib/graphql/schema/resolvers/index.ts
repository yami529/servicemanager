import { mobileUserResolvers } from "./mobileUser";
import { adminWebUserResolvers, adminWebUserFieldResolvers } from "./adminWebUser";
import { subscriptionResolvers } from "./subscription";
import { databaseConnectionResolvers } from "./databaseConnection";
import { migrationResolvers } from "./migration";
import { authResolvers } from "./auth";
import { coreBankingConnectionResolvers } from "./coreBankingConnection";
import { coreBankingEndpointResolvers } from "./coreBankingEndpoint";
import { beneficiaryResolvers } from "./beneficiary";
import { passkeyResolvers } from "./passkey";
import { backupResolvers } from "./backup";
import { migrationSchedulingResolvers } from "./migrationScheduling";
import { mobileUserAccountResolvers } from "./mobileUserAccount";
import { deviceVerificationResolvers } from "./deviceVerification";
import { loginAttemptResolvers } from "./loginAttempt";
import { accountCategoryResolvers } from "./accountCategory";
import { transactionTypeLimitResolvers } from "./transactionTypeLimit";
import { notificationChannelConfigResolvers } from "./notificationChannelConfig";
import { mobileUserProfileResolvers } from "./mobileUserProfile";
import { tokenRotationResolvers } from "./tokenRotation";
import { formsResolvers } from "./forms";
import { appScreenResolvers } from "./appScreen";
import { mobileResolvers } from "./mobile";
import { passwordResetResolvers } from "./passwordReset";
import { transactionResolvers } from "./transaction";
import { accountAlertResolvers } from "./accountAlert";
import { workflowResolvers } from "./workflow";
import { workflowStepResolvers } from "./workflowStep";
import { workflowExecutionResolvers } from "./workflowExecution";
import { billersResolvers } from "./billers";
import { walletTierResolvers } from "./walletTier";
import { merchantResolvers } from "./merchant";
import { checkbookRequestResolvers } from "./checkbookRequest";
import { pushNotificationResolvers, pushNotificationFieldResolvers } from "./pushNotification";
import { notificationLogResolvers } from "./notificationLog";
import { backupScheduleResolvers } from "./backupSchedule";
import { airtimeResolvers } from "./airtime";
import { deviceManagementResolvers } from "./deviceManagement";
import { changePasswordResolvers } from "./changePassword";
import { statementResolvers } from "./statement";
import { checkbookResolvers } from "./checkbook";
import { passwordResolvers } from "./password";
import { ticketsResolvers } from "./tickets";
import { mobileTicketsResolvers } from "./mobileTickets";
import { externalBanksResolvers } from "./externalBanks";
import { branchLocationResolvers, branchLocationFieldResolvers } from "./branchLocation";
import { faqResolvers } from "./faq";
import { exchangeRateResolvers } from "./exchangeRate";
import { scheduledPaymentResolvers } from "./scheduledPayment";
import { subscriptionPaymentResolvers } from "./subscriptionPayment";
import { termsResolvers } from "./terms";
import { privacyResolvers } from "./privacy";
import { bannerResolvers } from "./banner";
import { mobileUserKYCResolvers } from "./mobileUserKyc";
import { registrationResolvers } from "./registration";
import { bankAccountLookupResolvers } from "./bankAccountLookup";
import { auditLogResolvers } from "./auditLog";
import { walletAccountLookupResolvers } from "./walletAccountLookup";
import { roleResolvers } from "./role";
import { cardlessWithdrawalResolvers } from "./cardlessWithdrawal";
import { otpResolvers } from "./otp";
import { approvalsResolvers } from "./approvals";
import { translationResolvers } from "./translation";
import { contactInformationResolvers } from "./contactInformation";
import { providersResolvers } from "./providers";
// Trigger rebuild
import { JSONResolver, DateTimeResolver } from "graphql-scalars";
import { GraphQLScalarType, Kind } from "graphql";

// Custom Decimal scalar for Prisma Decimal type
const DecimalResolver = new GraphQLScalarType({
  name: "Decimal",
  description: "Prisma Decimal custom scalar type",
  serialize(value: any) {
    return value.toString();
  },
  parseValue(value: any) {
    return value;
  },
  parseLiteral(ast) {
    if (ast.kind === Kind.STRING || ast.kind === Kind.INT || ast.kind === Kind.FLOAT) {
      return ast.value;
    }
    return null;
  },
});

export const resolvers = {
  JSON: JSONResolver,
  DateTime: DateTimeResolver,
  Decimal: DecimalResolver,
  MobileUser: {
    ...mobileUserResolvers.MobileUser,
  },
  MobileUserKYC: {
    ...mobileUserKYCResolvers.MobileUserKYC,
  },
  SupportTicket: {
    ...ticketsResolvers.SupportTicket,
  },
  ExternalBank: {
    ...externalBanksResolvers.ExternalBank,
  },
  Role: {
    ...roleResolvers.Role,
  },
  AdminWebUser: {
    ...roleResolvers.AdminWebUser,
    ...adminWebUserResolvers.AdminWebUser,
    ...adminWebUserFieldResolvers.AdminWebUser,
  },
  BranchLocation: {
    ...branchLocationFieldResolvers.BranchLocation,
  },
  PushNotification: {
    ...pushNotificationFieldResolvers.PushNotification,
  },
  Query: {
    ...mobileUserResolvers.Query,
    ...adminWebUserResolvers.Query,
    ...roleResolvers.Query,
    ...databaseConnectionResolvers.Query,
    ...migrationResolvers.Query,
    ...coreBankingConnectionResolvers.Query,
    ...coreBankingEndpointResolvers.Query,
    ...beneficiaryResolvers.Query,
    ...backupResolvers.Query,
    ...backupScheduleResolvers.Query,
    ...passkeyResolvers.Query,
    ...mobileUserAccountResolvers.Query,
    ...loginAttemptResolvers.Query,
    ...accountCategoryResolvers.Query,
    ...transactionTypeLimitResolvers.Query,
    ...notificationChannelConfigResolvers.Query,
    ...formsResolvers.Query,
    ...appScreenResolvers.Query,
    ...tokenRotationResolvers.Query,
    ...mobileResolvers.Query,
    ...transactionResolvers.Query,
    ...accountAlertResolvers.Query,
    ...workflowResolvers.Query,
    ...workflowStepResolvers.Query,
    ...workflowExecutionResolvers.Query,
    ...billersResolvers.Query,
    ...walletTierResolvers.Query,
    ...merchantResolvers.Query,
    ...checkbookRequestResolvers.Query,
    ...ticketsResolvers.Query,
    ...mobileTicketsResolvers.Query,
    ...externalBanksResolvers.Query,
    ...pushNotificationResolvers.Query,
    ...notificationLogResolvers.Query,
    ...branchLocationResolvers.Query,
    ...faqResolvers.Query,
    ...exchangeRateResolvers.Query,
    ...scheduledPaymentResolvers.Query,
    ...subscriptionPaymentResolvers.Query,
    ...termsResolvers.Query,
    ...privacyResolvers.Query,
    ...bannerResolvers.Query,
    ...registrationResolvers.Query,
    ...statementResolvers.Query,
    ...bankAccountLookupResolvers.Query,
    ...auditLogResolvers.Query,
    ...walletAccountLookupResolvers.Query,
    ...cardlessWithdrawalResolvers.Query,
    ...mobileUserKYCResolvers.Query,
    ...approvalsResolvers.Query,
    ...translationResolvers.Query,
    ...contactInformationResolvers.Query,
    ...providersResolvers.Query,
  },
  Mutation: {
    ...authResolvers.Mutation,
    ...adminWebUserResolvers.Mutation,
    ...roleResolvers.Mutation,
    ...mobileUserResolvers.Mutation,
    ...databaseConnectionResolvers.Mutation,
    ...migrationResolvers.Mutation,
    ...coreBankingConnectionResolvers.Mutation,
    ...coreBankingEndpointResolvers.Mutation,
    ...beneficiaryResolvers.Mutation,
    ...passkeyResolvers.Mutation,
    ...backupResolvers.Mutation,
    ...backupScheduleResolvers.Mutation,
    ...migrationSchedulingResolvers.Mutation,
    ...mobileUserAccountResolvers.Mutation,
    ...deviceVerificationResolvers.Mutation,
    ...accountCategoryResolvers.Mutation,
    ...transactionTypeLimitResolvers.Mutation,
    ...notificationChannelConfigResolvers.Mutation,
    ...mobileUserProfileResolvers.Mutation,
    ...tokenRotationResolvers.Mutation,
    ...formsResolvers.Mutation,
    ...appScreenResolvers.Mutation,
    ...mobileResolvers.Mutation,
    ...passwordResetResolvers.Mutation,
    ...transactionResolvers.Mutation,
    ...accountAlertResolvers.Mutation,
    ...workflowResolvers.Mutation,
    ...workflowStepResolvers.Mutation,
    ...workflowExecutionResolvers.Mutation,
    ...billersResolvers.Mutation,
    ...walletTierResolvers.Mutation,
    ...merchantResolvers.Mutation,
    ...checkbookRequestResolvers.Mutation,
    ...pushNotificationResolvers.Mutation,
    ...deviceManagementResolvers.Mutation,
    ...airtimeResolvers.Mutation,
    ...changePasswordResolvers.Mutation,
    ...statementResolvers.Mutation,
    ...checkbookResolvers.Mutation,
    ...passwordResolvers.Mutation,
    ...ticketsResolvers.Mutation,
    ...mobileTicketsResolvers.Mutation,
    ...branchLocationResolvers.Mutation,
    ...faqResolvers.Mutation,
    ...exchangeRateResolvers.Mutation,
    ...scheduledPaymentResolvers.Mutation,
    ...subscriptionPaymentResolvers.Mutation,
    ...termsResolvers.Mutation,
    ...privacyResolvers.Mutation,
    ...bannerResolvers.Mutation,
    ...registrationResolvers.Mutation,
    ...cardlessWithdrawalResolvers.Mutation,
    ...otpResolvers.Mutation,
    ...mobileUserKYCResolvers.Mutation,
    ...approvalsResolvers.Mutation,
    ...translationResolvers.Mutation,
    ...contactInformationResolvers.Mutation,
  },
  CoreBankingConnection: {
    ...coreBankingEndpointResolvers.CoreBankingConnection,
  },
  AppScreenPage: {
    ...appScreenResolvers.AppScreenPage,
  },
  Workflow: {
    ...workflowResolvers.Workflow,
    ...workflowStepResolvers.Workflow,
    ...workflowExecutionResolvers.Workflow,
  },
  WorkflowStep: {
    ...workflowStepResolvers.WorkflowStep,
    ...workflowExecutionResolvers.WorkflowStep,
    ...workflowResolvers.WorkflowStep,
  },
  WorkflowExecution: {
    ...workflowExecutionResolvers.WorkflowExecution,
    ...workflowStepResolvers.WorkflowExecution,
    ...workflowResolvers.WorkflowExecution,
  },
  AppScreenPageWorkflow: {
    ...workflowResolvers.AppScreenPageWorkflow,
  },
  WalletTier: {
    ...walletTierResolvers.WalletTier,
  },
  Merchant: {
    ...merchantResolvers.Merchant,
  },
  MerchantKYC: {
    ...merchantResolvers.MerchantKYC,
  },
  Transaction: {
    ...transactionResolvers.Transaction,
  },
  CheckbookRequest: {
    ...checkbookRequestResolvers.CheckbookRequest,
  },
  RecurringSubscription: {
    ...subscriptionPaymentResolvers.RecurringSubscription,
  },
  ScheduledPayment: {
    ...scheduledPaymentResolvers.ScheduledPayment,
  },
  Subscription: {
    ...subscriptionResolvers.Subscription,
    ...mobileUserAccountResolvers.Subscription,
    ...beneficiaryResolvers.Subscription,
    ...appScreenResolvers.Subscription,
    ...ticketsResolvers.Subscription,
    ...approvalsResolvers.Subscription,
    ...translationResolvers.Subscription,
    ...pushNotificationResolvers.Subscription,
  },
};

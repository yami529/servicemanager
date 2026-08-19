import { GraphQLObjectType, GraphQLSchema } from "graphql";
import { schema as baseSchema } from "../index";

const MOBILE_QUERY_FIELDS = new Set([
  "me",
  "myDevice",
  "myDevices",
  "mySessions",
  "myProfile",
  "myAccounts",
  "myPrimaryAccount",
  "myNotificationSettings",
  "appScreens",
  "pageWorkflows",
  "workflowExecution",
  "myBeneficiaries",
  "allBeneficiaries",
  "beneficiaries",
  "beneficiary",
  "accountAlertSettings",
  "accountAlerts",
  "myCheckbookRequests",
  "myCheckbookRequest",
  "accountTransactions",
  "proxyTransactionByReference",
  "proxyTransaction",
  "proofOfPayment",
  "proxyAccountTransactions",
  "mobileUserAccounts",
  "mobileUserAccount",
  "myTickets",
  "ticket",
  "externalBanks",
  "externalBankProviders",
  "externalWalletProviders",
  "myNotifications",
  "unreadNotificationCount",
  "activeBranchLocations",
  "exchangeRates",
  "getAccountStatement",
  "faqs",
  "faq",
  "appBanners",
  "myScheduledPayments",
  "myScheduledPayment",
  "myUpcomingScheduledPayments",
  // Subscription (recurring payments) queries
  "mySubscriptions",
  "mySubscription",
  "myActiveSubscriptions",
  "subscriptionExecutions",
  // Bank account lookup
  "bankAccountLookup",
  // Wallet account lookup
  "walletAccountLookup",
  // Biller integrations
  "availableProviders",
  "availableBillers",
  "billerInfo",
  "billerAccountLookup",
  "myBillerTransactions",
  "billerTransaction",
  "billerTransactions",
  "billerTransactionStats",
  // Merchant
  "myMerchant",
  "merchantsList",
  "merchant",
  "resolveQRPayload",
  "contactInformation",
  "latestPrivacyPolicy",
  "latestTermsAndConditions",
]);

const MOBILE_SUBSCRIPTION_FIELDS = new Set([
  "mobileUserCreated",
  "mobileUserUpdated",
  "deviceApprovalStatus",
  "accountsUpdated",
  "beneficiariesUpdated",
  "appStructureUpdated",
  "ticketMessageAdded",
  "notificationReceived",
]);

const MOBILE_MUTATION_FIELDS = new Set([
  "login",
  "verifyDeviceOtp",
  "resendDeviceOtp",
  "registerPasskeyStart",
  "registerPasskeyComplete",
  "loginWithPasskeyStart",
  "loginWithPasskeyComplete",
  "startWorkflowExecution",
  "executeWorkflowStep",
  "completeWorkflowExecution",
  "cancelWorkflowExecution",
  "secureRotateUserToken",
  "initiatePasswordReset",
  "verifyResetOTP",
  "completePasswordReset",
  "updateMyNotificationSettings",
  "toggleMultiDeviceSession",
  "updateAccountAlertSettings",
  "acknowledgeAlert",
  "updateMyProfile",
  "revokeMyDevice",
  "disableMyDevice",
  "enableMyDevice",
  "renameMyDevice",
  "approveMyDevice",
  "denyMyDevice",
  "revokeMySession",
  "revokeAllMyOtherSessions",
  "createCheckbookRequest",
  "cancelMyCheckbookRequest",
  "registerDeviceForPush",
  "unregisterDeviceFromPush",
  "testPushNotification",
  "markNotificationAsRead",
  "markAllNotificationsAsRead",
  "deleteNotification",
  "setAccountNickname",
  "freezeAccount",
  "unfreezeAccount",
  "hideAccount",
  "unhideAccount",
  "createTransfer",
  "purchaseAirtime",
  "setMemoWord",
  // Generic OTP flow: requestOtp → verifyOtp → downstream action
  "requestOtp",
  "verifyOtp",
  "changePassword",
  "createBeneficiary",
  "updateBeneficiary",
  "deleteBeneficiary",
  "toggleBeneficiaryStatus",
  "validateBeneficiary",
  "requestStatement",
  "requestCheckbook",
  "verifyPassword",
  "createTicket",
  "replyToTicket",
  "sendTicketMessage",
  "createScheduledTransfer",
  "createScheduledBillPayment",
  "cancelScheduledPayment",
  // Subscription (recurring payments) mutations
  "createSubscriptionTransfer",
  "createSubscriptionBillPayment",
  "pauseSubscription",
  "resumeSubscription",
  "cancelSubscription",
  "updateSubscription",
  // Wallet Self-Registration (no auth required)
  "createWalletRegistration",
  // Merchant
  "submitMerchantKYC",
  "submitMerchantKYCForm",
  "merchantPay",
  "generateMerchantQRPayload",
  "generateTransferQRPayload",
  "initiateQrPayment",
  "confirmQrPayment",
  // Biller integrations
  "billerPayment",
  "billerRetryTransaction",
]);

function pickRootFields(
  type: GraphQLObjectType,
  allowed: Set<string>
): Record<string, any> {
  const fields = type.getFields();
  const result: Record<string, any> = {};

  for (const fieldName of Object.keys(fields)) {
    if (!allowed.has(fieldName)) continue;

    const field = fields[fieldName];

    const args: Record<string, any> = {};
    for (const arg of field.args) {
      args[arg.name] = {
        type: arg.type,
        defaultValue: arg.defaultValue,
        description: arg.description,
        astNode: arg.astNode,
        extensions: arg.extensions,
      };
    }

    result[fieldName] = {
      type: field.type,
      args,
      resolve: field.resolve,
      subscribe: field.subscribe,
      description: field.description,
      deprecationReason: field.deprecationReason,
      astNode: field.astNode,
      extensions: field.extensions,
    };
  }

  return result;
}

const baseQuery = baseSchema.getQueryType();
const baseMutation = baseSchema.getMutationType();
const baseSubscription = baseSchema.getSubscriptionType();

if (!baseQuery) {
  throw new Error("Base schema has no Query type");
}

export const mobileSchema = new GraphQLSchema({
  query: new GraphQLObjectType({
    name: baseQuery.name,
    fields: () => pickRootFields(baseQuery, MOBILE_QUERY_FIELDS),
  }),
  mutation: baseMutation
    ? new GraphQLObjectType({
      name: baseMutation.name,
      fields: () => pickRootFields(baseMutation, MOBILE_MUTATION_FIELDS),
    })
    : undefined,
  subscription: baseSubscription
    ? new GraphQLObjectType({
      name: baseSubscription.name,
      fields: () => pickRootFields(baseSubscription, MOBILE_SUBSCRIPTION_FIELDS),
    })
    : undefined,
});

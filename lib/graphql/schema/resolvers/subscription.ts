import { pubsub, EVENTS } from "../../pubsub";

export const subscriptionResolvers = {
  Subscription: {
    mobileUserCreated: {
      subscribe: () => pubsub.asyncIterator(EVENTS.MOBILE_USER_CREATED),
    },
    mobileUserUpdated: {
      subscribe: () => pubsub.asyncIterator(EVENTS.MOBILE_USER_UPDATED),
    },
    deviceApprovalStatus: {
      subscribe: (_parent: any, { deviceId }: { deviceId: string }) =>
        pubsub.asyncIterator(`${EVENTS.DEVICE_APPROVAL_STATUS}:${deviceId}`),
      resolve: (payload: any) => payload.deviceApprovalStatus,
    },
    restoreJobUpdated: {
      subscribe: (_parent: any, { jobId }: { jobId: string }) =>
        pubsub.asyncIterator(`${EVENTS.RESTORE_JOB_UPDATED}:${jobId}`),
      resolve: (payload: any) => payload.restoreJobUpdated,
    },
    ticketUpdated: {
      subscribe: () => pubsub.asyncIterator(EVENTS.TICKET_UPDATED),
      resolve: () => true,
    },
    migrationUpdated: {
      subscribe: () => pubsub.asyncIterator(EVENTS.MIGRATION_UPDATED),
      resolve: () => true,
    },
    loginAttemptRecorded: {
      subscribe: () => pubsub.asyncIterator(EVENTS.LOGIN_ATTEMPT_RECORDED),
      resolve: () => true,
    },
    auditLogCreated: {
      subscribe: () => pubsub.asyncIterator(EVENTS.AUDIT_LOG_CREATED),
      resolve: () => true,
    },
  },
};

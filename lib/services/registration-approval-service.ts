import { prisma } from "@/lib/db/prisma";
import { RegistrationStatus } from "@prisma/client";
import { getActiveCoreService } from "@/lib/services/core-banking";
import { VALIDATION_STAGES } from "@/types/process-stages";
import { registrationPubSub } from "@/lib/redis/registration-pubsub";
import { ProcessLogger } from "@/lib/utils/process-logger";
import { AuditStatus, AuditUserType, auditLogger, AuditEventType } from "@/lib/audit";

export interface ProcessRegistrationResult {
  httpStatus: number;
  body: Record<string, unknown>;
}

/**
 * Validates a PENDING registration against T24 and, if the customer's
 * accounts are found, marks it APPROVED — which the background
 * ApprovedRegistrationProcessor cron then converts into a live MobileUser.
 *
 * Shared by the direct (non-gated) execution path and the
 * REGISTRATION_APPROVE approval dispatcher, so both stay in sync. Re-checks
 * the registration's own status defensively, since the dispatcher may run
 * long after the initial request if a second approval level was required.
 */
export async function processRegistrationValidation(
  registrationId: number,
  processedByAdminId: number
): Promise<ProcessRegistrationResult> {
  const startTime = Date.now();

  const logger = new ProcessLogger({
    service: "registration_validation",
    entityId: registrationId,
    onStageUpdate: async (stage, status, message) => {
      await registrationPubSub.publishStageUpdate(registrationId, stage, status as any, message);
    },
  });

  const registration = await prisma.requestedRegistration.findUnique({
    where: { id: registrationId },
  });

  if (!registration) {
    return { httpStatus: 404, body: { error: "Registration not found" } };
  }

  const processedByAdmin = await prisma.adminWebUser.findUnique({
    where: { id: processedByAdminId },
    select: { name: true, email: true },
  });
  const processedByUsername = processedByAdmin?.name ?? processedByAdmin?.email;

  if (registration.status !== RegistrationStatus.PENDING) {
    return {
      httpStatus: 400,
      body: { error: `Registration is already ${registration.status}` },
    };
  }

  console.log(`🔍 Validating customer ${registration.customerNumber}...`);

  // Stage 1: Duplicate Check
  await logger.logStage(VALIDATION_STAGES.DUPLICATE_CHECK, "started");

  const existingUser = await prisma.mobileUser.findFirst({
    where: {
      AND: [
        { customerNumber: registration.customerNumber },
        { phoneNumber: registration.phoneNumber },
        {
          profile: {
            email: registration.emailAddress,
          },
        },
      ],
    },
    include: {
      profile: true,
    },
  });

  if (existingUser) {
    await logger.logStage(VALIDATION_STAGES.DUPLICATE_CHECK, "completed", "User found - checking for updates");

    const hasChanges =
      (registration.phoneNumber && registration.phoneNumber !== existingUser.phoneNumber) ||
      (registration.emailAddress && registration.emailAddress !== existingUser.profile?.email) ||
      (registration.firstName && registration.firstName !== existingUser.profile?.firstName) ||
      (registration.lastName && registration.lastName !== existingUser.profile?.lastName);

    if (hasChanges) {
      await logger.logStage("update_user_info", "started", "Updating user information");

      try {
        if (registration.phoneNumber && registration.phoneNumber !== existingUser.phoneNumber) {
          await prisma.mobileUser.update({
            where: { id: existingUser.id },
            data: { phoneNumber: registration.phoneNumber },
          });
        }

        const profileData: any = {};
        if (registration.emailAddress) profileData.email = registration.emailAddress;
        if (registration.firstName) profileData.firstName = registration.firstName;
        if (registration.lastName) profileData.lastName = registration.lastName;
        if (registration.phoneNumber) profileData.phone = registration.phoneNumber;

        if (Object.keys(profileData).length > 0) {
          if (existingUser.profile) {
            await prisma.mobileUserProfile.update({
              where: { mobileUserId: existingUser.id },
              data: profileData,
            });
          } else {
            await prisma.mobileUserProfile.create({
              data: {
                mobileUserId: existingUser.id,
                ...profileData,
              },
            });
          }
        }

        await logger.logStage("update_user_info", "completed", "User information updated successfully");

        await prisma.requestedRegistration.update({
          where: { id: registrationId },
          data: {
            status: RegistrationStatus.COMPLETED,
            mobileUserId: existingUser.id,
            processedAt: new Date(),
            processedBy: processedByAdminId,
            notes: "User already existed - information updated with new data",
          },
        });

        auditLogger.log({
          eventType: AuditEventType.ADMIN_REGISTRATION_APPROVED,
          userId: processedByAdminId,
          username: processedByUsername,
          userType: AuditUserType.ADMIN,
          action: `Updated existing user ${existingUser.id} via registration request ${registrationId}`,
          entityType: "Registration",
          entityId: String(registrationId),
          entityName: registration.customerNumber ?? undefined,
          status: AuditStatus.SUCCESS,
        });

        await registrationPubSub.publishFinalStatus(
          registrationId,
          RegistrationStatus.COMPLETED,
          "User already exists - information updated",
          { updatedFields: Object.keys(profileData), existingUserId: existingUser.id },
          logger.getStages()
        );

        return {
          httpStatus: 200,
          body: {
            success: true,
            status: "COMPLETED",
            message: "User already exists - information updated",
            updatedFields: Object.keys(profileData),
            processLog: logger.getStages(),
            totalDuration: Date.now() - startTime,
          },
        };
      } catch (error) {
        await logger.logStage(
          "update_user_info",
          "failed",
          "Failed to update user information",
          error instanceof Error ? error.message : "Unknown error"
        );

        await prisma.requestedRegistration.update({
          where: { id: registrationId },
          data: {
            status: RegistrationStatus.FAILED,
            errorMessage: `Failed to update existing user: ${error instanceof Error ? error.message : "Unknown error"}`,
            processedAt: new Date(),
            processedBy: processedByAdminId,
            retryCount: registration.retryCount + 1,
            lastRetryAt: new Date(),
          },
        });

        await registrationPubSub.publishFinalStatus(
          registrationId,
          RegistrationStatus.FAILED,
          "Failed to update existing user information",
          { error: error instanceof Error ? error.message : "Unknown error" },
          logger.getStages()
        );

        return {
          httpStatus: 500,
          body: {
            success: false,
            status: "FAILED",
            message: "Failed to update existing user information",
            error: error instanceof Error ? error.message : "Unknown error",
            processLog: logger.getStages(),
          },
        };
      }
    }

    // No changes - mark as duplicate
    await logger.logStage(VALIDATION_STAGES.DUPLICATE_CHECK, "completed", "User exists with same information - no updates needed");

    await prisma.requestedRegistration.update({
      where: { id: registrationId },
      data: {
        status: RegistrationStatus.DUPLICATE,
        mobileUserId: existingUser.id,
        errorMessage: "User already exists with identical information",
        processedAt: new Date(),
        processedBy: processedByAdminId,
      },
    });

    auditLogger.log({
      eventType: AuditEventType.ADMIN_REGISTRATION_REJECTED,
      userId: processedByAdminId,
      username: processedByUsername,
      userType: AuditUserType.ADMIN,
      action: `Registration ${registrationId} marked as DUPLICATE`,
      entityType: "Registration",
      entityId: String(registrationId),
      entityName: registration.customerNumber ?? undefined,
      status: AuditStatus.SUCCESS,
    });

    await registrationPubSub.publishFinalStatus(
      registrationId,
      RegistrationStatus.DUPLICATE,
      "User already exists with identical information",
      { existingUserId: existingUser.id },
      logger.getStages()
    );

    return {
      httpStatus: 409,
      body: {
        success: false,
        status: "DUPLICATE",
        message: "User already exists with identical information",
        existingUserId: existingUser.id,
        processLog: logger.getStages(),
        totalDuration: Date.now() - startTime,
      },
    };
  }

  await logger.logStage(VALIDATION_STAGES.DUPLICATE_CHECK, "completed", "No duplicate found");

  // Stage 2: T24 Account Lookup
  await logger.logStage(VALIDATION_STAGES.T24_LOOKUP, "started");

  if (!registration.customerNumber) {
    await logger.logStage(VALIDATION_STAGES.T24_LOOKUP, "failed", "Customer number is required");

    await prisma.requestedRegistration.update({
      where: { id: registrationId },
      data: {
        status: RegistrationStatus.FAILED,
        notes: "Customer number is missing",
      },
    });

    return {
      httpStatus: 400,
      body: {
        success: false,
        error: "Customer number is required",
      },
    };
  }

  const accountsResult = await (await getActiveCoreService()).getCustomerAccounts(registration.customerNumber);

  if (!accountsResult.ok || !accountsResult.data?.accounts || accountsResult.data.accounts.length === 0) {
    await logger.logStage(VALIDATION_STAGES.T24_LOOKUP, "failed", "No accounts found", accountsResult.error || "Customer has no accounts");

    const updated = await prisma.requestedRegistration.update({
      where: { id: registrationId },
      data: {
        status: RegistrationStatus.FAILED,
        errorMessage: accountsResult.error || "No accounts found for customer",
        processedAt: new Date(),
        processedBy: processedByAdminId,
        retryCount: registration.retryCount + 1,
        lastRetryAt: new Date(),
      },
      include: {
        processedByUser: {
          select: {
            id: true,
            email: true,
            name: true,
          },
        },
      },
    });

    auditLogger.log({
      eventType: AuditEventType.ADMIN_REGISTRATION_REJECTED,
      userId: processedByAdminId,
      username: processedByUsername,
      userType: AuditUserType.ADMIN,
      action: `Registration ${registrationId} validation FAILED: ${accountsResult.error || "No accounts"}`,
      entityType: "Registration",
      entityId: String(registrationId),
      entityName: registration.customerNumber ?? undefined,
      status: AuditStatus.FAILURE,
    });

    await registrationPubSub.publishFinalStatus(
      registrationId,
      RegistrationStatus.FAILED,
      accountsResult.error || "No accounts found for customer",
      { error: accountsResult.error || "No accounts found" },
      logger.getStages()
    );

    return {
      httpStatus: 400,
      body: {
        success: false,
        status: "FAILED",
        data: updated,
        message: accountsResult.error || "No accounts found for customer",
        processLog: logger.getStages(),
      },
    };
  }

  await logger.logStage(VALIDATION_STAGES.T24_LOOKUP, "completed", `Found ${accountsResult.data!.accounts.length} accounts`);

  // Stage 3: Account Validation
  await logger.logStage(VALIDATION_STAGES.ACCOUNT_VALIDATION, "started");
  await logger.logStage(VALIDATION_STAGES.ACCOUNT_VALIDATION, "completed", `Validated ${accountsResult.data!.accounts.length} accounts`);

  // Stage 4: Status Update
  await logger.logStage(VALIDATION_STAGES.STATUS_UPDATE, "started");

  const validationData = {
    accounts: accountsResult.data?.accounts,
    validatedAt: new Date().toISOString(),
    validatedBy: processedByAdminId,
  };

  const updated = await prisma.requestedRegistration.update({
    where: { id: registrationId },
    data: {
      status: RegistrationStatus.APPROVED,
      validationData: validationData as any,
      processedAt: new Date(),
      processedBy: processedByAdminId,
      notes: `Validated successfully. Found ${accountsResult.data!.accounts.length} accounts. Ready for cron processing.`,
    },
    include: {
      processedByUser: {
        select: {
          id: true,
          email: true,
          name: true,
        },
      },
    },
  });

  await logger.logStage(VALIDATION_STAGES.STATUS_UPDATE, "completed", "Status updated to APPROVED");

  auditLogger.log({
    eventType: AuditEventType.ADMIN_REGISTRATION_APPROVED,
    userId: processedByAdminId,
    username: processedByUsername,
    userType: AuditUserType.ADMIN,
    action: `Registration ${registrationId} validation SUCCESS: APPROVED`,
    entityType: "Registration",
    entityId: String(registrationId),
    entityName: registration.customerNumber ?? undefined,
    status: AuditStatus.SUCCESS,
    details: { accountsFound: accountsResult.data!.accounts.length },
  });

  await registrationPubSub.publishFinalStatus(
    registrationId,
    RegistrationStatus.APPROVED,
    `Customer validated successfully. Found ${accountsResult.data!.accounts.length} accounts.`,
    { accountsFound: accountsResult.data!.accounts.length },
    logger.getStages()
  );

  return {
    httpStatus: 200,
    body: {
      success: true,
      status: "APPROVED",
      data: updated,
      accountsFound: accountsResult.data!.accounts.length,
      message: `Customer validated successfully. Found ${accountsResult.data!.accounts.length} accounts.`,
      processLog: logger.getStages(),
      totalDuration: Date.now() - startTime,
    },
  };
}

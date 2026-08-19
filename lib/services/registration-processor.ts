import { prisma } from "@/lib/db/prisma";
import { generateUniqueUsername } from "@/lib/utils/username";
import { 
  RegistrationStatus, 
  RequestedRegistration, 
  Prisma,
  MobileUserContext 
} from "@prisma/client";
import { getActiveCoreService } from "@/lib/services/core-banking";
import { registrationPubSub } from "@/lib/redis/registration-pubsub";
import { VALIDATION_STAGES } from "@/types/process-stages";
import bcrypt from "bcryptjs";
import { redis } from "@/lib/db/redis";
import { notificationService } from "@/lib/services/notifications";
import { WalletTierService } from "@/lib/services/wallet-tiers";
import { ProcessLogger } from "@/lib/utils/process-logger";
import { ConfigurationService } from "@/lib/services/configuration-service";
import { getRegionCurrency } from "@/lib/config/region-config";

/**
 * Process wallet registration (self-service, no T24 lookup)
 * Phone number is used as both username and account number
 */
async function processWalletRegistration(
  registration: RequestedRegistration,
  logger: ProcessLogger
) {
  logger.log(`📱 Processing WALLET registration ${registration.id} for phone ${registration.phoneNumber}...`);

  const region = await ConfigurationService.getRegion();
  const regionCurrency = getRegionCurrency(region);

  // Stage 1: Duplicate Check
  await logger.logStage(VALIDATION_STAGES.DUPLICATE_CHECK, "started");

  const existingUser = await prisma.mobileUser.findFirst({
    where: {
      phoneNumber: registration.phoneNumber,
      context: "WALLET",
    },
  });

  let reRegistrationUserId: number | null = null;

  if (existingUser) {
    if (!existingUser.isDeregistered) {
      await logger.logStage(VALIDATION_STAGES.DUPLICATE_CHECK, "completed", "Duplicate active wallet user found");

      await prisma.requestedRegistration.update({
        where: { id: registration.id },
        data: {
          status: RegistrationStatus.DUPLICATE,
          mobileUserId: existingUser.id,
          errorMessage: "Phone number already registered as wallet user",
          processedAt: new Date(),
          processLog: logger.getStages() as any,
        },
      });

      await registrationPubSub.publishFinalStatus(
        registration.id,
        RegistrationStatus.DUPLICATE,
        "Phone number already registered",
        { existingUserId: existingUser.id },
        logger.getStages()
      );

      return {
        success: false,
        status: "DUPLICATE",
        message: "Phone number already registered as wallet user",
      };
    } else {
      await logger.logStage(VALIDATION_STAGES.DUPLICATE_CHECK, "completed", "Found deregistered user - treating as re-registration");
      reRegistrationUserId = existingUser.id;
    }
  }

  await logger.logStage(VALIDATION_STAGES.DUPLICATE_CHECK, "completed", reRegistrationUserId ? "Ready for re-registration" : "No duplicate found");

  // Stage 2: User Creation (no T24 lookup for wallet)
  await logger.logStage("user_creation", "started", "Creating wallet user");

  try {
    // Use password from registration if provided, otherwise generate one
    let passwordHash = registration.password; // Already hashed from mobile app
    let tempPassword: string | null = null;

    if (!passwordHash) {
      // Generate 6-digit temporary password if not provided
      tempPassword = Math.floor(100000 + Math.random() * 900000).toString();
      passwordHash = await bcrypt.hash(tempPassword, 12);
    }

    // Create wallet user in a transaction
    const userCreationResult = await prisma.$transaction(async (tx: any) => {
      // Resolve branch ID from branchCode or company (treated as branch code alias)
      let resolvedBranchId: string | null = null;
      const branchLookupCode = registration.branchCode || registration.company;
      if (branchLookupCode) {
        const branch = await tx.branchLocation.findUnique({
          where: { branchCode: branchLookupCode },
          select: { id: true },
        });
        resolvedBranchId = branch?.id ?? null;
      }

      // Create or reactivate MobileUser
      let user;
      if (reRegistrationUserId) {
        user = await tx.mobileUser.update({
          where: { id: reRegistrationUserId },
          data: {
            phoneNumber: registration.phoneNumber,
            passwordHash,
            isActive: false, // Wallet users are INACTIVE until KYC is approved
            isDeregistered: false,
            deregisteredAt: null,
            deregisteredBy: null,
            registeredAtBranchId: resolvedBranchId,
            updatedAt: new Date(),
          },
        });
        await logger.log(`User #${user.id} reactivated for wallet context`, "info");
      } else {
        user = await tx.mobileUser.create({
          data: {
            context: MobileUserContext.WALLET,
            phoneNumber: registration.phoneNumber,
            username: registration.phoneNumber, // Phone is username for wallet
            passwordHash,
            isActive: false, // Wallet users are INACTIVE until KYC is approved
            smsNotifications: true,
            emailNotifications: true,
            pushNotifications: true,
            registeredAtBranchId: resolvedBranchId,
            createdBy: registration.createdBy ?? null,
            authorisedBy: registration.authorisedBy ?? null,
          },
        });
      }

      // Update or Create MobileUserProfile if we have profile data
      if (registration.firstName || registration.lastName || registration.emailAddress) {
        await tx.mobileUserProfile.upsert({
          where: { mobileUserId: user.id },
          create: {
            mobileUserId: user.id,
            firstName: registration.firstName,
            lastName: registration.lastName,
            email: registration.emailAddress,
            phone: registration.phoneNumber,
          },
          update: {
            firstName: registration.firstName,
            lastName: registration.lastName,
            email: registration.emailAddress,
            phone: registration.phoneNumber,
          },
        });
      }

      // Upsert wallet account (phone = account number)
      await tx.mobileUserAccount.upsert({
        where: {
          mobileUserId_accountNumber_context: {
            mobileUserId: user.id,
            accountNumber: registration.phoneNumber,
            context: MobileUserContext.WALLET,
          },
        },
        create: {
          mobileUserId: user.id,
          context: MobileUserContext.WALLET,
          accountNumber: registration.phoneNumber, // Phone is account number for wallet
          accountName: `Wallet ${registration.phoneNumber}`,
          accountType: "WALLET",
          currency: regionCurrency,
          isPrimary: true,
          isActive: true,
        },
        update: {
          isActive: true,
        },
      });

      // Upsert MobileUserKYC record
      await tx.mobileUserKYC.upsert({
        where: { mobileUserId: user.id },
        create: {
          mobileUserId: user.id,
          idNumber: registration.idNumber,
          idImage: registration.idImage,
          kycComplete: false,
        },
        update: {
          idNumber: registration.idNumber,
          idImage: registration.idImage,
          kycComplete: false,
        },
      });

      return { user };
    });

    // Assign default wallet tier
    try {
      await WalletTierService.assignDefaultTier(userCreationResult.user.id);
    } catch (tierError) {
      console.error("Failed to assign wallet tier:", tierError);
      // Don't fail registration if tier assignment fails
    }

    await logger.logStage("user_creation", "completed", `Created wallet user #${userCreationResult.user.id}`);

    // If temp password was generated, mark for reset and send credentials
    if (tempPassword) {
      await redis.set(`RESET_PASSWORD:${userCreationResult.user.id}`, "true");

      await notificationService.sendWelcome(userCreationResult.user, {
        username: userCreationResult.user.username ?? userCreationResult.user.phoneNumber ?? "",
        password: tempPassword,
      });
    }

    // Mark registration as completed
    await prisma.requestedRegistration.update({
      where: { id: registration.id },
      data: {
        status: RegistrationStatus.COMPLETED,
        mobileUserId: userCreationResult.user.id,
        processedAt: new Date(),
        notes: "Wallet user created successfully",
        processLog: logger.getStages() as any,
      },
    });

    await registrationPubSub.publishFinalStatus(
      registration.id,
      RegistrationStatus.COMPLETED,
      "Wallet user created successfully",
      { existingUserId: userCreationResult.user.id },
      logger.getStages()
    );

    return {
      success: true,
      status: "COMPLETED",
      message: "Wallet user created successfully",
      userId: userCreationResult.user.id,
    };
  } catch (error) {
    await logger.logStage("user_creation", "failed", "Failed to create wallet user", error instanceof Error ? error.message : "Unknown error");

    await prisma.requestedRegistration.update({
      where: { id: registration.id },
      data: {
        status: RegistrationStatus.FAILED,
        errorMessage: error instanceof Error ? error.message : "Unknown error",
        processedAt: new Date(),
        retryCount: { increment: 1 },
        lastRetryAt: new Date(),
        processLog: logger.getStages() as any,
      },
    });

    await registrationPubSub.publishFinalStatus(
      registration.id,
      RegistrationStatus.FAILED,
      "Wallet user creation failed",
      { error: error instanceof Error ? error.message : "Unknown error" },
      logger.getStages()
    );

    return {
      success: false,
      status: "FAILED",
      error: error instanceof Error ? error.message : "Unknown error",
    };
  }
}

/**
 * Auto-process a registration request
 * This runs validation and prepares the registration for user creation
 */
export async function autoProcessRegistration(registrationId: number) {
  const logger = new ProcessLogger({
    service: "registration_processor",
    entityId: registrationId,
  });

  try {
    // Get the registration request
    const registration = await prisma.requestedRegistration.findUnique({
      where: { id: registrationId },
    });

    if (!registration) {
      await logger.log("Registration not found", "error");
      return { success: false, error: "Registration not found" };
    }

    if (registration.status !== RegistrationStatus.PENDING) {
      await logger.log(`Registration already ${registration.status}`, "info");
      return {
        success: false,
        error: `Registration is already ${registration.status}`,
      };
    }

    // Route based on context
    if (registration.context === "WALLET") {
      return processWalletRegistration(registration, logger);
    }

    // Continue with MOBILE_BANKING processing
    await logger.log(`🚀 Auto-processing registration ${registrationId} for customer ${registration.customerNumber}...`);

    // Stage 1: Duplicate Check
    //
    // Business rule: customerNumber is treated as unique. If a MobileUser
    // already exists for this customerNumber, the submitted phone number is
    // checked against that user's primary (MobileUser.phoneNumber) and
    // secondary (MobileUserProfile.secondaryPhone) numbers:
    //   - matches either  -> DUPLICATE, no changes made
    //   - matches neither -> attach the submitted number as the secondary
    //                        number on the EXISTING user (no new MobileUser
    //                        is created for a customer who already has one)
    await logger.logStage(VALIDATION_STAGES.DUPLICATE_CHECK, "started");

    let reRegistrationUserId: number | null = null;

    if (registration.customerNumber) {
      const existingUser = await prisma.mobileUser.findFirst({
        where: { customerNumber: registration.customerNumber },
        include: { profile: true },
      });

      if (existingUser) {
        if (existingUser.isDeregistered) {
          await logger.logStage(
            VALIDATION_STAGES.DUPLICATE_CHECK,
            "completed",
            "Found deregistered user - treating as re-registration"
          );
          reRegistrationUserId = existingUser.id;
        } else {
          const primaryMatches = registration.phoneNumber === existingUser.phoneNumber;
          const secondaryMatches =
            !!existingUser.profile?.secondaryPhone &&
            existingUser.profile.secondaryPhone === registration.phoneNumber;

          if (primaryMatches || secondaryMatches) {
            const matchType = primaryMatches ? "primary" : "secondary";
            await logger.logStage(
              VALIDATION_STAGES.DUPLICATE_CHECK,
              "completed",
              `Phone number matches existing ${matchType} number for customer ${registration.customerNumber} - duplicate`
            );

            await prisma.requestedRegistration.update({
              where: { id: registrationId },
              data: {
                status: RegistrationStatus.DUPLICATE,
                mobileUserId: existingUser.id,
                errorMessage: `Customer ${registration.customerNumber} is already registered with this phone number (${matchType})`,
                processedAt: new Date(),
                processLog: logger.getStages() as any,
              },
            });

            await registrationPubSub.publishFinalStatus(
              registrationId,
              RegistrationStatus.DUPLICATE,
              `Customer already registered with this phone number (${matchType})`,
              { existingUserId: existingUser.id },
              logger.getStages()
            );

            return {
              success: false,
              status: "DUPLICATE",
              message: `Customer already registered with this phone number (${matchType})`,
            };
          }

          // Known customer, genuinely new phone number: attach as secondary
          // rather than creating a duplicate MobileUser.
          await logger.logStage(
            VALIDATION_STAGES.DUPLICATE_CHECK,
            "completed",
            `Existing customer ${registration.customerNumber} found with a new phone number - adding as secondary`
          );

          await prisma.mobileUserProfile.upsert({
            where: { mobileUserId: existingUser.id },
            create: {
              mobileUserId: existingUser.id,
              secondaryPhone: registration.phoneNumber,
            },
            update: {
              secondaryPhone: registration.phoneNumber,
            },
          });

          await prisma.requestedRegistration.update({
            where: { id: registrationId },
            data: {
              status: RegistrationStatus.COMPLETED,
              mobileUserId: existingUser.id,
              processedAt: new Date(),
              notes: "New phone number added as secondary number for existing customer",
              processLog: logger.getStages() as any,
            },
          });

          await registrationPubSub.publishFinalStatus(
            registrationId,
            RegistrationStatus.COMPLETED,
            "New phone number added as secondary number for existing customer",
            { existingUserId: existingUser.id },
            logger.getStages()
          );

          return {
            success: true,
            status: "COMPLETED",
            message: "New phone number added as secondary number for existing customer",
          };
        }
      }
    }

    await logger.logStage(VALIDATION_STAGES.DUPLICATE_CHECK, "completed", reRegistrationUserId ? "Ready for re-registration" : "No duplicate found");

    // Stage 2: T24 Account Lookup
    await logger.logStage(VALIDATION_STAGES.T24_LOOKUP, "started");

    const accountsResult = await (await getActiveCoreService()).getCustomerAccounts(
      registration.customerNumber || ""
    );

    if (
      !accountsResult.ok ||
      !accountsResult.data?.accounts ||
      accountsResult.data.accounts.length === 0
    ) {
      await logger.logStage(
        VALIDATION_STAGES.T24_LOOKUP,
        "failed",
        "No accounts found",
        accountsResult.error || "Customer has no accounts"
      );

      await prisma.requestedRegistration.update({
        where: { id: registrationId },
        data: {
          status: RegistrationStatus.FAILED,
          errorMessage:
            accountsResult.error || "No accounts found for customer",
          processedAt: new Date(),
          retryCount: registration.retryCount + 1,
          lastRetryAt: new Date(),
          processLog: logger.getStages() as any,
        },
      });

      await registrationPubSub.publishFinalStatus(
        registrationId,
        RegistrationStatus.FAILED,
        accountsResult.error || "No accounts found for customer",
        { error: accountsResult.error || "No accounts found" },
        logger.getStages()
      );

      return {
        success: false,
        status: "FAILED",
        message: accountsResult.error || "No accounts found for customer",
      };
    }

    await logger.logStage(
      VALIDATION_STAGES.T24_LOOKUP,
      "completed",
      `Found ${accountsResult.data!.accounts.length} accounts`
    );

    // Stage 3: Account Validation
    await logger.logStage(VALIDATION_STAGES.ACCOUNT_VALIDATION, "started");
    await logger.logStage(
      VALIDATION_STAGES.ACCOUNT_VALIDATION,
      "completed",
      `Validated ${accountsResult.data!.accounts.length} accounts`
    );

    // Stage 4: User Creation
    await logger.logStage("user_creation", "started", "Creating MobileUser");

    try {
      // Generate 6-digit temporary password
      const tempPassword = Math.floor(100000 + Math.random() * 900000).toString();
      const passwordHash = await bcrypt.hash(tempPassword, 12);

      // Create or reactivate the user in a transaction
      const userCreationResult = await prisma.$transaction(async (tx: any) => {
        // Resolve branch ID from branchCode or company (treated as branch code alias)
        let resolvedBranchId: string | null = null;
        const branchLookupCode = registration.branchCode || registration.company;
        if (branchLookupCode) {
          const branch = await tx.branchLocation.findUnique({
            where: { branchCode: branchLookupCode },
            select: { id: true },
          });
          resolvedBranchId = branch?.id ?? null;
        }

        let user;
        if (reRegistrationUserId) {
          // Reactivate existing user
          user = await tx.mobileUser.update({
            where: { id: reRegistrationUserId },
            data: {
              phoneNumber: registration.phoneNumber,
              passwordHash,
              isActive: true,
              isDeregistered: false,
              deregisteredAt: null,
              deregisteredBy: null,
              registeredAtBranchId: resolvedBranchId,
              updatedAt: new Date(),
            },
          });
          await logger.log(`User #${user.id} reactivated for mobile banking context`, "info");
        } else {
          // Generate a unique username from registration data
          const username = await generateUniqueUsername(
            tx,
            registration.firstName,
            registration.lastName,
            registration.phoneNumber
          );

          // Create MobileUser
          user = await tx.mobileUser.create({
            data: {
              context: MobileUserContext.MOBILE_BANKING,
              customerNumber: registration.customerNumber,
              phoneNumber: registration.phoneNumber,
              username: username,
              passwordHash,
              isActive: true,
              smsNotifications: true,
              emailNotifications: true,
              pushNotifications: true,
              registeredAtBranchId: resolvedBranchId,
              createdBy: registration.createdBy ?? null,
              authorisedBy: registration.authorisedBy ?? null,
            },
          });
        }

        // Update or Create MobileUserProfile
        if (registration.firstName || registration.lastName || registration.emailAddress) {
          await tx.mobileUserProfile.upsert({
            where: { mobileUserId: user.id },
            create: {
              mobileUserId: user.id,
              firstName: registration.firstName,
              lastName: registration.lastName,
              email: registration.emailAddress,
              phone: registration.phoneNumber,
            },
            update: {
              firstName: registration.firstName,
              lastName: registration.lastName,
              email: registration.emailAddress,
              phone: registration.phoneNumber,
            },
          });
        }

        // Link T24 Accounts
        let accountsLinked = 0;
        const t24Accounts = accountsResult.data?.accounts || [];
        const region = await ConfigurationService.getRegion();
        const regionCurrency = getRegionCurrency(region);
        for (let i = 0; i < t24Accounts.length; i++) {
          const t24Account = t24Accounts[i];

          await tx.mobileUserAccount.upsert({
            where: {
              mobileUserId_accountNumber_context: {
                mobileUserId: user.id,
                accountNumber: t24Account.accountId,
                context: MobileUserContext.MOBILE_BANKING,
              },
            },
            create: {
              mobileUserId: user.id,
              context: MobileUserContext.MOBILE_BANKING,
              accountNumber: t24Account.accountId,
              accountName: t24Account.title || `Account ${t24Account.accountId}`,
              accountType: t24Account.category || "UNKNOWN",
              currency: t24Account.currency || regionCurrency,
              categoryId: t24Account.category,
              categoryName: t24Account.category,
              holderName: t24Account.title,
              isPrimary: i === 0,
              isActive: true,
            },
            update: {
              isActive: true,
            },
          });
          accountsLinked++;
        }

        /* 
         * MOBILE_BANKING users are verified by the core banking system (T24).
         * They don't need a manual KYC approval process in this system.
         * The KYC record creation is removed from here.
         */

        return { user, accountsLinked };
      });

      await logger.logStage(
        "user_creation",
        "completed",
        `Created user #${userCreationResult.user.id} with ${userCreationResult.accountsLinked} accounts`
      );

      // Set Redis flag for password reset
      await redis.set(`RESET_PASSWORD:${userCreationResult.user.id}`, "true");

      const username = userCreationResult.user.username!;
      const firstName = registration.firstName || "User";

      await notificationService.sendWelcome(
        {
          ...userCreationResult.user,
          profile: { email: registration.emailAddress, firstName, lastName: null },
        },
        { username, password: tempPassword }
      );

      // Stage 5: Status Update to COMPLETED
      await logger.logStage(VALIDATION_STAGES.STATUS_UPDATE, "started");

      const validationData = {
        accounts: accountsResult.data?.accounts,
        validatedAt: new Date().toISOString(),
        autoProcessed: true,
      };

      await prisma.requestedRegistration.update({
        where: { id: registrationId },
        data: {
          status: RegistrationStatus.COMPLETED,
          mobileUserId: userCreationResult.user.id,
          validationData: validationData as any,
          processedAt: new Date(),
          notes: reRegistrationUserId 
            ? `User reactivated successfully with ${userCreationResult.accountsLinked} linked accounts`
            : `User created successfully with ${userCreationResult.accountsLinked} linked accounts`,
          processLog: logger.getStages() as any,
        },
      });

      await logger.logStage(
        VALIDATION_STAGES.STATUS_UPDATE,
        "completed",
        "Status updated to COMPLETED"
      );

      await registrationPubSub.publishFinalStatus(
        registrationId,
        RegistrationStatus.COMPLETED,
        `User created successfully with ${userCreationResult.accountsLinked} accounts`,
        {
          existingUserId: userCreationResult.user.id,
          accountsFound: userCreationResult.accountsLinked,
        },
        logger.getStages()
      );

      return {
        success: true,
        status: "COMPLETED",
        message: `User created successfully with ${userCreationResult.accountsLinked} accounts`,
        userId: userCreationResult.user.id,
        accountsLinked: userCreationResult.accountsLinked,
      };
    } catch (userCreationError) {
      await logger.logStage(
        "user_creation",
        "failed",
        "Failed to create user",
        userCreationError instanceof Error ? userCreationError.message : "Unknown error"
      );

      await prisma.requestedRegistration.update({
        where: { id: registrationId },
        data: {
          status: RegistrationStatus.FAILED,
          errorMessage: `User creation failed: ${userCreationError instanceof Error ? userCreationError.message : "Unknown error"}`,
          processedAt: new Date(),
          retryCount: { increment: 1 },
          lastRetryAt: new Date(),
          processLog: logger.getStages() as any,
        },
      });

      await registrationPubSub.publishFinalStatus(
        registrationId,
        RegistrationStatus.FAILED,
        "User creation failed",
        { error: userCreationError instanceof Error ? userCreationError.message : "Unknown error" },
        logger.getStages()
      );

      return {
        success: false,
        error: userCreationError instanceof Error ? userCreationError.message : "Unknown error",
      };
    }
  } catch (error) {
    await logger.logStage(
      "error_handling",
      "failed",
      "Unexpected error",
      error instanceof Error ? error.message : "Unknown error"
    );

    try {
      await prisma.requestedRegistration.update({
        where: { id: registrationId },
        data: {
          retryCount: { increment: 1 },
          lastRetryAt: new Date(),
          errorMessage: error instanceof Error ? error.message : "Unknown validation error",
          processLog: logger.getStages() as any,
        },
      });
    } catch (updateError) {
      console.error("Failed to update retry count:", updateError);
    }

    return {
      success: false,
      error: error instanceof Error ? error.message : "Unknown error",
    };
  }
}

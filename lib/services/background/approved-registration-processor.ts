import cron, { ScheduledTask } from "node-cron";
import { prisma } from "@/lib/db/prisma";
import { redis } from "@/lib/db/redis";
import { registrationPubSub } from "@/lib/redis/registration-pubsub";
import { RegistrationStatus, type Prisma } from "@prisma/client";
import bcrypt from "bcryptjs";
import { notificationService } from "@/lib/services/notifications";
import { generateUniqueUsername } from "@/lib/utils/username";
import { ConfigurationService } from "@/lib/services/configuration-service";
import { getRegionCurrency } from "@/lib/config/region-config";

const PROCESSING_PREFIX = "PROCESSING_REGISTRATION:";

/**
 * Approved Registration Processor
 * 
 * Background service that processes APPROVED registrations that haven't been 
 * converted to users yet.
 * 
 * Handles:
 * - Legacy APPROVED registrations (from before automatic user creation)
 * - Registrations that failed during user creation
 * - Edge cases where user creation was skipped
 * 
 * Runs every 5 minutes.
 */
class ApprovedRegistrationProcessor {
    private cronJob: ScheduledTask | null = null;
    private isProcessing = false;

    /**
     * Start the processor
     */
    start(): void {
        if (this.cronJob) {
            console.log("⚠️  Approved registration processor already running");
            return;
        }

        console.log("🚀 Starting approved registration processor...");

        // Run every 5 minutes
        this.cronJob = cron.schedule("*/5 * * * *", async () => {
            await this.processApprovedRegistrations();
        });

        console.log("✅ Approved registration processor started");
    }

    /**
     * Stop the processor
     */
    stop(): void {
        if (this.cronJob) {
            this.cronJob.stop();
            this.cronJob = null;
            console.log("✅ Approved registration processor stopped");
        }
    }

    /**
     * Process all approved registrations without users
     */
    private async processApprovedRegistrations(): Promise<void> {
        if (this.isProcessing) return;
        this.isProcessing = true;

        try {
            // Find all APPROVED registrations without a mobileUserId
            const approvedRegistrations = await prisma.requestedRegistration.findMany({
                where: {
                    status: RegistrationStatus.APPROVED,
                    mobileUserId: null,
                },
                orderBy: {
                    createdAt: "asc",
                },
                take: 10, // Process max 10 at a time
            });

            if (approvedRegistrations.length === 0) {
                return;
            }

            console.log(`📋 Found ${approvedRegistrations.length} approved registration(s) to process`);

            for (const registration of approvedRegistrations) {
                await this.processRegistration(registration.id);
            }

        } catch (error) {
            console.error("❌ Error processing approved registrations:", error);
        } finally {
            this.isProcessing = false;
        }
    }

    /**
     * Process a single approved registration
     */
    private async processRegistration(registrationId: number): Promise<void> {
        const processingKey = `${PROCESSING_PREFIX}${registrationId}`;
        const region = await ConfigurationService.getRegion();
        const regionCurrency = getRegionCurrency(region);

        // Check if already being processed
        const isProcessing = await redis.get(processingKey);
        if (isProcessing) {
            console.log(`⏭️  Registration #${registrationId} is already being processed. Skipping.`);
            return;
        }

        // Set processing flag (5 minute timeout)
        await redis.setex(processingKey, 300, "true");

        try {
            const registration = await prisma.requestedRegistration.findUnique({
                where: { id: registrationId },
            });

            if (!registration) {
                console.log(`❌ Registration #${registrationId} not found`);
                await redis.del(processingKey);
                return;
            }

            // Double-check status and that user doesn't exist
            if (registration.status !== RegistrationStatus.APPROVED || registration.mobileUserId) {
                console.log(`⏭️  Registration #${registrationId} is ${registration.status} or already has user #${registration.mobileUserId}`);
                await redis.del(processingKey);
                return;
            }

            console.log(`🔄 Processing registration #${registrationId} (${registration.customerNumber})`);

            // Get accounts from validation data
            const validationData = registration.validationData as any;
            const accounts = validationData?.accounts || [];

            if (accounts.length === 0) {
                console.log(`❌ No accounts found in validation data for registration #${registrationId}`);
                await redis.del(processingKey);
                return;
            }

            // Check if user already exists for this customer number
            let existingUser = await prisma.mobileUser.findFirst({
                where: {
                    customerNumber: registration.customerNumber,
                    context: "MOBILE_BANKING",
                },
            });

            let userCreationResult;

            if (existingUser) {
                // User already exists, just update the registration
                console.log(`ℹ️  User #${existingUser.id} already exists for customer ${registration.customerNumber}`);

                // Count existing accounts
                const accountCount = await prisma.mobileUserAccount.count({
                    where: { mobileUserId: existingUser.id },
                });

                userCreationResult = {
                    user: existingUser,
                    accountsLinked: accountCount,
                };
            } else {
                // Generate temporary password
                const tempPassword = Math.floor(100000 + Math.random() * 900000).toString();
                const passwordHash = await bcrypt.hash(tempPassword, 12);

                // Create user in transaction
                userCreationResult = await prisma.$transaction(async (tx: any) => {
                    const username = await generateUniqueUsername(
                        tx,
                        registration.firstName,
                        registration.lastName,
                        registration.phoneNumber
                    );

                    // Create MobileUser
                    const user = await tx.mobileUser.create({
                        data: {
                            context: "MOBILE_BANKING",
                            customerNumber: registration.customerNumber,
                            phoneNumber: registration.phoneNumber,
                            username: username,
                            passwordHash,
                            isActive: true,
                            smsNotifications: true,
                            emailNotifications: true,
                            pushNotifications: true,
                        },
                    });

                    // Create MobileUserProfile if we have profile data
                    if (registration.firstName || registration.lastName || registration.emailAddress) {
                        await tx.mobileUserProfile.create({
                            data: {
                                mobileUserId: user.id,
                                firstName: registration.firstName,
                                lastName: registration.lastName,
                                email: registration.emailAddress,
                                phone: registration.phoneNumber,
                            },
                        });
                    }

                    // Link T24 Accounts using upsert to handle duplicates
                    let accountsLinked = 0;
                    for (let i = 0; i < accounts.length; i++) {
                        const t24Account = accounts[i];

                        await tx.mobileUserAccount.upsert({
                            where: {
                                mobileUserId_accountNumber_context: {
                                    mobileUserId: user.id,
                                    accountNumber: t24Account.accountId,
                                    context: "MOBILE_BANKING",
                                },
                            },
                            create: {
                                mobileUserId: user.id,
                                context: "MOBILE_BANKING",
                                accountNumber: t24Account.accountId,
                                accountName: t24Account.title || `Account ${t24Account.accountId}`,
                                accountType: t24Account.category || null,
                                currency: t24Account.currency || regionCurrency,
                                categoryId: t24Account.category,
                                categoryName: t24Account.category,
                                holderName: t24Account.title,
                                isPrimary: i === 0,
                                isActive: true,
                            },
                            update: {},
                        });
                        accountsLinked++;
                    }

                    // Create MobileUserKYC record
                    await tx.mobileUserKYC.upsert({
                        where: { mobileUserId: user.id },
                        create: {
                            mobileUserId: user.id,
                            kycComplete: false,
                        },
                        update: {},
                    });

                    return { user, accountsLinked };
                });

                console.log(`✅ Created user #${userCreationResult.user.id} with ${userCreationResult.accountsLinked} accounts`);

                // Set Redis flag to mark password as temporal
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
            }


            // Update registration to COMPLETED
            await prisma.requestedRegistration.update({
                where: { id: registrationId },
                data: {
                    status: RegistrationStatus.COMPLETED,
                    mobileUserId: userCreationResult.user.id,
                    processedAt: new Date(),
                    notes: `Cron: User created with ${userCreationResult.accountsLinked} linked accounts`,
                },
            });

            // Publish final status
            await registrationPubSub.publishFinalStatus(
                registrationId,
                RegistrationStatus.COMPLETED,
                `User created successfully with ${userCreationResult.accountsLinked} accounts`,
                {
                    existingUserId: userCreationResult.user.id,
                    accountsFound: userCreationResult.accountsLinked,
                },
                []
            );

            // Remove processing flag
            await redis.del(processingKey);

        } catch (error) {
            console.error(`❌ Error processing registration #${registrationId}:`, error);

            // Update to FAILED
            try {
                await prisma.requestedRegistration.update({
                    where: { id: registrationId },
                    data: {
                        status: RegistrationStatus.FAILED,
                        errorMessage: error instanceof Error ? error.message : "Unknown error",
                        retryCount: { increment: 1 },
                        lastRetryAt: new Date(),
                    },
                });
            } catch (updateError) {
                console.error("Failed to update registration status:", updateError);
            }

            // Remove processing flag
            await redis.del(processingKey);
        }
    }
}

// Singleton instance
export const approvedRegistrationProcessor = new ApprovedRegistrationProcessor();

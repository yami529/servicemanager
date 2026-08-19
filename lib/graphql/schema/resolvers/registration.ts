import { prisma } from "@/lib/db/prisma";
import { 
    RegistrationStatus, 
    RegistrationSource, 
    MobileUserContext 
} from "@prisma/client";
import { autoProcessRegistration } from "@/lib/services/registration-processor";
import bcrypt from "bcryptjs";

interface WalletRegistrationInput {
    phoneNumber: string;
    firstName: string;
    lastName: string;
    password: string;
    idNumber?: string;
    idImage?: string;
    deviceId?: string;
    deviceName?: string;
    deviceModel?: string;
    deviceOs?: string;
}

export const registrationResolvers = {
    Query: {
        registrationRequests: async (
            _: any,
            args: {
                page?: number;
                pageSize?: number;
                status?: RegistrationStatus;
                search?: string;
                dateFrom?: string;
                dateTo?: string;
            },
            context: any
        ) => {
            const page = args.page || 1;
            const pageSize = args.pageSize || 20;
            const skip = (page - 1) * pageSize;

            const where: any = {};

            if (args.status) {
                where.status = args.status;
            }

            if (args.search) {
                where.OR = [
                    { customerNumber: { contains: args.search, mode: "insensitive" } },
                    { phoneNumber: { contains: args.search, mode: "insensitive" } },
                    { emailAddress: { contains: args.search, mode: "insensitive" } },
                    { firstName: { contains: args.search, mode: "insensitive" } },
                    { lastName: { contains: args.search, mode: "insensitive" } },
                    { sourceIp: { contains: args.search, mode: "insensitive" } },
                ];
            }

            if (args.dateFrom || args.dateTo) {
                where.createdAt = {};
                if (args.dateFrom) {
                    where.createdAt.gte = new Date(args.dateFrom);
                }
                if (args.dateTo) {
                    where.createdAt.lte = new Date(args.dateTo);
                }
            }

            const [registrations, total] = await Promise.all([
                prisma.requestedRegistration.findMany({
                    where,
                    include: {
                        mobileUser: true,
                        processedByUser: true,
                    },
                    orderBy: { createdAt: "desc" },
                    skip,
                    take: pageSize,
                }),
                prisma.requestedRegistration.count({ where }),
            ]);

            return {
                data: registrations,
                pagination: {
                    page,
                    pageSize,
                    total,
                    totalPages: Math.ceil(total / pageSize),
                },
            };
        },

        registrationRequest: async (_: any, args: { id: string | number }, context: any) => {
            const id = typeof args.id === "string" ? parseInt(args.id) : args.id;

            const registration = await prisma.requestedRegistration.findUnique({
                where: { id },
                include: {
                    mobileUser: true,
                    processedByUser: true,
                },
            });

            return registration;
        },
    },

    Mutation: {
        createWalletRegistration: async (
            _: any,
            { input }: { input: WalletRegistrationInput },
            context: any
        ) => {
            try {
                // Check for existing wallet user with this phone
                const existingUser = await prisma.mobileUser.findFirst({
                    where: {
                        phoneNumber: input.phoneNumber,
                        context: MobileUserContext.WALLET,
                    },
                });

                if (existingUser) {
                    return {
                        success: false,
                        message: "Phone number already registered",
                        registrationId: null,
                        requiresOtp: false,
                    };
                }

                // Hash the password before storing
                const passwordHash = await bcrypt.hash(input.password, 12);

                // Create the registration request
                const registration = await prisma.requestedRegistration.create({
                    data: {
                        sourceIp: context?.req?.ip || "unknown",
                        requestBody: input as any,
                        source: RegistrationSource.SELF_SERVICE,
                        context: MobileUserContext.WALLET,
                        phoneNumber: input.phoneNumber,
                        firstName: input.firstName,
                        lastName: input.lastName,
                        password: passwordHash,
                        idNumber: input.idNumber,
                        idImage: input.idImage,
                        deviceId: input.deviceId,
                        deviceName: input.deviceName,
                        deviceModel: input.deviceModel,
                        deviceOs: input.deviceOs,
                        status: RegistrationStatus.PENDING,
                    },
                });

                // Auto-process the registration immediately
                const result = await autoProcessRegistration(registration.id);

                if (result.success) {
                    return {
                        success: true,
                        message: "Registration successful",
                        registrationId: registration.id,
                        requiresOtp: true, // Wallet users need OTP verification
                    };
                } else {
                    return {
                        success: false,
                        message: result.error || "Registration failed",
                        registrationId: registration.id,
                        requiresOtp: false,
                    };
                }
            } catch (error) {
                console.error("Wallet registration error:", error);
                return {
                    success: false,
                    message: error instanceof Error ? error.message : "Registration failed",
                    registrationId: null,
                    requiresOtp: false,
                };
            }
        },
    },
};

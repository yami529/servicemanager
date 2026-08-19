import { getActiveCoreService } from "@/lib/services/core-banking";
import { prisma } from "@/lib/db/prisma";
import { Prisma } from "@prisma/client";
import { GraphQLError } from "graphql";
import { GraphQLContext } from "../../context";
import { withFilter } from "graphql-subscriptions";
import { pubsub, EVENTS } from "../../pubsub";
import { publishBeneficiariesUpdate } from "../../publish-beneficiaries-update";
import { assertEntityNotLocked } from "@/lib/approval/check-lock";
import { checkApprovalRequired } from "@/lib/approval/server-guard";
import { ApprovalRequestType } from "@/lib/approval/types";
import { internal } from "@/lib/graphql/errors";
import { buildPhoneVariants, resolveBeneficiaryLookup } from "@/lib/services/beneficiary-lookup";
import { signConfirmationToken, verifyConfirmationToken } from "@/lib/services/beneficiary-confirmation-token";

async function guardBeneficiaryAction(
  type: ApprovalRequestType,
  payload: unknown,
  context: GraphQLContext,
  targetEntityId?: string
): Promise<void> {
  // Only enforce for admin actions
  if (!context.adminUserId && !context.adminId) {
    return;
  }

  const adminUserId = context.adminUserId;
  if (!adminUserId) {
    throw new GraphQLError("Authentication required", {
      extensions: { code: "UNAUTHENTICATED" },
    });
  }

  const approvalCheck = await checkApprovalRequired(
    type,
    payload,
    adminUserId.toString(),
    context.adminUser?.name ?? null,
    context.adminUser?.email ?? "",
    "Beneficiary",
    targetEntityId
  );

  if (approvalCheck.approvalRequired) {
    throw new GraphQLError(approvalCheck.message!, {
      extensions: {
        code: "APPROVAL_REQUIRED",
        requestId: approvalCheck.approvalRequest._id.toString(),
      },
    });
  }
}

function buildBeneficiaryWhere(userId: string, type?: string) {
  const where: any = {
    userId: parseInt(userId),
  };

  if (type && type.toUpperCase() !== 'ALL') {
    if (type === "BANK") {
      where.beneficiaryType = {
        in: ["FDH_BANK", "EXTERNAL_BANK"],
      };
    } else if (type === "WALLET") {
      where.beneficiaryType = {
        in: ["FDH_WALLET", "EXTERNAL_WALLET"],
      };
    } else {
      where.beneficiaryType = type;
    }
  }

  return where;
}

function mapBeneficiary(b: any) {
  return {
    id: b.id.toString(),
    userId: b.userId,
    name: b.name,
    beneficiaryType: b.beneficiaryType,
    accountNumber: b.accountNumber,
    externalBankType: b.externalBankType,
    externalBankId: b.externalBankId,
    description: b.description,
    isActive: b.isActive,
    createdAt: b.createdAt.toISOString(),
    updatedAt: b.updatedAt.toISOString(),
    user: b.user ? {
      ...b.user,
      id: b.user.id.toString(),
      createdAt: b.user.createdAt.toISOString(),
      updatedAt: b.user.updatedAt.toISOString(),
    } : null,
  };
}

export const beneficiaryResolvers = {
  Query: {
    beneficiaries: async (
      _: unknown,
      { userId, type }: { userId: string; type?: string },
      context: GraphQLContext
    ) => {
      // Authorization
      const requestedUserId = parseInt(userId);
      if (!context.adminUser && Number(context.userId) !== requestedUserId) {
        throw new GraphQLError("Forbidden", {
          extensions: { code: "FORBIDDEN" },
        });
      }

      const where = buildBeneficiaryWhere(userId, type);

      const beneficiaries = await prisma.beneficiary.findMany({
        where,
        include: {
          user: true,
        },
        orderBy: {
          createdAt: "desc",
        },
      });

      return beneficiaries.map((b: any) => mapBeneficiary(b));
    },

    beneficiariesPaginated: async (
      _: unknown,
      { userId, type, page, pageSize, search }: { userId: string; type?: string; page?: number; pageSize?: number; search?: string },
      context: GraphQLContext
    ) => {
      const requestedUserId = parseInt(userId);
      if (!context.adminUser && Number(context.userId) !== requestedUserId) {
        throw new GraphQLError("Forbidden", {
          extensions: { code: "FORBIDDEN" },
        });
      }

      const p = Math.max(1, page ?? 1);
      const ps = Math.max(1, pageSize ?? 10);
      const skip = (p - 1) * ps;

      const where = buildBeneficiaryWhere(userId, type);
      if (search) {
        where.OR = [
          { name: { contains: search, mode: "insensitive" } },
          { accountNumber: { contains: search, mode: "insensitive" } },
        ];
      }

      const [beneficiaries, total] = await Promise.all([
        prisma.beneficiary.findMany({
          where,
          include: { user: true },
          orderBy: { createdAt: "desc" },
          skip,
          take: ps,
        }),
        prisma.beneficiary.count({ where }),
      ]);

      return {
        data: beneficiaries.map((b: any) => mapBeneficiary(b)),
        pagination: {
          page: p,
          pageSize: ps,
          total,
          totalPages: Math.ceil(total / ps),
        },
      };
    },

    allBeneficiaries: async (
      _: unknown,
      { type }: { type?: string },
      context: GraphQLContext
    ) => {
      const where: any = {};

      if (type && type.toUpperCase() !== 'ALL') {
        if (type === "BANK") {
          where.beneficiaryType = { in: ["FDH_BANK", "EXTERNAL_BANK"] };
        } else if (type === "WALLET") {
          where.beneficiaryType = { in: ["FDH_WALLET", "EXTERNAL_WALLET"] };
        } else {
          where.beneficiaryType = type;
        }
      }

      const beneficiaries = await prisma.beneficiary.findMany({
        where,
        include: { user: true },
        orderBy: { createdAt: "desc" },
      });

      return beneficiaries.map((b: any) => ({
        id: b.id.toString(),
        userId: b.userId,
        name: b.name,
        beneficiaryType: b.beneficiaryType,

        accountNumber: b.accountNumber,



        externalBankId: b.externalBankId,
        externalBankType: b.externalBankType,
        description: b.description,
        isActive: b.isActive,
        createdAt: b.createdAt.toISOString(),
        updatedAt: b.updatedAt.toISOString(),
        user: b.user ? {
          ...b.user,
          id: b.user.id.toString(),
          createdAt: b.user.createdAt.toISOString(),
          updatedAt: b.user.updatedAt.toISOString(),
        } : null,
      }));
    },

    beneficiary: async (_: unknown, { id }: { id: string }, context: GraphQLContext) => {
      const beneficiary = await prisma.beneficiary.findUnique({
        where: { id: parseInt(id) },
        include: {
          user: true,
        },
      });

      if (!beneficiary) return null;

      // Authorization
      if (!context.adminUser && Number(context.userId) !== beneficiary.userId) {
        throw new GraphQLError("Forbidden", {
          extensions: { code: "FORBIDDEN" },
        });
      }

      return {
        id: beneficiary.id.toString(),
        userId: beneficiary.userId,
        name: beneficiary.name,
        beneficiaryType: beneficiary.beneficiaryType,

        accountNumber: beneficiary.accountNumber,



        externalBankId: beneficiary.externalBankId,
        externalBankType: beneficiary.externalBankType,
        description: beneficiary.description,
        isActive: beneficiary.isActive,
        createdAt: beneficiary.createdAt.toISOString(),
        updatedAt: beneficiary.updatedAt.toISOString(),
        user: beneficiary.user ? {
          ...beneficiary.user,
          id: beneficiary.user.id.toString(),
          createdAt: beneficiary.user.createdAt.toISOString(),
          updatedAt: beneficiary.user.updatedAt.toISOString(),
        } : null,
      };
    },
  },

  Mutation: {
    validateBeneficiary: async (
      _: unknown,
      { input }: { input: {
        accountNumber?: string;
        beneficiaryType: string;
        phoneNumber?: string;
        bankCode?: string;
      } },
      context: GraphQLContext
    ) => {
      const accountNumber = input.accountNumber?.trim() || input.phoneNumber?.trim();
      const beneficiaryType = input.beneficiaryType;

      if (!accountNumber) {
        return {
          success: false,
          accountName: null,
          message: "Account/phone number is required",
        };
      }

      const validation = await validateBeneficiaryInput({
        ...input,
        accountNumber,
        beneficiaryType,
      });

      if (!validation.valid) {
        return {
          success: false,
          accountName: null,
          message: validation.error || "Invalid beneficiary input",
        };
      }

      try {
        if (beneficiaryType === "FDH_BANK") {
          const coreService = await getActiveCoreService();
          const result = await coreService.getFormattedDetails(accountNumber);
          if (!result.ok || !result.data) {
            return {
              success: false,
              accountName: null,
              message: result.error || "Account not found or invalid",
            };
          }
          return {
            success: true,
            accountName: result.data.holderName || null,
            message: "Account validated successfully",
          };
        }

        if (beneficiaryType === "FDH_WALLET") {
          const phoneVariants = buildPhoneVariants(accountNumber);
          const walletUser = await prisma.mobileUser.findFirst({
            where: {
              context: "WALLET",
              phoneNumber: { in: phoneVariants },
              isActive: true,
              isBlocked: false,
            },
            include: { profile: true },
          });

          if (!walletUser) {
            return {
              success: false,
              accountName: null,
              message: "Wallet account not found or inactive",
            };
          }

          const accountName = walletUser.profile
            ? `${walletUser.profile.firstName || ""} ${walletUser.profile.lastName || ""}`.trim() || walletUser.username || null
            : walletUser.username || null;

          return {
            success: true,
            accountName,
            message: "Wallet account validated successfully",
          };
        }

        return {
          success: true,
          accountName: null,
          message: "Beneficiary input is valid",
        };
      } catch (error: any) {
        console.error("validateBeneficiary error:", error);
        return {
          success: false,
          accountName: null,
          message: error.message || "Failed to validate beneficiary",
        };
      }
    },

    createBeneficiary: async (
      _: unknown,
      { input }: { input: any },
      context: GraphQLContext
    ) => {
      if (context.adminUser) {
        throw new GraphQLError(
          "Beneficiary management is not available to admin users.",
          { extensions: { code: "FORBIDDEN" } }
        );
      }

      // Authorization & Input preparation
      let actualUserId: number;
      if (context.mobileUser) {
        actualUserId = context.mobileUser.id;
      } else if (context.adminUser) {
        actualUserId = parseInt(input.userId);
      } else {
        actualUserId = Number(context.userId);
        if (actualUserId !== Number(input.userId)) {
          throw new GraphQLError("Forbidden", {
            extensions: { code: "FORBIDDEN" },
          });
        }
      }

      // Prevent conflicting beneficiary changes for this user
      await assertEntityNotLocked("MobileUser", actualUserId.toString());

      await guardBeneficiaryAction(
        ApprovalRequestType.BENEFICIARY_CREATE,
        input,
        context,
        input.userId
      );

      const actualInput = {
        ...input,
        userId: actualUserId,
      };

      // Normalize the account number once and use this single trimmed value
      // everywhere below (duplicate check, lookup, token sign/verify, the
      // CONFIRMATION_REQUIRED error extensions, and the final create) so the
      // verified value, the token-bound value, and the persisted value can
      // never diverge by whitespace.
      const accountNumber = actualInput.accountNumber?.trim() || null;

      // Validate type-specific required fields
      const validation = await validateBeneficiaryInput(actualInput);
      if (!validation.valid) {
        throw new GraphQLError(validation.error || "Invalid input", {
          extensions: { code: "BAD_USER_INPUT" },
        });
      }

      // Pre-check for duplicates
      const existing = await prisma.beneficiary.findFirst({
        where: {
          userId: actualInput.userId,
          beneficiaryType: actualInput.beneficiaryType,
          accountNumber,
        },
      });

      if (existing) {
        throw new GraphQLError("A beneficiary with these details already exists for your account.", {
          extensions: { code: "BAD_USER_INPUT" },
        });
      }

      const lookup = await resolveBeneficiaryLookup({
        beneficiaryType: actualInput.beneficiaryType,
        accountNumber,
        externalBankType: actualInput.externalBankType,
      });

      if (lookup) {
        if (!lookup.found) {
          throw new GraphQLError(lookup.message || "Account not found", {
            extensions: { code: "BAD_USER_INPUT" },
          });
        }

        const confirmed = actualInput.confirmationToken
          ? verifyConfirmationToken(actualInput.confirmationToken, {
              userId: actualUserId,
              beneficiaryType: actualInput.beneficiaryType,
              accountNumber,
            })
          : null;

        if (!confirmed) {
          throw new GraphQLError("Please confirm the account details", {
            extensions: {
              code: "CONFIRMATION_REQUIRED",
              lookedUpName: lookup.lookedUpName,
              accountNumber,
              confirmationToken: signConfirmationToken({
                userId: actualUserId,
                beneficiaryType: actualInput.beneficiaryType,
                accountNumber,
                lookedUpName: lookup.lookedUpName,
              }),
            },
          });
        }
      }

      // Create beneficiary
      try {
        const beneficiary = await prisma.beneficiary.create({
          data: {
            userId: actualInput.userId,
            name: actualInput.name.trim(),
            beneficiaryType: actualInput.beneficiaryType,
            accountNumber,
            externalBankType: actualInput.externalBankType || null,
            externalBankId: actualInput.externalBankId || null,
            description: actualInput.description?.trim() || null,
            isActive: actualInput.isActive ?? true,
          },
          include: {
            user: true,
          },
        });

        // Publish update to subscribers
        await publishBeneficiariesUpdate(actualInput.userId);

        return {
          id: beneficiary.id.toString(),
          userId: beneficiary.userId,
          name: beneficiary.name,
          beneficiaryType: beneficiary.beneficiaryType,

          accountNumber: beneficiary.accountNumber,



          externalBankId: beneficiary.externalBankId,
          externalBankType: beneficiary.externalBankType,
          description: beneficiary.description,
          isActive: beneficiary.isActive,
          createdAt: beneficiary.createdAt.toISOString(),
          updatedAt: beneficiary.updatedAt.toISOString(),
          user: beneficiary.user ? {
            ...beneficiary.user,
            id: beneficiary.user.id.toString(),
            createdAt: beneficiary.user.createdAt.toISOString(),
            updatedAt: beneficiary.user.updatedAt.toISOString(),
          } : null,
        };
      } catch (error: any) {
        if (error instanceof Prisma.PrismaClientKnownRequestError) {
          if (error.code === "P2002") {
            throw new GraphQLError("A beneficiary with these details already exists.", {
              extensions: { code: "BAD_USER_INPUT" },
            });
          }
        }
        internal("Operation failed. Please try again.");
      }
    },

    updateBeneficiary: async (
      _: unknown,
      { id, input }: { id: string; input: any },
      context: GraphQLContext
    ) => {
      if (context.adminUser) {
        throw new GraphQLError(
          "Beneficiary management is not available to admin users.",
          { extensions: { code: "FORBIDDEN" } }
        );
      }

      const existing = await prisma.beneficiary.findUnique({
        where: { id: parseInt(id) },
      });

      if (!existing) {
        throw new GraphQLError("Beneficiary not found", {
          extensions: { code: "NOT_FOUND" },
        });
      }

      // Authorization
      if (!context.adminUser && Number(context.userId) !== existing.userId) {
        throw new GraphQLError("Forbidden", {
          extensions: { code: "FORBIDDEN" },
        });
      }

      // Prevent conflicting changes while a pending approval exists on this beneficiary
      await assertEntityNotLocked("Beneficiary", id);

      await guardBeneficiaryAction(
        ApprovalRequestType.BENEFICIARY_UPDATE,
        { id, ...input },
        context,
        id
      );

      // Validate type-specific required fields. Merge with the existing
      // record so a partial update (e.g. changing only the nickname) is
      // validated against the resultant beneficiary, not just the fields
      // present in this particular request.
      const validation = await validateBeneficiaryInput({ ...existing, ...input });
      if (!validation.valid) {
        throw new GraphQLError(validation.error || "Invalid input", {
          extensions: { code: "BAD_USER_INPUT" },
        });
      }

      const effectiveBeneficiaryType = input.beneficiaryType ?? existing.beneficiaryType;
      // Normalized (trimmed, empty-to-null) account number in effect after this
      // update - the incoming value when the caller supplied one, otherwise the
      // existing stored value. Trimmed once here and reused everywhere below
      // (lookup, token sign/verify, and the CONFIRMATION_REQUIRED extensions) so
      // the verified value and the token-bound value can never diverge by
      // whitespace.
      const effectiveAccountNumber =
        (input.accountNumber !== undefined ? input.accountNumber : existing.accountNumber)?.trim() || null;
      const accountNumberChanged =
        input.accountNumber !== undefined &&
        (input.accountNumber ?? "").trim() !== (existing.accountNumber ?? "").trim();
      const beneficiaryTypeChanged =
        input.beneficiaryType !== undefined && input.beneficiaryType !== existing.beneficiaryType;
      const identityChanged = accountNumberChanged || beneficiaryTypeChanged;

      const lookup = identityChanged
        ? await resolveBeneficiaryLookup({
            beneficiaryType: effectiveBeneficiaryType,
            accountNumber: effectiveAccountNumber,
            externalBankType: input.externalBankType ?? existing.externalBankType,
          })
        : null;

      if (lookup) {
        // Not-found must hard-block regardless of any token presented - a
        // stale-but-still-cryptographically-valid token from an earlier
        // request (where the account WAS found) must never let a
        // since-become-not-found account slip through. This check runs on
        // the lookup result from THIS request, not from whenever the token
        // was originally issued, so it can never be bypassed by replaying
        // an old token. (Found via task review during Task 4 - the
        // original nested structure let a valid token skip this check
        // entirely; fixed here and in Task 4 to check not-found first,
        // unconditionally.)
        if (!lookup.found) {
          throw new GraphQLError(lookup.message || "Account not found", {
            extensions: { code: "BAD_USER_INPUT" },
          });
        }

        const confirmed = input.confirmationToken
          ? verifyConfirmationToken(input.confirmationToken, {
              userId: existing.userId,
              beneficiaryType: effectiveBeneficiaryType,
              accountNumber: effectiveAccountNumber,
            })
          : null;

        if (!confirmed) {
          throw new GraphQLError("Please confirm the account details", {
            extensions: {
              code: "CONFIRMATION_REQUIRED",
              lookedUpName: lookup.lookedUpName,
              accountNumber: effectiveAccountNumber,
              confirmationToken: signConfirmationToken({
                userId: existing.userId,
                beneficiaryType: effectiveBeneficiaryType,
                accountNumber: effectiveAccountNumber,
                lookedUpName: lookup.lookedUpName,
              }),
            },
          });
        }
      }

      const beneficiary = await prisma.beneficiary.update({
        where: { id: parseInt(id) },
        data: {
          ...(input.name !== undefined && { name: input.name.trim() }),
          ...(input.beneficiaryType !== undefined && { beneficiaryType: input.beneficiaryType }),
          ...(input.accountNumber !== undefined && { accountNumber: input.accountNumber?.trim() || null }),
          ...(input.externalBankType !== undefined && { externalBankType: input.externalBankType || null }),
          ...(input.externalBankId !== undefined && { externalBankId: input.externalBankId || null }),
          ...(input.description !== undefined && { description: input.description?.trim() || null }),
          ...(input.isActive !== undefined && { isActive: input.isActive }),
        },
        include: {
          user: true,
        },
      });

      // Publish update to subscribers
      await publishBeneficiariesUpdate(beneficiary.userId);

      return {
        id: beneficiary.id.toString(),
        userId: beneficiary.userId,
        name: beneficiary.name,
        beneficiaryType: beneficiary.beneficiaryType,

        accountNumber: beneficiary.accountNumber,



        externalBankType: beneficiary.externalBankType,
        externalBankId: beneficiary.externalBankId,
        description: beneficiary.description,
        isActive: beneficiary.isActive,
        createdAt: beneficiary.createdAt.toISOString(),
        updatedAt: beneficiary.updatedAt.toISOString(),
        user: beneficiary.user ? {
          ...beneficiary.user,
          id: beneficiary.user.id.toString(),
          createdAt: beneficiary.user.createdAt.toISOString(),
          updatedAt: beneficiary.user.updatedAt.toISOString(),
        } : null,
      };
    },

    deleteBeneficiary: async (_: unknown, { id }: { id: string }, context: GraphQLContext) => {
      const existing = await prisma.beneficiary.findUnique({
        where: { id: parseInt(id) },
      });

      if (!existing) {
        throw new GraphQLError("Beneficiary not found", {
          extensions: { code: "NOT_FOUND" },
        });
      }

      // Authorization
      if (!context.adminUser && Number(context.userId) !== existing.userId) {
        throw new GraphQLError("Forbidden", {
          extensions: { code: "FORBIDDEN" },
        });
      }

      // Prevent conflicting changes while a pending approval exists on this beneficiary
      await assertEntityNotLocked("Beneficiary", id);

      await guardBeneficiaryAction(
        ApprovalRequestType.BENEFICIARY_DELETE,
        { id },
        context,
        id
      );

      await prisma.beneficiary.delete({
        where: { id: parseInt(id) },
      });

      // Publish update to subscribers
      await publishBeneficiariesUpdate(existing.userId);

      return true;
    },

    toggleBeneficiaryStatus: async (_: unknown, { id }: { id: string }, context: GraphQLContext) => {
      const beneficiary = await prisma.beneficiary.findUnique({
        where: { id: parseInt(id) },
      });

      if (!beneficiary) {
        throw new GraphQLError("Beneficiary not found", {
          extensions: { code: "NOT_FOUND" },
        });
      }

      // Authorization
      if (!context.adminUser && Number(context.userId) !== beneficiary.userId) {
        throw new GraphQLError("Forbidden", {
          extensions: { code: "FORBIDDEN" },
        });
      }

      // Prevent conflicting changes while a pending approval exists on this beneficiary
      await assertEntityNotLocked("Beneficiary", id);

      await guardBeneficiaryAction(
        ApprovalRequestType.BENEFICIARY_TOGGLE_STATUS,
        { id },
        context,
        id
      );

      const updated = await prisma.beneficiary.update({
        where: { id: parseInt(id) },
        data: {
          isActive: !beneficiary.isActive,
        },
        include: {
          user: true,
        },
      });

      // Publish update to subscribers
      await publishBeneficiariesUpdate(updated.userId);

      return {
        id: updated.id.toString(),
        userId: updated.userId,
        name: updated.name,
        beneficiaryType: updated.beneficiaryType,

        accountNumber: updated.accountNumber,


        externalBankType: updated.externalBankType,
        externalBankId: updated.externalBankId,
        description: updated.description,
        isActive: updated.isActive,
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
        user: updated.user ? {
          ...updated.user,
          id: updated.user.id.toString(),
          createdAt: updated.user.createdAt.toISOString(),
          updatedAt: updated.user.updatedAt.toISOString(),
        } : null,
      };
    },
  },
  Subscription: {
    beneficiariesUpdated: {
      subscribe: withFilter(
        () => pubsub.asyncIterator(EVENTS.BENEFICIARIES_UPDATED),
        (payload: any, args: { userId?: string } | undefined, context: any) => {
          // Mobile callers may only subscribe to their own beneficiary updates;
          // admins may watch any user's updates.
          if (context?.userId && String(context.userId) !== args?.userId) {
            return false;
          }
          return payload.userId === args?.userId;
        },
      ),
      resolve: (payload: any) => payload.beneficiaries,
    },
  },
  Beneficiary: {
    externalBank: async (parent: any) => {
      if (parent.externalBankId) {
        return await prisma.externalBank.findUnique({
          where: { id: parent.externalBankId },
        });
      }

      if (!parent.externalBankType) return null;

      // Fallback for legacy data without ID
      const externalBank = await prisma.externalBank.findFirst({
        where: {
          type: parent.externalBankType,
          isActive: true,
        },
      });

      return externalBank;
    },
  },
};

// Validation helper
async function validateBeneficiaryInput(input: any): Promise<{
  valid: boolean;
  error?: string;
}> {
  const { beneficiaryType, accountNumber, externalBankType } = input;

  switch (beneficiaryType) {
    case "FDH_WALLET":
      if (!accountNumber || accountNumber.trim() === "") {
        return {
          valid: false,
          error: `Phone number is required for ${beneficiaryType} beneficiaries`,
        };
      }
      break;

    case "EXTERNAL_WALLET":
      if (!accountNumber || accountNumber.trim() === "") {
        return {
          valid: false,
          error: `Phone number is required for ${beneficiaryType} beneficiaries`,
        };
      }
      if (!externalBankType || externalBankType !== "WALLET") {
        return {
          valid: false,
          error: "External bank type must be WALLET for wallet beneficiaries",
        };
      }
      break;

    case "FDH_BANK":
      if (!accountNumber || accountNumber.trim() === "") {
        return {
          valid: false,
          error: "Account number is required for FDH_BANK beneficiaries",
        };
      }
      break;

    case "EXTERNAL_BANK":
      if (!accountNumber || accountNumber.trim() === "") {
        return {
          valid: false,
          error: "Account number is required for EXTERNAL_BANK beneficiaries",
        };
      }
      if (!externalBankType || externalBankType !== "BANK") {
        return {
          valid: false,
          error: "External bank type must be BANK for bank beneficiaries",
        };
      }
      break;

    case "REGISTER_GENERAL":
    case "SELF":
      // These types may not require an account number
      break;

    default:
      // For any other type, check if it's a valid biller slug in the database
      const biller = await prisma.biller.findUnique({
        where: { slug: beneficiaryType },
      });

      if (!biller) {
        return {
          valid: false,
          error: "Invalid beneficiary type",
        };
      }

      // Generic biller beneficiary validation
      if (!accountNumber || accountNumber.trim() === "") {
        return {
          valid: false,
          error: "Account/Phone/Meter number is required for this beneficiary type",
        };
      }
      break;
  }

  return { valid: true };
}

// Ensure Query and Mutation are already defined in beneficiaryResolvers before this point or merge them correctly
// The previous structure was export const beneficiaryResolvers = { Query: { ... }, Mutation: { ... } };
// I should add Subscription to the existing object if possible, but since I'm at the end of the file, 
// I'll just append it to the exported object structure.

// Wait, the original code had everything inside beneficiaryResolvers.
// Let's just fix the end of the existing beneficiaryResolvers object.

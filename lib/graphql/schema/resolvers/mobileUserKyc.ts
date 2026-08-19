import { prisma } from "@/lib/db/prisma";
import { AuditStatus, AuditUserType, auditLogger, AuditEventType } from "@/lib/audit";
import { ApprovalRequestType } from "@/lib/approval/types";
import { checkApprovalRequired } from "@/lib/approval/server-guard";
import { findPendingRequestByEntity } from "@/lib/approval/mongo-store";
import { releaseEntityLock } from "@/lib/approval/redis-lock";
import { GraphQLError } from "graphql";
import { notFound } from "@/lib/graphql/errors";
import { WalletTierService } from "@/lib/services/wallet-tiers";
import { ConfigurationService } from "@/lib/services/configuration-service";
import { getRegionCurrency } from "@/lib/config/region-config";

export const mobileUserKYCResolvers = {
  MobileUserKYC: {
    async user(parent: any) {
      return await prisma.mobileUser.findUnique({
        where: { id: parent.mobileUserId },
      });
    },
    async walletTier(parent: any) {
      if (!parent.walletTierId) return null;
      return await prisma.walletTier.findUnique({
        where: { id: parent.walletTierId },
      });
    },
    async formSubmissions(parent: any) {
      const [submissions, extraRequirements] = await Promise.all([
        prisma.mobileUserKYCFormSubmission.findMany({
          where: { mobileUserKYCId: parent.id },
          include: { form: true },
          orderBy: { createdAt: "asc" },
        }),
        parent.walletTierId
          ? prisma.walletTierExtraRequirement.findMany({
              where: { walletTierId: parent.walletTierId },
              select: { formId: true, position: true },
            })
          : Promise.resolve([]),
      ]);

      const positionMap = new Map(
        extraRequirements.map((r: any) => [r.formId, r.position])
      );

      return submissions.map((s: any) => ({
        id: s.id.toString(),
        formId: s.formId,
        formName: s.form?.name || "Unknown Form",
        position: positionMap.get(s.formId) ?? 0,
        responses: s.responses,
        isStale: s.form
          ? new Date(s.form.updatedAt).getTime() >
            new Date(s.formUpdatedAt).getTime()
          : false,
        formUpdatedAt: s.formUpdatedAt,
        createdAt: s.createdAt,
        updatedAt: s.updatedAt,
      }));
    },
    async missingExtraRequirements(parent: any) {
      if (!parent.walletTierId) return [];

      const [tierRequirements, submissions] = await Promise.all([
        prisma.walletTierExtraRequirement.findMany({
          where: { walletTierId: parent.walletTierId },
          include: { form: true },
          orderBy: { position: "asc" },
        }),
        prisma.mobileUserKYCFormSubmission.findMany({
          where: { mobileUserKYCId: parent.id },
          select: { formId: true },
        }),
      ]);

      const submittedFormIds = new Set(submissions.map((s: any) => s.formId));

      return tierRequirements
        .filter((req: any) => !submittedFormIds.has(req.formId))
        .map((req: any) => ({
          id: req.id,
          walletTierId: req.walletTierId,
          formId: req.formId,
          position: req.position,
          form: req.form,
        }));
    },
  },

  Query: {
    async mobileUserKYC(
      _parent: unknown,
      args: { mobileUserId: number },
      context: any
    ) {
      return await prisma.mobileUserKYC.findUnique({
        where: { mobileUserId: args.mobileUserId },
      });
    },

    async pendingKycVerifications(
      _parent: unknown,
      args: { page?: number; pageSize?: number; search?: string },
      context: any
    ) {
      const page = args.page || 1;
      const pageSize = args.pageSize || 20;
      const skip = (page - 1) * pageSize;

      const where: any = {
        kycComplete: false,
        mobileUser: args.search
          ? {
              context: "WALLET",
              OR: [
                { username: { contains: args.search, mode: "insensitive" } },
                { phoneNumber: { contains: args.search, mode: "insensitive" } },
              ],
            }
          : { context: "WALLET" },
      };

      const [data, total] = await Promise.all([
        prisma.mobileUserKYC.findMany({
          where,
          orderBy: { createdAt: "desc" },
          skip,
          take: pageSize,
        }),
        prisma.mobileUserKYC.count({ where }),
      ]);

      return {
        data,
        pagination: {
          page,
          pageSize,
          total,
          totalPages: Math.ceil(total / pageSize),
        },
      };
    },
  },

  Mutation: {
    async updateMobileUserKYC(
      _parent: unknown,
      args: { mobileUserId: number; input: any },
      context: any
    ) {
      const approvalCheck = await checkApprovalRequired(
        ApprovalRequestType.KYC_VERIFY,
        args,
        context.adminUserId?.toString() ?? "",
        context.adminUser?.name ?? null,
        context.adminUser?.email ?? "",
        "MobileUserKYC",
        String(args.mobileUserId)
      );
      if (approvalCheck.approvalRequired) {
        throw new GraphQLError(approvalCheck.message!, {
          extensions: {
            code: "APPROVAL_REQUIRED",
            requestId: approvalCheck.approvalRequest._id.toString(),
          },
        });
      }

      // Validate walletTierId if provided
      if (args.input.walletTierId !== undefined) {
        const tier = await prisma.walletTier.findUnique({
          where: { id: args.input.walletTierId },
        });
        if (!tier) {
          throw new GraphQLError("Wallet tier not found");
        }
      }

      return await prisma.mobileUserKYC.update({
        where: { mobileUserId: args.mobileUserId },
        data: args.input,
      });
    },

    async approveMobileUserKyc(
      _parent: unknown,
      args: { mobileUserId: number; notes?: string },
      context: any
    ) {
      const approvalCheck = await checkApprovalRequired(
        ApprovalRequestType.KYC_VERIFY,
        args,
        context.adminUserId?.toString() ?? "",
        context.adminUser?.name ?? null,
        context.adminUser?.email ?? "",
        "MobileUserKYC",
        String(args.mobileUserId)
      );
      if (approvalCheck.approvalRequired) {
        throw new GraphQLError(approvalCheck.message!, {
          extensions: {
            code: "APPROVAL_REQUIRED",
            requestId: approvalCheck.approvalRequest._id.toString(),
          },
        });
      }

      // Fetch current KYC with submissions to validate completeness
      const existingKyc = await prisma.mobileUserKYC.findUnique({
        where: { mobileUserId: args.mobileUserId },
        include: {
          mobileUser: true,
          formSubmissions: { include: { form: true } },
          walletTier: { include: { extraRequirements: true } },
        },
      });

      if (!existingKyc) {
        throw notFound("KYC record");
      }

      // Prevent re-approving already-approved KYC
      if (existingKyc.kycComplete) {
        throw new GraphQLError("KYC has already been approved", {
          extensions: { code: "BAD_USER_INPUT" },
        });
      }

      // Validate basic fields are present
      const requiredFields = [
        "idNumber",
        "idImage",
        "dateOfBirth",
        "occupation",
        "employerName",
        "sourceOfFunds",
      ];
      const missingBasicFields = requiredFields.filter(
        (field) => !existingKyc[field as keyof typeof existingKyc]
      );
      if (missingBasicFields.length > 0) {
        throw new GraphQLError(
          `Cannot approve KYC with missing fields: ${missingBasicFields.join(", ")}`
        );
      }

      // Validate extra requirement forms
      if (existingKyc.walletTier?.extraRequirements) {
        const submittedFormIds = new Set(
          existingKyc.formSubmissions.map((s) => s.formId)
        );
        const missingForms = existingKyc.walletTier.extraRequirements.filter(
          (req) => !submittedFormIds.has(req.formId)
        );
        if (missingForms.length > 0) {
          throw new GraphQLError(
            `Cannot approve KYC with missing forms: ${missingForms
              .map((f) => f.formId)
              .join(", ")}`
          );
        }

        // Validate no stale forms
        const staleForms = existingKyc.formSubmissions.filter((sub) => {
          return (
            sub.form &&
            new Date(sub.form.updatedAt).getTime() >
              new Date(sub.formUpdatedAt).getTime()
          );
        });
        if (staleForms.length > 0) {
          throw new GraphQLError(
            `Cannot approve KYC with stale forms: ${staleForms
              .map((s) => s.form?.name || s.formId)
              .join(", ")}`
          );
        }
      }

      const adminId = context.adminId;
      const regionCurrency = getRegionCurrency(await ConfigurationService.getRegion());

      // Approve KYC and fetch user/profile/tier info in a transaction
      const kyc = await prisma.$transaction(async (tx: any) => {
        await tx.mobileUser.update({
          where: { id: args.mobileUserId },
          data: { isActive: true },
        });

        const updatedKyc = await tx.mobileUserKYC.update({
          where: { mobileUserId: args.mobileUserId },
          data: {
            kycComplete: true,
            kycVerifiedAt: new Date(),
          },
          include: {
            mobileUser: {
              include: {
                profile: true,
              },
            },
            walletTier: true,
          },
        });

        if (updatedKyc.mobileUser.context === "WALLET") {
          const profile = updatedKyc.mobileUser.profile;
          const holderName = profile
            ? `${profile.firstName} ${profile.lastName}`.trim()
            : null;

          await tx.mobileUserAccount.upsert({
            where: {
              mobileUserId_accountNumber_context: {
                mobileUserId: args.mobileUserId,
                accountNumber:
                  updatedKyc.mobileUser.phoneNumber ||
                  `WALLET_${args.mobileUserId}`,
                context: "WALLET",
              },
            },
            create: {
              mobileUserId: args.mobileUserId,
              context: "WALLET",
              accountNumber:
                updatedKyc.mobileUser.phoneNumber ||
                `WALLET_${args.mobileUserId}`,
              accountName: "Wallet Account",
              accountType: "WALLET",
              currency: regionCurrency,
              holderName:
                holderName ||
                updatedKyc.mobileUser.username ||
                "Wallet User",
              isPrimary: true,
              isActive: true,
            },
            update: {
              holderName: holderName || undefined,
              isActive: true,
            },
          });
        }

        return updatedKyc;
      });

      auditLogger.log({
        eventType: AuditEventType.ADMIN_CONFIG_CHANGED,
        userId: adminId,
        userType: AuditUserType.ADMIN,
        action: `Approved KYC for user ${kyc.mobileUser.username || kyc.mobileUser.phoneNumber}`,
        entityType: "MobileUserKYC",
        entityId: kyc.id.toString(),
        status: AuditStatus.SUCCESS,
        details: { notes: args.notes },
        source: "admin-panel",
      });

      return kyc;
    },

    async rejectMobileUserKyc(
      _parent: unknown,
      args: { mobileUserId: number; reason: string },
      context: any
    ) {
      const adminId = context.adminId;

      const kyc = await prisma.mobileUserKYC.findUnique({
        where: { mobileUserId: args.mobileUserId },
        include: { mobileUser: true },
      });

      if (!kyc) {
        throw notFound("KYC record");
      }

      // Update KYC record to reflect rejection
      await prisma.mobileUserKYC.update({
        where: { mobileUserId: args.mobileUserId },
        data: {
          kycComplete: false,
          kycVerifiedAt: null,
          nrbStatusReason: args.reason,
        },
      });

      // Release any pending approval locks for this entity
      const pendingRequest = await findPendingRequestByEntity(
        "MobileUserKYC",
        String(args.mobileUserId)
      );
      if (pendingRequest) {
        await releaseEntityLock(
          "MobileUserKYC",
          String(args.mobileUserId)
        );
      }

      auditLogger.log({
        eventType: AuditEventType.ADMIN_CONFIG_CHANGED,
        userId: adminId,
        userType: AuditUserType.ADMIN,
        action: `Rejected KYC for user ${kyc.mobileUser.username || kyc.mobileUser.phoneNumber}`,
        entityType: "MobileUserKYC",
        entityId: kyc.id.toString(),
        status: AuditStatus.FAILURE,
        details: { reason: args.reason },
        source: "admin-panel",
      });

      return await prisma.mobileUserKYC.findUnique({
        where: { mobileUserId: args.mobileUserId },
      });
    },

    async upgradeWalletUserTier(
      _parent: unknown,
      args: { mobileUserId: number; newTierId: number },
      context: any
    ) {
      return WalletTierService.upgradeUserTier(args.mobileUserId, args.newTierId);
    },

    async submitKycExtraRequirements(
      _parent: unknown,
      args: { mobileUserId: number; formId: string; responses: any },
      context: any
    ) {
      const kyc = await prisma.mobileUserKYC.findUnique({
        where: { mobileUserId: args.mobileUserId },
        include: { walletTier: { include: { extraRequirements: true } } },
      });

      if (!kyc) {
        throw new GraphQLError("KYC record not found");
      }

      const isRequiredForm = kyc.walletTier?.extraRequirements.some(
        (req: any) => req.formId === args.formId
      );

      if (!isRequiredForm) {
        throw new GraphQLError(
          "Form is not an extra requirement for the current tier"
        );
      }

      const form = await prisma.form.findUnique({
        where: { id: args.formId },
      });

      if (!form) {
        throw new GraphQLError("Form not found");
      }

      await prisma.mobileUserKYCFormSubmission.upsert({
        where: {
          mobileUserKYCId_formId: {
            mobileUserKYCId: kyc.id,
            formId: args.formId,
          },
        },
        create: {
          mobileUserKYCId: kyc.id,
          formId: args.formId,
          responses: args.responses,
          formUpdatedAt: form.updatedAt,
        },
        update: {
          responses: args.responses,
          formUpdatedAt: form.updatedAt,
        },
      });

      return await prisma.mobileUserKYC.findUnique({
        where: { mobileUserId: args.mobileUserId },
      });
    },
  },
};

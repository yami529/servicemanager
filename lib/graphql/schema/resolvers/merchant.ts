import { prisma } from "@/lib/db/prisma";
import { GraphQLError } from "graphql";
import { TransactionService } from "@/lib/services/transactions/transaction-service";
import { TransferType, TransactionType, MobileUserContext } from "@prisma/client";
import { ApprovalRequestType } from "@/lib/approval/types";
import { checkApprovalRequired } from "@/lib/approval/server-guard";
import { encryptQRPayload, decryptQRPayload } from "@/lib/utils/qr-payload";
import { checkRateLimit } from "@/lib/utils/rate-limit";
import { OtpService, OtpPurpose, OtpError } from "@/lib/services/otp-service";
import { MerchantService } from "@/lib/services/merchant-service";
import { notificationService } from "@/lib/services/notifications";
import { redis } from "@/lib/db/redis";
import crypto from "crypto";

import type { GraphQLContext } from "@/lib/graphql/context";

// Shared by generateMerchantQRPayload (called directly) and
// generateTransferQRPayload (called when it detects a MERCHANT-context user)
// so there is exactly one place that resolves a merchant's own QR payload.
async function buildMerchantQrPayload(userId: number, amount?: unknown) {
  const user = await prisma.mobileUser.findUnique({
    where: { id: userId },
    select: { context: true, customerNumber: true, username: true },
  });

  if (!user || user.context !== MobileUserContext.MERCHANT || !user.customerNumber) {
    throw new GraphQLError("User is not a merchant user", {
      extensions: { code: "FORBIDDEN" },
    });
  }

  const merchant = await prisma.merchant.findFirst({
    where: { customerNumber: user.customerNumber },
  });

  if (!merchant) {
    throw new GraphQLError("Merchant not found", {
      extensions: { code: "NOT_FOUND" },
    });
  }

  if (!merchant.isActive) {
    throw new GraphQLError("This merchant is no longer accepting payments.", {
      extensions: { code: "FORBIDDEN" },
    });
  }

  if (!merchant.paymentAccountNumber) {
    throw new GraphQLError("Merchant payment account not configured", {
      extensions: { code: "BAD_REQUEST" },
    });
  }

  if (!user.username) {
    throw new GraphQLError("Merchant user has no username", {
      extensions: { code: "BAD_REQUEST" },
    });
  }

  return {
    type: "merchant",
    username: user.username,
    account: merchant.paymentAccountNumber,
    merchantName: merchant.name,
    ...(amount != null ? { amount } : {}),
  };
}

async function guardMerchantAction(
  type: ApprovalRequestType,
  payload: unknown,
  context: GraphQLContext,
  targetEntityId?: string
): Promise<void> {
  const approvalCheck = await checkApprovalRequired(
    type,
    payload,
    context.adminUserId?.toString() ?? "",
    context.adminUser?.name ?? null,
    context.adminUser?.email ?? "",
    "Merchant",
    targetEntityId
  );
  if (approvalCheck.approvalRequired) {
    throw new GraphQLError(approvalCheck.message!, {
      extensions: { code: "APPROVAL_REQUIRED", requestId: approvalCheck.approvalRequest._id.toString() },
    });
  }
}

export const merchantResolvers = {
  Query: {
    // Admin
    merchants: async (
      _: unknown,
      {
        page = 1,
        pageSize = 20,
        search,
        isActive,
      }: { page?: number; pageSize?: number; search?: string; isActive?: boolean },
      context: GraphQLContext
    ) => {
      try {
        const where: any = {};
        if (isActive !== undefined) where.isActive = isActive;
        if (search) {
          where.OR = [
            { name: { contains: search, mode: "insensitive" } },
            { description: { contains: search, mode: "insensitive" } },
            { paymentAccountNumber: { contains: search, mode: "insensitive" } },
          ];
        }

        const [items, totalCount] = await Promise.all([
          prisma.merchant.findMany({
            where,
            skip: (page - 1) * pageSize,
            take: pageSize,
            orderBy: { createdAt: "desc" },
            include: {
              kyc: true,
              accounts: { orderBy: { createdAt: "asc" } },
              requiredForms: { orderBy: { position: "asc" }, include: { form: true } },
            },
          }),
          prisma.merchant.count({ where }),
        ]);

        return { items, totalCount };
      } catch (err: any) {
        console.error("[merchants query error]", err);
        throw err;
      }
    },

    merchant: async (_: unknown, { id }: { id: string }, context: GraphQLContext) => {
      return prisma.merchant.findUnique({
        where: { id },
        include: {
          kyc: { include: { formSubmissions: { include: { form: true } } } },
          accounts: { orderBy: { createdAt: "asc" } },
          requiredForms: { orderBy: { position: "asc" }, include: { form: true } },
        },
      });
    },

    merchantGlobalRequirements: async (_: unknown, __: unknown, context: GraphQLContext) => {
      try {
        return await prisma.merchantGlobalRequirement.findMany({
          orderBy: { position: "asc" },
          include: { form: true },
        });
      } catch (err: any) {
        console.error("[merchantGlobalRequirements query error]", err);
        throw err;
      }
    },

    // Mobile
    myMerchant: async (_: unknown, __: unknown, context: GraphQLContext) => {
      const user = await prisma.mobileUser.findUnique({
        where: { id: context.userId },
        select: { customerNumber: true, context: true },
      });
      if (user?.context !== MobileUserContext.MERCHANT || !user.customerNumber) return null;
      return prisma.merchant.findFirst({
        where: { customerNumber: user.customerNumber },
        include: {
          kyc: { include: { formSubmissions: { include: { form: true } } } },
          accounts: { orderBy: { createdAt: "asc" } },
          requiredForms: { orderBy: { position: "asc" }, include: { form: true } },
        },
      });
    },

    merchantsList: async (
      _: unknown,
      { search }: { search?: string },
      context: GraphQLContext
    ) => {
      const where: any = { isActive: true };
      if (search) {
        where.OR = [
          { name: { contains: search, mode: "insensitive" } },
          { description: { contains: search, mode: "insensitive" } },
        ];
      }
      return prisma.merchant.findMany({
        where,
        orderBy: { name: "asc" },
      });
    },

    resolveQRPayload: async (
      _: unknown,
      { payload }: { payload: string },
      context: GraphQLContext
    ) => {
      // Rate limit: 10 requests per minute per IP
      const rateLimit = await checkRateLimit(context.clientIp || "unknown", {
        maxRequests: 10,
        windowMs: 60 * 1000,
        identifier: "resolve-qr",
      });

      if (!rateLimit.success) {
        throw new GraphQLError("Too many QR resolution attempts. Please try again later.", {
          extensions: { code: "TOO_MANY_REQUESTS" },
        });
      }

      try {
        const data = decryptQRPayload(payload);
        return {
          type: (data.type as string) || "unknown",
          username: (data.username as string) || null,
          accountNumber: (data.account as string) || (data.accountNumber as string) || null,
          name: (data.name as string) || null,
          amount: data.amount != null ? data.amount.toString() : null,
          merchantId: (data.merchantId as string) || null,
          merchantName: (data.merchantName as string) || null,
        };
      } catch {
        throw new GraphQLError("Invalid or expired QR payload", {
          extensions: { code: "BAD_REQUEST" },
        });
      }
    },
  },

  Mutation: {
    // Admin
    createMerchant: async (_: unknown, { input }: { input: any }, context: GraphQLContext) => {
      await guardMerchantAction(ApprovalRequestType.MERCHANT_CREATE, { input }, context);

      return MerchantService.createMerchant(input);
    },

    updateMerchant: async (
      _: unknown,
      { id, input }: { id: string; input: any },
      context: GraphQLContext
    ) => {
      await guardMerchantAction(ApprovalRequestType.MERCHANT_UPDATE, { id, input }, context, id);

      return MerchantService.updateMerchant(id, input);
    },

    deleteMerchant: async (_: unknown, { id }: { id: string }, context: GraphQLContext) => {
      await guardMerchantAction(ApprovalRequestType.MERCHANT_DELETE, { id }, context, id);

      return MerchantService.deleteMerchant(id);
    },

    verifyMerchantKYC: async (
      _: unknown,
      { merchantId }: { merchantId: string },
      context: GraphQLContext
    ) => {
      await guardMerchantAction(
        ApprovalRequestType.MERCHANT_KYC_VERIFY,
        { merchantId },
        context,
        merchantId
      );

      return MerchantService.verifyKYC(merchantId);
    },

    addMerchantRequiredForm: async (
      _: unknown,
      { merchantId, formId, position }: { merchantId: string; formId: string; position: number },
      context: GraphQLContext
    ) => {

      return prisma.merchantRequiredForm.create({
        data: { merchantId, formId, position },
        include: { form: true },
      });
    },

    removeMerchantRequiredForm: async (
      _: unknown,
      { merchantId, formId }: { merchantId: string; formId: string },
      context: GraphQLContext
    ) => {

      await prisma.merchantRequiredForm.deleteMany({
        where: { merchantId, formId },
      });
      return true;
    },

    reorderMerchantRequiredForms: async (
      _: unknown,
      { merchantId, formIds }: { merchantId: string; formIds: string[] },
      context: GraphQLContext
    ) => {

      await Promise.all(
        formIds.map((formId, index) =>
          prisma.merchantRequiredForm.updateMany({
            where: { merchantId, formId },
            data: { position: index + 1 },
          })
        )
      );
      return prisma.merchantRequiredForm.findMany({
        where: { merchantId },
        orderBy: { position: "asc" },
        include: { form: true },
      });
    },

    // Merchant Accounts
    addMerchantAccount: async (
      _: unknown,
      {
        merchantId,
        accountNumber,
        accountName,
        accountType,
        isPrimary,
      }: {
        merchantId: string;
        accountNumber: string;
        accountName?: string;
        accountType?: string;
        isPrimary?: boolean;
      },
      context: GraphQLContext
    ) => {

      if (isPrimary) {
        await prisma.merchantAccount.updateMany({
          where: { merchantId },
          data: { isPrimary: false },
        });
      }

      const existingCount = await prisma.merchantAccount.count({
        where: { merchantId },
      });

      return prisma.merchantAccount.create({
        data: {
          merchantId,
          accountNumber,
          accountName,
          accountType,
          isPrimary: isPrimary ?? (existingCount === 0),
        },
      });
    },

    removeMerchantAccount: async (
      _: unknown,
      { id }: { id: string },
      context: GraphQLContext
    ) => {

      const account = await prisma.merchantAccount.findUnique({
        where: { id: parseInt(id) },
      });
      if (!account) {
        throw new GraphQLError("Account not found", {
          extensions: { code: "NOT_FOUND" },
        });
      }

      await prisma.merchantAccount.delete({ where: { id: account.id } });

      // Promote another account to primary if needed
      if (account.isPrimary) {
        const nextAccount = await prisma.merchantAccount.findFirst({
          where: { merchantId: account.merchantId, isActive: true },
          orderBy: { createdAt: "asc" },
        });
        if (nextAccount) {
          await prisma.merchantAccount.update({
            where: { id: nextAccount.id },
            data: { isPrimary: true },
          });
        }
      }

      return true;
    },

    setPrimaryMerchantAccount: async (
      _: unknown,
      { id }: { id: string },
      context: GraphQLContext
    ) => {

      const accountId = parseInt(id);
      const account = await prisma.merchantAccount.findUnique({
        where: { id: accountId },
      });
      if (!account) {
        throw new GraphQLError("Account not found", {
          extensions: { code: "NOT_FOUND" },
        });
      }

      await prisma.merchantAccount.updateMany({
        where: { merchantId: account.merchantId },
        data: { isPrimary: false },
      });

      return prisma.merchantAccount.update({
        where: { id: accountId },
        data: { isPrimary: true },
      });
    },

    pullMerchantAccounts: async (
      _: unknown,
      { merchantId }: { merchantId: string },
      context: GraphQLContext
    ) => {

      const merchant = await prisma.merchant.findUnique({
        where: { id: merchantId },
        select: { customerNumber: true },
      });

      if (!merchant?.customerNumber) {
        throw new GraphQLError("Merchant does not have a customer number", {
          extensions: { code: "BAD_REQUEST" },
        });
      }

      const { t24AccountsService } = await import("@/lib/services/mwi/accounts");
      const result = await t24AccountsService.getCustomerAccountIds(merchant.customerNumber);

      if (result.accountIds.length === 0) {
        return {
          success: true,
          message: "No accounts found for this customer number",
          accountsAdded: 0,
          accountsDeactivated: 0,
        };
      }

      const existingAccounts = await prisma.merchantAccount.findMany({
        where: { merchantId },
      });
      const existingNumbers = new Set(existingAccounts.map((a) => a.accountNumber));

      let added = 0;
      for (const accountNumber of result.accountIds) {
        if (!existingNumbers.has(accountNumber)) {
          await prisma.merchantAccount.create({
            data: {
              merchantId,
              accountNumber,
              isPrimary: existingAccounts.length === 0 && added === 0,
            },
          });
          added++;
        }
      }

      return {
        success: true,
        message: `${added} account(s) added`,
        accountsAdded: added,
        accountsDeactivated: 0,
      };
    },

    // Merchant Global Requirements
    addMerchantGlobalRequirement: async (
      _: unknown,
      {
        formId,
        position,
        isRequired,
      }: { formId: string; position: number; isRequired?: boolean },
      context: GraphQLContext
    ) => {

      return prisma.merchantGlobalRequirement.create({
        data: {
          formId,
          position,
          isRequired: isRequired ?? true,
        },
        include: { form: true },
      });
    },

    removeMerchantGlobalRequirement: async (
      _: unknown,
      { id }: { id: number },
      context: GraphQLContext
    ) => {

      await prisma.merchantGlobalRequirement.delete({ where: { id } });
      return true;
    },

    reorderMerchantGlobalRequirements: async (
      _: unknown,
      { formIds }: { formIds: string[] },
      context: GraphQLContext
    ) => {

      await Promise.all(
        formIds.map((formId, index) =>
          prisma.merchantGlobalRequirement.updateMany({
            where: { formId },
            data: { position: index + 1 },
          })
        )
      );
      return prisma.merchantGlobalRequirement.findMany({
        orderBy: { position: "asc" },
        include: { form: true },
      });
    },

    // Mobile
    submitMerchantKYC: async (
      _: unknown,
      { input }: { input: any },
      context: GraphQLContext
    ) => {
      const user = await prisma.mobileUser.findUnique({
        where: { id: context.userId },
        select: { customerNumber: true, context: true },
      });
      if (user?.context !== MobileUserContext.MERCHANT || !user.customerNumber) {
        throw new GraphQLError("User is not associated with a merchant", {
          extensions: { code: "BAD_REQUEST" },
        });
      }
      const merchant = await prisma.merchant.findFirst({
        where: { customerNumber: user.customerNumber },
      });
      if (!merchant) {
        throw new GraphQLError("Merchant not found", {
          extensions: { code: "NOT_FOUND" },
        });
      }
      return prisma.merchantKYC.update({
        where: { merchantId: merchant.id },
        data: {
          idNumber: input.idNumber,
          dateOfRegistration: new Date(input.dateOfRegistration),
          idImage: input.idImage,
        },
      });
    },

    submitMerchantKYCForm: async (
      _: unknown,
      { formId, responses }: { formId: string; responses: any },
      context: GraphQLContext
    ) => {
      const user = await prisma.mobileUser.findUnique({
        where: { id: context.userId },
        select: { customerNumber: true, context: true },
      });
      if (user?.context !== MobileUserContext.MERCHANT || !user.customerNumber) {
        throw new GraphQLError("User is not associated with a merchant", {
          extensions: { code: "BAD_REQUEST" },
        });
      }

      const merchant = await prisma.merchant.findFirst({
        where: { customerNumber: user.customerNumber },
      });
      if (!merchant) {
        throw new GraphQLError("Merchant not found", {
          extensions: { code: "NOT_FOUND" },
        });
      }

      const kyc = await prisma.merchantKYC.findUnique({
        where: { merchantId: merchant.id },
      });
      if (!kyc) {
        throw new GraphQLError("Merchant KYC not found", {
          extensions: { code: "NOT_FOUND" },
        });
      }

      const form = await prisma.form.findUnique({ where: { id: formId } });
      if (!form) {
        throw new GraphQLError("Form not found", {
          extensions: { code: "NOT_FOUND" },
        });
      }

      return prisma.merchantKYCFormSubmission.upsert({
        where: {
          merchantKycId_formId: {
            merchantKycId: kyc.id,
            formId,
          },
        },
        update: {
          responses,
          formUpdatedAt: form.updatedAt,
        },
        create: {
          merchantKycId: kyc.id,
          formId,
          responses,
          formUpdatedAt: form.updatedAt,
        },
      });
    },

    merchantPay: async (
      _: unknown,
      { input }: { input: any },
      context: GraphQLContext
    ) => {

      // Resolve merchant via the merchant user's customer number
      const merchantUser = await prisma.mobileUser.findUnique({
        where: { username: input.username },
        select: { customerNumber: true, context: true },
      });

      if (!merchantUser || merchantUser.context !== MobileUserContext.MERCHANT || !merchantUser.customerNumber) {
        throw new GraphQLError("Merchant not found", {
          extensions: { code: "NOT_FOUND" },
        });
      }

      const merchant = await prisma.merchant.findFirst({
        where: { customerNumber: merchantUser.customerNumber },
      });

      if (!merchant) {
        throw new GraphQLError("Merchant not found", {
          extensions: { code: "NOT_FOUND" },
        });
      }

      if (!merchant.isActive) {
        throw new GraphQLError("This merchant is no longer accepting payments.", {
          extensions: { code: "FORBIDDEN" },
        });
      }

      if (!merchant.paymentAccountNumber) {
        throw new GraphQLError("Merchant payment account not configured", {
          extensions: { code: "BAD_REQUEST" },
        });
      }

      // Resolve payer's context for transfer
      const payer = await prisma.mobileUser.findUnique({
        where: { id: context.userId },
        select: { context: true },
      });

      const result = await TransactionService.createTransfer(context.userId!, {
        type: TransferType.FDH_BANK,
        context: payer?.context || MobileUserContext.MOBILE_BANKING,
        amount: input.amount,
        description: input.description || `Payment to ${merchant.name}`,
        fromAccountNumber: input.sourceAccountNumber,
        toAccountNumber: merchant.paymentAccountNumber,
      });

      if (result.success && result.transaction) {
        // Tag transaction as merchant payment
        await prisma.fdhTransaction.update({
          where: { id: result.transaction.id },
          data: { type: TransactionType.MERCHANT_PAYMENT },
        });
      }

      return {
        success: result.success,
        transactionId: result.transaction?.id?.toString() || null,
        message: result.message,
      };
    },

    generateMerchantQRPayload: async (
      _: unknown,
      { input }: { input: any },
      context: GraphQLContext
    ) => {
      const payload = await buildMerchantQrPayload(context.userId!, input.amount);
      return encryptQRPayload(payload);
    },

    // Single entry point the mobile "Receive Money" screen always calls,
    // regardless of whether the logged-in user is a regular banking user or a
    // merchant. The user's own MobileUser.context decides which payload shape
    // comes back - the client does not (and should not) decide this itself.
    generateTransferQRPayload: async (
      _: unknown,
      { input }: { input: any },
      context: GraphQLContext
    ) => {

      const user = await prisma.mobileUser.findUnique({
        where: { id: context.userId },
        select: { context: true },
      });

      if (user?.context === MobileUserContext.MERCHANT) {
        const payload = await buildMerchantQrPayload(context.userId!, input.amount);
        return encryptQRPayload(payload);
      }

      // Validate the user owns the account
      const account = await prisma.mobileUserAccount.findFirst({
        where: {
          mobileUserId: context.userId,
          accountNumber: input.accountNumber,
        },
      });

      if (!account) {
        throw new GraphQLError("Account not found or not owned by user", {
          extensions: { code: "FORBIDDEN" },
        });
      }

      const payload = {
        type: "transfer",
        name: input.name || null,
        accountNumber: input.accountNumber,
        ...(input.amount != null ? { amount: input.amount } : {}),
      };

      return encryptQRPayload(payload);
    },

    initiateQrPayment: async (
      _: unknown,
      { input }: { input: { payload: string; sourceAccountNumber: string; amount?: number } },
      context: GraphQLContext
    ) => {

      let qrData: Record<string, unknown>;
      try {
        qrData = decryptQRPayload(input.payload);
      } catch {
        throw new GraphQLError("Invalid or expired QR payload", {
          extensions: { code: "BAD_REQUEST" },
        });
      }

      const qrType = qrData.type as string;
      if (qrType !== "merchant" && qrType !== "transfer") {
        throw new GraphQLError("Unrecognised QR payload type", {
          extensions: { code: "BAD_REQUEST" },
        });
      }

      // merchant QRs use `account`; transfer QRs use `accountNumber`
      const recipientAccount = (qrData.account as string) || (qrData.accountNumber as string);

      if (!recipientAccount) {
        throw new GraphQLError("QR payload is missing recipient account number", {
          extensions: { code: "BAD_REQUEST" },
        });
      }

      const payloadAmount = qrData.amount != null ? Number(qrData.amount) : null;
      const amount = payloadAmount ?? input.amount;

      if (amount == null || isNaN(amount) || amount <= 0) {
        throw new GraphQLError("Amount is required and must be positive", {
          extensions: { code: "BAD_USER_INPUT" },
        });
      }

      const sourceAccount = await prisma.mobileUserAccount.findFirst({
        where: {
          mobileUserId: context.userId,
          accountNumber: input.sourceAccountNumber,
          isActive: true,
        },
      });

      if (!sourceAccount) {
        throw new GraphQLError("Source account not found or not owned by you", {
          extensions: { code: "FORBIDDEN" },
        });
      }

      // Resolve recipient display name
      let recipientName: string;
      if (qrType === "merchant") {
        const merchantUsername = qrData.username as string | undefined;
        recipientName = "Merchant";
        if (merchantUsername) {
          const merchantUser = await prisma.mobileUser.findUnique({
            where: { username: merchantUsername },
            select: { customerNumber: true },
          });
          if (merchantUser?.customerNumber) {
            const merchant = await prisma.merchant.findFirst({
              where: { customerNumber: merchantUser.customerNumber },
              select: { name: true },
            });
            if (merchant?.name) recipientName = merchant.name;
          }
        }
      } else {
        recipientName = (qrData.name as string) || "Account Holder";
      }

      const user = await prisma.mobileUser.findUnique({
        where: { id: context.userId },
        include: { profile: true },
      });

      if (!user) {
        throw new GraphQLError("User not found", {
          extensions: { code: "BAD_REQUEST" },
        });
      }

      const otpCode = await OtpService.generate(OtpPurpose.QR_PAYMENT, context.userId!);

      try {
        await notificationService.sendOTP(user, otpCode);
      } catch (e: any) {
        throw new GraphQLError(e.message || "Failed to deliver OTP", {
          extensions: { code: "INTERNAL_SERVER_ERROR" },
        });
      }

      const sessionId = crypto.randomUUID();
      const sessionData = {
        merchantAccountNumber: recipientAccount,
        sourceAccountNumber: input.sourceAccountNumber,
        amount,
        payerUserId: context.userId,
        merchantName: recipientName,
      };
      await redis.set(
        `qr_payment:session:${sessionId}`,
        JSON.stringify(sessionData),
        "EX",
        300
      );

      return {
        sessionId,
        merchantName: recipientName,
        merchantAccountNumber: recipientAccount,
        amount,
      };
    },

    confirmQrPayment: async (
      _: unknown,
      { input }: { input: { sessionId: string; otp: string } },
      context: GraphQLContext
    ) => {

      const raw = await redis.get(`qr_payment:session:${input.sessionId}`);
      if (!raw) {
        throw new GraphQLError("Payment session expired or not found. Please scan again.", {
          extensions: { code: "BAD_REQUEST" },
        });
      }

      const session = JSON.parse(raw) as {
        merchantAccountNumber: string;
        sourceAccountNumber: string;
        amount: number;
        payerUserId: number;
        merchantName: string;
      };

      if (session.payerUserId !== context.userId) {
        throw new GraphQLError("Session does not belong to you", {
          extensions: { code: "FORBIDDEN" },
        });
      }

      try {
        await OtpService.verify(OtpPurpose.QR_PAYMENT, context.userId!, input.otp);
      } catch (err) {
        if (err instanceof OtpError) {
          throw new GraphQLError(err.message, { extensions: { code: "BAD_USER_INPUT" } });
        }
        throw err;
      }

      await redis.del(`qr_payment:session:${input.sessionId}`);

      const payer = await prisma.mobileUser.findUnique({
        where: { id: context.userId },
        select: { context: true },
      });

      const result = await TransactionService.createTransfer(context.userId!, {
        type: TransferType.FDH_BANK,
        context: payer?.context || MobileUserContext.MOBILE_BANKING,
        amount: session.amount,
        description: `Payment to ${session.merchantName}`,
        fromAccountNumber: session.sourceAccountNumber,
        toAccountNumber: session.merchantAccountNumber,
      });

      if (result.success && result.transaction) {
        await prisma.fdhTransaction.update({
          where: { id: result.transaction.id },
          data: { type: TransactionType.QR_PAYMENT },
        });
      }

      return {
        success: result.success,
        transactionId: result.transaction?.id?.toString() ?? null,
        message: result.message ?? null,
      };
    },
  },

  Merchant: {
    async approvalLock(parent: { id: string }, _: unknown, context: GraphQLContext) {
      const { getApprovalLockLoader } = await import("@/lib/graphql/dataloaders");
      return getApprovalLockLoader(context.loaders, "Merchant").load(parent.id);
    },
    kyc: async (parent: any) => {
      return prisma.merchantKYC.findUnique({
        where: { merchantId: parent.id },
      });
    },
    requiredForms: async (parent: any) => {
      return prisma.merchantRequiredForm.findMany({
        where: { merchantId: parent.id },
        orderBy: { position: "asc" },
        include: { form: true },
      });
    },
    accounts: async (parent: any) => {
      return prisma.merchantAccount.findMany({
        where: { merchantId: parent.id },
        orderBy: [
          { isPrimary: "desc" },
          { createdAt: "asc" },
        ],
      });
    },
    users: async (parent: any) => {
      if (!parent.customerNumber) return [];
      return prisma.mobileUser.findMany({
        where: { customerNumber: parent.customerNumber },
      });
    },
    globalRequirements: async (_parent: any) => {
      return prisma.merchantGlobalRequirement.findMany({
        orderBy: { position: "asc" },
        include: { form: true },
      });
    },
  },

  MerchantKYC: {
    async formSubmissions(parent: any) {
      const [submissions, requiredForms, globalRequirements] = await Promise.all([
        prisma.merchantKYCFormSubmission.findMany({
          where: { merchantKycId: parent.id },
          include: { form: true },
          orderBy: { createdAt: "asc" },
        }),
        prisma.merchantRequiredForm.findMany({
          where: { merchantId: parent.merchantId },
          select: { formId: true, position: true },
        }),
        prisma.merchantGlobalRequirement.findMany({
          select: { formId: true, position: true },
        }),
      ]);

      const positionMap = new Map(
        [...requiredForms, ...globalRequirements].map((r: any) => [r.formId, r.position])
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
  },
};

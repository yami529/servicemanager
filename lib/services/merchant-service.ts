import { prisma } from "@/lib/db/prisma";
import { GraphQLError } from "graphql";

export class MerchantService {
  static async createMerchant(input: any) {
    // Check uniqueness
    const existing = await prisma.merchant.findUnique({
      where: { customerNumber: input.customerNumber },
    });
    if (existing) {
      throw new GraphQLError(
        `Merchant with customer number ${input.customerNumber} already exists`,
        { extensions: { code: "BAD_USER_INPUT" } }
      );
    }

    return prisma.$transaction(async (tx) => {
      const merchant = await tx.merchant.create({
        data: input,
        include: {
          kyc: true,
          accounts: { orderBy: { createdAt: "asc" } },
          requiredForms: { orderBy: { position: "asc" }, include: { form: true } },
        },
      });

      // Auto-create KYC record
      await tx.merchantKYC.create({
        data: { merchantId: merchant.id },
      });

      // Auto-create primary MerchantAccount from default payment account
      if (merchant.paymentAccountNumber) {
        await tx.merchantAccount.create({
          data: {
            merchantId: merchant.id,
            accountNumber: merchant.paymentAccountNumber,
            isPrimary: true,
          },
        });
      }

      return merchant;
    });
  }

  static async updateMerchant(id: string, input: any) {
    const { paymentAccountNumber, ...rest } = input;
    const updateData: any = { ...rest };
    if (paymentAccountNumber !== undefined) {
      updateData.paymentAccountNumber = paymentAccountNumber;
    }

    return prisma.$transaction(async (tx) => {
      const updated = await tx.merchant.update({
        where: { id },
        data: updateData,
        include: {
          kyc: true,
          accounts: { orderBy: { createdAt: "asc" } },
          requiredForms: { orderBy: { position: "asc" }, include: { form: true } },
        },
      });

      // Sync primary MerchantAccount if default account changed
      if (paymentAccountNumber !== undefined) {
        const existingPrimary = await tx.merchantAccount.findFirst({
          where: { merchantId: id, isPrimary: true },
        });

        if (paymentAccountNumber) {
          if (existingPrimary) {
            await tx.merchantAccount.updateMany({
              where: { merchantId: id },
              data: { isPrimary: false },
            });
            await tx.merchantAccount.upsert({
              where: {
                merchantId_accountNumber: { merchantId: id, accountNumber: paymentAccountNumber },
              },
              update: { isPrimary: true },
              create: {
                merchantId: id,
                accountNumber: paymentAccountNumber,
                isPrimary: true,
              },
            });
          } else {
            await tx.merchantAccount.create({
              data: {
                merchantId: id,
                accountNumber: paymentAccountNumber,
                isPrimary: true,
              },
            });
          }
        }
      }

      return updated;
    });
  }

  static async deleteMerchant(id: string) {
    await prisma.merchant.delete({ where: { id } });
    return true;
  }

  static async verifyKYC(merchantId: string) {
    const kyc = await prisma.merchantKYC.findUnique({
      where: { merchantId },
      include: { formSubmissions: { include: { form: true } } },
    });
    if (!kyc) {
      throw new GraphQLError("Merchant KYC not found", {
        extensions: { code: "NOT_FOUND" },
      });
    }

    const [globalRequirements, merchantRequirements] = await Promise.all([
      prisma.merchantGlobalRequirement.findMany({
        where: { isRequired: true },
        include: { form: true },
      }),
      prisma.merchantRequiredForm.findMany({
        where: { merchantId },
        include: { form: true },
      }),
    ]);

    const allRequiredForms = [...globalRequirements, ...merchantRequirements];
    const submissionsMap = new Map(
      kyc.formSubmissions.map((s) => [s.formId, s])
    );

    for (const req of allRequiredForms) {
      const submission = submissionsMap.get(req.formId);
      if (!submission) {
        throw new GraphQLError(
          `KYC verification failed: missing submission for "${req.form?.name || req.formId}"`,
          { extensions: { code: "BAD_USER_INPUT" } }
        );
      }
      const isStale = req.form
        ? new Date(req.form.updatedAt).getTime() >
          new Date(submission.formUpdatedAt).getTime()
        : false;
      if (isStale) {
        throw new GraphQLError(
          `KYC verification failed: submission for "${req.form?.name || req.formId}" is stale. Please resubmit.`,
          { extensions: { code: "BAD_USER_INPUT" } }
        );
      }
    }

    return prisma.merchantKYC.update({
      where: { merchantId },
      data: { kycComplete: true, kycVerifiedAt: new Date() },
    });
  }
}

import { prisma } from "@/lib/db/prisma";
import { badInput, notFound } from "@/lib/graphql/errors";
import { OtpService, OtpPurpose, type OtpPurposeType } from "@/lib/services/otp-service";
import { notificationService } from "@/lib/services/notifications";
import type { GraphQLContext } from "@/lib/graphql/context";

const VALID_PURPOSES = new Set<string>(Object.values(OtpPurpose));

function assertValidPurpose(purpose: string): OtpPurposeType {
  if (!VALID_PURPOSES.has(purpose)) {
    return badInput(`Invalid OTP purpose: ${purpose}`);
  }
  return purpose as OtpPurposeType;
}

export const otpResolvers = {
  Mutation: {
    async requestOtp(
      _: unknown,
      { purpose }: { purpose: string },
      ctx: GraphQLContext
    ) {
      const validPurpose = assertValidPurpose(purpose);
      const userId = ctx.mobileUser!.id;

      const user = await prisma.mobileUser.findUnique({
        where: { id: userId },
        include: { profile: true },
      });

      if (!user) return notFound("User");

      const code = await OtpService.generate(validPurpose, userId);

      try {
        const result = await notificationService.sendOTP(user, code);
        return {
          success: true,
          message: `OTP sent via ${result.channels.join(" and ")}`,
        };
      } catch (e: any) {
        return { success: false, message: e.message };
      }
    },

    async verifyOtp(
      _: unknown,
      { purpose, code }: { purpose: string; code: string },
      ctx: GraphQLContext
    ) {
      const validPurpose = assertValidPurpose(purpose);

      try {
        const verifiedToken = await OtpService.verify(
          validPurpose,
          ctx.mobileUser!.id,
          code
        );
        return {
          success: true,
          verifiedToken,
          message: "OTP verified successfully",
        };
      } catch (e: any) {
        return { success: false, verifiedToken: null, message: e.message };
      }
    },
  },
};

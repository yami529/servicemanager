import { prisma } from "@/lib/db/prisma";
import { checkApprovalRequired } from "@/lib/approval/server-guard";
import { ApprovalRequestType } from "@/lib/approval/types";
import { GraphQLError } from "graphql";

async function guardMobileUserProfileAction(
  type: ApprovalRequestType,
  payload: unknown,
  context: any,
  targetEntityId?: string
): Promise<void> {
  // Approval flow only applies to admin actions
  if (!context.adminUserId) {
    return;
  }

  const approvalCheck = await checkApprovalRequired(
    type,
    payload,
    context.adminUserId.toString(),
    context.adminUser?.name ?? null,
    context.adminUser?.email ?? "",
    "MobileUserProfile",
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

export const mobileUserProfileResolvers = {
  Mutation: {
    createMobileUserProfile: async (
      _: unknown,
      {
        input,
      }: {
        input: {
          mobileUserId: number;
          firstName?: string;
          lastName?: string;
          email?: string;
          phone?: string;
          secondaryPhone?: string;
          address?: string;
          city?: string;
          country?: string;
          zip?: string;
          profileImageUrl?: string;
        };
      },
      context: any
    ) => {
      await guardMobileUserProfileAction(
        ApprovalRequestType.MOBILE_USER_PROFILE_CREATE,
        { input },
        context,
        String(input.mobileUserId)
      );

      return await prisma.mobileUserProfile.create({
        data: {
          mobileUserId: input.mobileUserId,
          firstName: input.firstName,
          lastName: input.lastName,
          email: input.email,
          phone: input.phone,
          secondaryPhone: input.secondaryPhone,
          address: input.address,
          city: input.city,
          country: input.country,
          zip: input.zip,
          profileImageUrl: input.profileImageUrl,
        },
      });
    },
    updateMobileUserProfile: async (
      _: unknown,
      {
        input,
      }: {
        input: {
          mobileUserId: number;
          firstName?: string;
          lastName?: string;
          email?: string;
          phone?: string;
          secondaryPhone?: string;
          address?: string;
          city?: string;
          country?: string;
          zip?: string;
          profileImageUrl?: string;
        };
      },
      context: any
    ) => {
      await guardMobileUserProfileAction(
        ApprovalRequestType.MOBILE_USER_PROFILE_UPDATE,
        { mobileUserId: input.mobileUserId, input },
        context,
        String(input.mobileUserId)
      );

      const data: any = {};

      if (input.firstName !== undefined) data.firstName = input.firstName;
      if (input.lastName !== undefined) data.lastName = input.lastName;
      if (input.email !== undefined) data.email = input.email;
      if (input.phone !== undefined) data.phone = input.phone;
      if (input.secondaryPhone !== undefined)
        data.secondaryPhone = input.secondaryPhone;
      if (input.address !== undefined) data.address = input.address;
      if (input.city !== undefined) data.city = input.city;
      if (input.country !== undefined) data.country = input.country;
      if (input.zip !== undefined) data.zip = input.zip;
      if (input.profileImageUrl !== undefined) data.profileImageUrl = input.profileImageUrl;

      return await prisma.mobileUserProfile.update({
        where: { mobileUserId: input.mobileUserId },
        data,
      });
    },
    deleteMobileUserProfile: async (
      _: unknown,
      { mobileUserId }: { mobileUserId: string },
      context: any
    ) => {
      await guardMobileUserProfileAction(
        ApprovalRequestType.MOBILE_USER_PROFILE_DELETE,
        { mobileUserId },
        context,
        mobileUserId
      );

      await prisma.mobileUserProfile.delete({
        where: { mobileUserId: parseInt(mobileUserId) },
      });
      return true;
    },
  },
};

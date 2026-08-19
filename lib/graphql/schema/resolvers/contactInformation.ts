import { GraphQLError } from "graphql";
import { prisma } from "@/lib/db/prisma";
import type { GraphQLContext } from "@/lib/graphql/context";
import { checkApprovalRequired } from "@/lib/approval/server-guard";
import { ApprovalRequestType } from "@/lib/approval/types";

async function guardContactInformationAction(
  type: ApprovalRequestType,
  payload: unknown,
  context: GraphQLContext
): Promise<void> {
  const approvalCheck = await checkApprovalRequired(
    type,
    payload,
    context.adminUserId?.toString() ?? "",
    context.adminUser?.name ?? null,
    context.adminUser?.email ?? "",
    "ContactInformation"
  );
  if (approvalCheck.approvalRequired) {
    throw new GraphQLError(approvalCheck.message!, {
      extensions: {
        code: "APPROVAL_REQUIRED",
        approvalRequestId: approvalCheck.approvalRequest._id?.toString(),
      },
    });
  }
}

export const contactInformationResolvers = {
  Query: {
    contactInformation: async (_: unknown, __: unknown, _context: GraphQLContext) => {
      const info = await prisma.contactInformation.findFirst({
        orderBy: { id: "desc" },
      });
      return info;
    },
  },

  Mutation: {
    updateContactInformation: async (
      _: unknown,
      { input }: { input: { supportPhone: string; supportEmail: string; whatsappNumber?: string | null } },
      context: GraphQLContext
    ) => {
      await guardContactInformationAction(
        ApprovalRequestType.CONTACT_INFORMATION_UPDATE,
        { input },
        context
      );

      const existing = await prisma.contactInformation.findFirst({
        orderBy: { id: "desc" },
      });

      if (existing) {
        return prisma.contactInformation.update({
          where: { id: existing.id },
          data: {
            supportPhone: input.supportPhone,
            supportEmail: input.supportEmail,
            whatsappNumber: input.whatsappNumber ?? null,
            updatedBy: context.adminUserId ?? null,
          },
        });
      }

      return prisma.contactInformation.create({
        data: {
          supportPhone: input.supportPhone,
          supportEmail: input.supportEmail,
          whatsappNumber: input.whatsappNumber ?? null,
          updatedBy: context.adminUserId ?? null,
        },
      });
    },
  },
};

import { prisma } from "@/lib/db/prisma";
import { GraphQLContext } from "@/lib/graphql/context";
import { GraphQLError } from "graphql";
import { assertEntityNotLocked } from "@/lib/approval/check-lock";
import { checkApprovalRequired } from "@/lib/approval/server-guard";
import { ApprovalRequestType } from "@/lib/approval/types";

export const branchLocationResolvers = {
    Query: {
        async branchLocations(_: any, _args: any, context: GraphQLContext) {

            return await prisma.branchLocation.findMany({
                orderBy: { createdAt: "desc" },
                take: 500,
            });
        },

        async activeBranchLocations(_: any, _args: any, _context: GraphQLContext) {
            return await prisma.branchLocation.findMany({
                where: { isActive: true },
                orderBy: { createdAt: "desc" },
                take: 500,
            });
        },

        async branchLocation(_: any, { id }: { id: string }, context: GraphQLContext) {

            return await prisma.branchLocation.findUnique({
                where: { id },
            });
        },
    },

    Mutation: {
        async createBranchLocation(
            _: any,
            { input }: { input: { branchCode?: string; name: string; type: any; latitude: number; longitude: number; address?: string } },
            context: GraphQLContext
        ) {

            return await prisma.branchLocation.create({
                data: {
                    branchCode: input.branchCode ?? null,
                    name: input.name,
                    type: input.type,
                    latitude: input.latitude,
                    longitude: input.longitude,
                    address: input.address,
                },
            });
        },

        async updateBranchLocation(
            _: any,
            { id, input }: { id: string; input: { branchCode?: string; name?: string; type?: any; latitude?: number; longitude?: number; address?: string; isActive?: boolean } },
            context: GraphQLContext
        ) {

            const existing = await prisma.branchLocation.findUnique({ where: { id } });
            if (!existing) {
                throw new GraphQLError("Branch location not found", {
                    extensions: { code: "NOT_FOUND" },
                });
            }

            return await prisma.branchLocation.update({
                where: { id },
                data: {
                    ...(input.branchCode !== undefined && { branchCode: input.branchCode }),
                    ...(input.name !== undefined && { name: input.name }),
                    ...(input.type !== undefined && { type: input.type }),
                    ...(input.latitude !== undefined && { latitude: input.latitude }),
                    ...(input.longitude !== undefined && { longitude: input.longitude }),
                    ...(input.address !== undefined && { address: input.address }),
                    ...(input.isActive !== undefined && { isActive: input.isActive }),
                },
            });
        },

        async deleteBranchLocation(_: any, { id }: { id: string }, context: GraphQLContext) {

            const existing = await prisma.branchLocation.findUnique({ where: { id } });
            if (!existing) {
                throw new GraphQLError("Branch location not found", {
                    extensions: { code: "NOT_FOUND" },
                });
            }

            await prisma.branchLocation.delete({ where: { id } });
            return true;
        },

        async addUserToBranch(
            _: any,
            { branchId, userId }: { branchId: string; userId: string },
            context: GraphQLContext
        ) {

            const uid = parseInt(userId, 10);
            if (isNaN(uid)) {
                throw new GraphQLError("Invalid user ID", { extensions: { code: "BAD_USER_INPUT" } });
            }

            // Check for pending approval lock on the branch
            await assertEntityNotLocked("BranchLocation", branchId);

            const branch = await prisma.branchLocation.findUnique({ where: { id: branchId } });
            if (!branch) {
                throw new GraphQLError("Branch location not found", {
                    extensions: { code: "NOT_FOUND" },
                });
            }

            const user = await prisma.adminWebUser.findUnique({ where: { id: uid } });
            if (!user) {
                throw new GraphQLError("Admin user not found", {
                    extensions: { code: "NOT_FOUND" },
                });
            }

            const approvalCheck = await checkApprovalRequired(
                ApprovalRequestType.BRANCH_ADMIN_ASSIGN,
                { branchId, userId },
                context.adminUserId?.toString() ?? "",
                context.adminUser?.name ?? null,
                context.adminUser?.email ?? "",
                "BranchLocation",
                branchId
            );
            if (approvalCheck.approvalRequired) {
                throw new GraphQLError(approvalCheck.message!, {
                    extensions: { code: "APPROVAL_REQUIRED", requestId: approvalCheck.approvalRequest._id.toString() },
                });
            }

            return await prisma.branchLocation.update({
                where: { id: branchId },
                data: { admins: { connect: { id: uid } } },
                include: { admins: true },
            });
        },
    },
};

export const branchLocationFieldResolvers = {
    BranchLocation: {
        admins: async (parent: { id: string; admins?: any[] }) => {
            if (parent.admins) return parent.admins;
            const branch = await prisma.branchLocation.findUnique({
                where: { id: parent.id },
                include: { admins: true },
            });
            return branch?.admins ?? [];
        },
    },
};

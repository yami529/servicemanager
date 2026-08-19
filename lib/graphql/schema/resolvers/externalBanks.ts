import type { GraphQLContext } from "@/lib/graphql/context";
import { prisma } from "@/lib/db/prisma";

export const externalBanksResolvers = {
    Query: {
        externalBanks: async () => {
            return await prisma.externalBank.findMany({
                where: { isActive: true },
                orderBy: { name: "asc" },
                take: 500,
            });
        },
        externalBankProviders: async () => {
            return await prisma.externalBank.findMany({
                where: { 
                    isActive: true,
                    type: "BANK"
                },
                orderBy: { name: "asc" },
                take: 500,
            });
        },
        externalWalletProviders: async () => {
            return await prisma.externalBank.findMany({
                where: { 
                    isActive: true,
                    type: "WALLET"
                },
                orderBy: { name: "asc" },
                take: 500,
            });
        },
    },
    ExternalBank: {
        async approvalLock(parent: { id: string | number }, _: unknown, context: GraphQLContext) {
            const { getApprovalLockLoader } = await import("@/lib/graphql/dataloaders");
            return getApprovalLockLoader(context.loaders, "ExternalBank").load(String(parent.id));
        },
    },
};

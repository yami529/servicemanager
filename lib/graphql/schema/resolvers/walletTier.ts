import { prisma } from '@/lib/db/prisma';
import { GraphQLError } from 'graphql';

import type { GraphQLContext } from '@/lib/graphql/context';
import { ApprovalRequestType } from '@/lib/approval/types';
import { checkApprovalRequired } from '@/lib/approval/server-guard';

async function guardWalletTierAction(
  type: ApprovalRequestType,
  payload: unknown,
  context: any,
  targetEntityId?: string
): Promise<void> {
  const approvalCheck = await checkApprovalRequired(
    type,
    payload,
    context.adminUserId?.toString() ?? '',
    context.adminUser?.name ?? null,
    context.adminUser?.email ?? '',
    'WalletTier',
    targetEntityId
  );
  if (approvalCheck.approvalRequired) {
    throw new GraphQLError(approvalCheck.message!, {
      extensions: { code: 'APPROVAL_REQUIRED', requestId: approvalCheck.approvalRequest._id.toString() },
    });
  }
}

export const walletTierResolvers = {
  Query: {
    walletTiers: async () => {
      return await prisma.walletTier.findMany({
        orderBy: { position: 'asc' },
        include: {
          _count: {
            select: { kycRecords: true }
          },
          extraRequirements: {
            orderBy: { position: 'asc' },
            include: { form: true }
          }
        }
      });
    },
    
    walletTier: async (_: any, { id }: { id: number }) => {
      return await prisma.walletTier.findUnique({
        where: { id },
        include: {
          _count: {
            select: { kycRecords: true }
          },
          extraRequirements: {
            orderBy: { position: 'asc' },
            include: { form: true }
          }
        }
      });
    },
    
    defaultWalletTier: async () => {
      return await prisma.walletTier.findFirst({
        where: { isDefault: true }
      });
    },
    
  },

  Mutation: {
    createWalletTier: async (_: any, { input }: any, context: any) => {
      await guardWalletTierAction(ApprovalRequestType.WALLET_TIER_CREATE, { input }, context);
      if (input.minimumBalance > input.maximumBalance) {
        throw new GraphQLError('Minimum balance must be less than maximum balance');
      }
      
      if (input.minTransactionAmount > input.maxTransactionAmount) {
        throw new GraphQLError('Min transaction must be less than max transaction');
      }
      
      if (input.isDefault) {
        await prisma.walletTier.updateMany({
          where: { isDefault: true },
          data: { isDefault: false }
        });
      }
      
      const { extraRequirementIds, ...tierData } = input;
      
      const tier = await prisma.walletTier.create({
        data: {
          ...tierData,
          extraRequirements: extraRequirementIds?.length
            ? {
                create: extraRequirementIds.map((formId: string, index: number) => ({
                  formId,
                  position: index + 1
                }))
              }
            : undefined
        },
        include: {
          extraRequirements: {
            orderBy: { position: 'asc' },
            include: { form: true }
          }
        }
      });
      
      return tier;
    },
    
    updateWalletTier: async (_: any, { id, input }: any, context: any) => {
      await guardWalletTierAction(ApprovalRequestType.WALLET_TIER_UPDATE, { id, input }, context, String(id));
      if (input.isDefault) {
        await prisma.walletTier.updateMany({
          where: { isDefault: true, NOT: { id } },
          data: { isDefault: false }
        });
      }
      
      const { extraRequirementIds, ...tierData } = input;
      
      // If extraRequirementIds is provided, replace all existing requirements
      if (extraRequirementIds !== undefined) {
        await prisma.walletTierExtraRequirement.deleteMany({
          where: { walletTierId: id }
        });
      }
      
      const tier = await prisma.walletTier.update({
        where: { id },
        data: {
          ...tierData,
          extraRequirements: extraRequirementIds?.length
            ? {
                create: extraRequirementIds.map((formId: string, index: number) => ({
                  formId,
                  position: index + 1
                }))
              }
            : undefined
        },
        include: {
          extraRequirements: {
            orderBy: { position: 'asc' },
            include: { form: true }
          }
        }
      });
      
      return tier;
    },
    
    deleteWalletTier: async (_: any, { id }: { id: number }, context: any) => {
      await guardWalletTierAction(ApprovalRequestType.WALLET_TIER_DELETE, { id }, context, String(id));
      const count = await prisma.mobileUserKYC.count({
        where: { walletTierId: id }
      });
      
      if (count > 0) {
        throw new GraphQLError('Cannot delete tier with assigned users');
      }
      
      await prisma.walletTier.delete({ where: { id } });
      return true;
    },
    
    reorderWalletTiers: async (_: any, { positions }: any, context: any) => {
      // Two-phase update to avoid unique constraint violations on position
      // Phase 1: Move all affected tiers to temporary negative positions
      await prisma.$transaction(
        positions.map((p: any) =>
          prisma.walletTier.update({
            where: { id: p.id },
            data: { position: -p.id }
          })
        )
      );
      
      // Phase 2: Move them to final positions
      await prisma.$transaction(
        positions.map((p: any) =>
          prisma.walletTier.update({
            where: { id: p.id },
            data: { position: p.position }
          })
        )
      );
      
      return await prisma.walletTier.findMany({
        orderBy: { position: 'asc' }
      });
    },
    

  },
  
  WalletTier: {
    async approvalLock(parent: { id: string | number }, _: unknown, context: GraphQLContext) {
      const { getApprovalLockLoader } = await import("@/lib/graphql/dataloaders");
      return getApprovalLockLoader(context.loaders, "WalletTier").load(String(parent.id));
    },

    walletUsersCount: async (parent: any) => {
      if (parent._count?.kycRecords !== undefined) {
        return parent._count.kycRecords;
      }
      return await prisma.mobileUserKYC.count({
        where: { walletTierId: parent.id }
      });
    }
  }
};

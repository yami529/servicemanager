import DataLoader from 'dataloader';
import { prisma } from '@/lib/db/prisma';
import {
  MobileUserAccount,
  MobileUserProfile,
  AdminWebUser,
  MobileUserKYC,
  WalletTier,
  MobileUser,
} from '@prisma/client';
import { createApprovalLockLoader, type EntityLockData } from '@/lib/approval/entity-lock-loader';

export interface GraphQLDataLoaders {
  // Existing
  accountByNumber: DataLoader<string, MobileUserAccount | null>;
  // New single-result loaders
  profileByUserId: DataLoader<number, MobileUserProfile | null>;
  primaryAccountByUserId: DataLoader<number, MobileUserAccount | null>;
  adminUserById: DataLoader<number, AdminWebUser | null>;
  mobileUserById: DataLoader<number, MobileUser | null>;
  // New array-result loader (Task 2)
  accountsByUserId: DataLoader<number, MobileUserAccount[]>;
  // New KYC+walletTier loader (Task 2)
  kycWithWalletTierByUserId: DataLoader<number, (MobileUserKYC & { walletTier: WalletTier | null }) | null>;
  // ── approvalLockLoaders (lazy, one DataLoader per entity type) ────────────
  approvalLockLoaders: Map<string, DataLoader<string, EntityLockData | null>>;
}

export function createDataLoaders(): GraphQLDataLoaders {
  return {
    // ── Existing ──────────────────────────────────────────────────────────────
    accountByNumber: new DataLoader<string, MobileUserAccount | null>(
      async (accountNumbers: readonly string[]) => {
        const accounts = await prisma.mobileUserAccount.findMany({
          where: { accountNumber: { in: [...accountNumbers] } },
          include: { mobileUser: { include: { profile: true } } },
        });
        return accountNumbers.map(num =>
          accounts.find((a: any) => a.accountNumber === num) ?? null
        );
      }
    ),

    // ── profileByUserId ───────────────────────────────────────────────────────
    profileByUserId: new DataLoader<number, MobileUserProfile | null>(
      async (userIds: readonly number[]) => {
        const profiles = await prisma.mobileUserProfile.findMany({
          where: { mobileUserId: { in: [...userIds] } },
        });
        return userIds.map(id =>
          profiles.find((p: any) => p.mobileUserId === id) ?? null
        );
      }
    ),

    // ── primaryAccountByUserId ───────────────────────────────────────────────
    primaryAccountByUserId: new DataLoader<number, MobileUserAccount | null>(
      async (userIds: readonly number[]) => {
        const accounts = await prisma.mobileUserAccount.findMany({
          where: {
            mobileUserId: { in: [...userIds] },
            isPrimary: true,
            isActive: true,
          },
        });
        return userIds.map(id =>
          accounts.find((a: any) => a.mobileUserId === id) ?? null
        );
      }
    ),

    // ── adminUserById ─────────────────────────────────────────────────────────
    adminUserById: new DataLoader<number, AdminWebUser | null>(
      async (adminIds: readonly number[]) => {
        const admins = await prisma.adminWebUser.findMany({
          where: { id: { in: [...adminIds] } },
        });
        return adminIds.map(id =>
          admins.find((a: any) => a.id === id) ?? null
        );
      }
    ),

    // ── mobileUserById ────────────────────────────────────────────────────────
    mobileUserById: new DataLoader<number, MobileUser | null>(
      async (userIds: readonly number[]) => {
        const users = await prisma.mobileUser.findMany({
          where: { id: { in: [...userIds] } },
        });
        return userIds.map(id =>
          users.find((u: any) => u.id === id) ?? null
        );
      }
    ),

    // ── accountsByUserId (array-result) ──────────────────────────────────────
    accountsByUserId: new DataLoader<number, MobileUserAccount[]>(
      async (userIds: readonly number[]) => {
        const accounts = await prisma.mobileUserAccount.findMany({
          where: { mobileUserId: { in: [...userIds] } },
          orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
        });
        return userIds.map(id =>
          accounts.filter((a: any) => a.mobileUserId === id)
        );
      }
    ),

    // ── kycWithWalletTierByUserId ─────────────────────────────────────────────
    kycWithWalletTierByUserId: new DataLoader<
      number,
      (MobileUserKYC & { walletTier: WalletTier | null }) | null
    >(
      async (userIds: readonly number[]) => {
        const kycRecords = await prisma.mobileUserKYC.findMany({
          where: { mobileUserId: { in: [...userIds] } },
          include: { walletTier: true },
        });
        return userIds.map(id =>
          (kycRecords.find((k: any) => k.mobileUserId === id) as any) ?? null
        );
      }
    ),

    // ── approvalLockLoaders (lazy, one DataLoader per entity type) ────────────
    approvalLockLoaders: new Map<string, DataLoader<string, EntityLockData | null>>(),
  };
}

/**
 * Returns (or lazily creates) the approval lock DataLoader for a given entity type.
 * Call this from field resolvers: getApprovalLockLoader(context.loaders, "MobileUser").load(id)
 */
export function getApprovalLockLoader(
  loaders: GraphQLDataLoaders,
  entityType: string
): DataLoader<string, EntityLockData | null> {
  if (!loaders.approvalLockLoaders.has(entityType)) {
    loaders.approvalLockLoaders.set(entityType, createApprovalLockLoader(entityType));
  }
  return loaders.approvalLockLoaders.get(entityType)!;
}

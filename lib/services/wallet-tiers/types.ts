import { WalletTier, MobileUserKYC } from '@prisma/client';

/**
 * Wallet Tier with user count
 */
export type WalletTierWithStats = WalletTier & {
  userCount: number;
};

/**
 * Mobile User KYC with tier
 */
export type MobileUserKYCWithTier = MobileUserKYC & {
  walletTier: WalletTier | null;
};

/**
 * Limit usage status
 */
export interface LimitUsageStatus {
  type: 'balance' | 'transaction';
  used: number;
  limit: number;
  percentage: number;
  status: 'safe' | 'warning' | 'critical' | 'exceeded';
}

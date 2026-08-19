import { prisma } from '@/lib/db/prisma';
import { Prisma } from "@prisma/client";
import { ConfigurationService } from "@/lib/services/configuration-service";
import { getRegionCurrency } from "@/lib/config/region-config";

const { Decimal } = Prisma;
type Decimal = Prisma.Decimal;

export interface TierLimitCheck {
  valid: boolean;
  reason?: string;
  limit?: string;
  field?: string;
}

export class WalletTierService {
  static async getOrCreateWalletAccount(mobileUserId: number) {
    const mobileUser = await prisma.mobileUser.findUnique({
      where: { id: mobileUserId, context: 'WALLET' }
    });

    if (!mobileUser) {
      throw new Error('Mobile user not found or not a wallet user');
    }

    let walletAccount = await prisma.mobileUserAccount.findFirst({
      where: {
        mobileUserId,
        context: 'WALLET'
      }
    });

    const region = await ConfigurationService.getRegion();
    const currency = getRegionCurrency(region);

    if (!walletAccount) {
      walletAccount = await prisma.mobileUserAccount.create({
        data: {
          mobileUserId,
          context: 'WALLET',
          accountNumber: mobileUser.phoneNumber || `WALLET_${mobileUserId}`,
          accountName: 'Wallet Account',
          accountType: 'WALLET',
          currency,
          balance: new Decimal(0),
          isPrimary: true,
          isActive: true
        }
      });
    }

    return walletAccount;
  }

  static async checkTransactionLimits(
    mobileUserId: number,
    amount: Decimal,
    dailyTotal: Decimal,
    monthlyTotal: Decimal
  ): Promise<TierLimitCheck> {
    const mobileUser = await prisma.mobileUser.findUnique({
      where: { id: mobileUserId },
      include: {
        kyc: {
          include: { walletTier: true }
        }
      }
    });

    if (!mobileUser?.kyc?.walletTier) {
      return { valid: false, reason: 'No tier assigned', field: 'tier' };
    }

    const tier = mobileUser.kyc.walletTier;
    const amountNum = new Decimal(amount);
    const dailyTotalNum = new Decimal(dailyTotal);
    const monthlyTotalNum = new Decimal(monthlyTotal);

    if (amountNum.lessThan(tier.minTransactionAmount)) {
      return {
        valid: false,
        reason: 'Amount below minimum',
        limit: tier.minTransactionAmount.toString(),
        field: 'minTransactionAmount'
      };
    }

    if (amountNum.greaterThan(tier.maxTransactionAmount)) {
      return {
        valid: false,
        reason: 'Amount exceeds maximum',
        limit: tier.maxTransactionAmount.toString(),
        field: 'maxTransactionAmount'
      };
    }

    if (dailyTotalNum.plus(amountNum).greaterThan(tier.dailyTransactionLimit)) {
      return {
        valid: false,
        reason: 'Daily limit exceeded',
        limit: tier.dailyTransactionLimit.toString(),
        field: 'dailyTransactionLimit'
      };
    }

    if (monthlyTotalNum.plus(amountNum).greaterThan(tier.monthlyTransactionLimit)) {
      return {
        valid: false,
        reason: 'Monthly limit exceeded',
        limit: tier.monthlyTransactionLimit.toString(),
        field: 'monthlyTransactionLimit'
      };
    }

    return { valid: true };
  }

  static async checkBalanceLimits(
    mobileUserId: number,
    newBalance: Decimal
  ): Promise<TierLimitCheck> {
    const mobileUser = await prisma.mobileUser.findUnique({
      where: { id: mobileUserId },
      include: {
        kyc: {
          include: { walletTier: true }
        }
      }
    });

    if (!mobileUser?.kyc?.walletTier) {
      return { valid: false, reason: 'No tier assigned', field: 'tier' };
    }

    const tier = mobileUser.kyc.walletTier;
    const balanceNum = new Decimal(newBalance);

    if (balanceNum.lessThan(tier.minimumBalance)) {
      return {
        valid: false,
        reason: 'Balance below minimum',
        limit: tier.minimumBalance.toString(),
        field: 'minimumBalance'
      };
    }

    if (balanceNum.greaterThan(tier.maximumBalance)) {
      return {
        valid: false,
        reason: 'Balance exceeds maximum',
        limit: tier.maximumBalance.toString(),
        field: 'maximumBalance'
      };
    }

    return { valid: true };
  }

  static async meetsTierRequirements(
    mobileUserId: number,
    tierId: number
  ): Promise<{ meets: boolean; missingFields: string[]; failedRules: Array<{ rule: string; reason: string }> }> {
    const tier = await prisma.walletTier.findUnique({
      where: { id: tierId },
      include: { extraRequirements: { include: { form: true }, orderBy: { position: 'asc' } } }
    });

    if (!tier) {
      return {
        meets: false,
        missingFields: [],
        failedRules: [{ rule: 'existence', reason: 'Tier not found' }]
      };
    }

    const kyc = await prisma.mobileUserKYC.findUnique({
      where: { mobileUserId },
      include: { formSubmissions: true }
    });

    const submittedFormIds = new Set(kyc?.formSubmissions.map((s) => s.formId) || []);
    const missingFields: string[] = [];

    for (const req of tier.extraRequirements) {
      if (!submittedFormIds.has(req.formId)) {
        missingFields.push(req.form.name);
      }
    }

    return {
      meets: missingFields.length === 0,
      missingFields,
      failedRules: missingFields.length > 0
        ? [{ rule: 'extra_requirements', reason: `Missing forms: ${missingFields.join(', ')}` }]
        : []
    };
  }

  static async getAvailableUpgradeTiers(mobileUserId: number) {
    const mobileUser = await prisma.mobileUser.findUnique({
      where: { id: mobileUserId },
      include: {
        kyc: {
          include: { walletTier: true }
        }
      }
    });

    if (!mobileUser) return [];

    const currentPosition = mobileUser.kyc?.walletTier?.position || 0;

    return await prisma.walletTier.findMany({
      where: {
        position: { gt: currentPosition }
      },
      orderBy: { position: 'asc' }
    });
  }

  static async getNextEligibleTier(mobileUserId: number) {
    const availableTiers = await this.getAvailableUpgradeTiers(mobileUserId);
    return availableTiers.length > 0 ? availableTiers[0] : null;
  }

  static async assignDefaultTier(mobileUserId: number) {
    const defaultTier = await prisma.walletTier.findFirst({
      where: { isDefault: true }
    });

    if (!defaultTier) {
      throw new Error('No default tier found');
    }

    const existingKYC = await prisma.mobileUserKYC.findUnique({
      where: { mobileUserId }
    });

    if (existingKYC) {
      return await prisma.mobileUserKYC.update({
        where: { mobileUserId },
        data: { walletTierId: defaultTier.id },
        include: { walletTier: true }
      });
    } else {
      return await prisma.mobileUserKYC.create({
        data: {
          mobileUserId,
          walletTierId: defaultTier.id
        },
        include: { walletTier: true }
      });
    }
  }

  static async getUserTier(mobileUserId: number) {
    const kyc = await prisma.mobileUserKYC.findUnique({
      where: { mobileUserId },
      include: { walletTier: true }
    });

    return kyc?.walletTier || null;
  }

  static async canUpgradeToTier(mobileUserId: number, newTierId: number): Promise<{
    canUpgrade: boolean;
    check: { meets: boolean; missingFields: string[]; failedRules: Array<{ rule: string; reason: string }> };
  }> {
    const check = await this.meetsTierRequirements(mobileUserId, newTierId);
    const currentTier = await this.getUserTier(mobileUserId);
    const newTier = await prisma.walletTier.findUnique({
      where: { id: newTierId }
    });

    const isHigherTier = !currentTier || (newTier && newTier.position > currentTier.position);

    return {
      canUpgrade: Boolean(check.meets && isHigherTier),
      check
    };
  }

  static async upgradeUserTier(mobileUserId: number, newTierId: number) {
    const { canUpgrade, check } = await this.canUpgradeToTier(mobileUserId, newTierId);

    if (!canUpgrade) {
      throw new Error(
        `Cannot upgrade to tier: ${check.failedRules.map(r => r.reason).join(', ')}`
      );
    }

    const existingKYC = await prisma.mobileUserKYC.findUnique({
      where: { mobileUserId }
    });

    if (existingKYC) {
      return await prisma.mobileUserKYC.update({
        where: { mobileUserId },
        data: { walletTierId: newTierId },
        include: { walletTier: true }
      });
    } else {
      return await prisma.mobileUserKYC.create({
        data: {
          mobileUserId,
          walletTierId: newTierId
        },
        include: { walletTier: true }
      });
    }
  }

  static async getTierStats(tierId: number) {
    const [tier, userCount] = await Promise.all([
      prisma.walletTier.findUnique({
        where: { id: tierId },
        include: {
          extraRequirements: {
            orderBy: { position: 'asc' },
            include: { form: true }
          }
        }
      }),
      prisma.mobileUserKYC.count({ where: { walletTierId: tierId } })
    ]);

    return {
      tier,
      userCount
    };
  }

  static async getAllTiersWithStats() {
    const tiers = await prisma.walletTier.findMany({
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

    return tiers.map((tier: any) => ({
      ...tier,
      userCount: tier._count.kycRecords
    }));
  }
}

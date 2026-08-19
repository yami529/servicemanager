import { prisma } from "./client";

export async function seedWalletTiers() {
  console.log('🌱 Seeding wallet tiers...');

  const tiers = await prisma.walletTier.createMany({
    data: [
      {
        name: 'Basic',
        position: 1,
        isDefault: true,
        allowSelfRegistration: true,
        allowSelfUpgradeTo: true,
        minimumBalance: 0,
        maximumBalance: 50000,
        minTransactionAmount: 100,
        maxTransactionAmount: 10000,
        dailyTransactionLimit: 20000,
        monthlyTransactionLimit: 100000,
      },
      {
        name: 'Silver',
        position: 2,
        isDefault: false,
        allowSelfRegistration: false,
        allowSelfUpgradeTo: true,
        minimumBalance: 0,
        maximumBalance: 500000,
        minTransactionAmount: 100,
        maxTransactionAmount: 100000,
        dailyTransactionLimit: 200000,
        monthlyTransactionLimit: 1000000,
      },
      {
        name: 'Gold',
        position: 3,
        isDefault: false,
        allowSelfRegistration: false,
        allowSelfUpgradeTo: true,
        minimumBalance: 0,
        maximumBalance: 5000000,
        minTransactionAmount: 100,
        maxTransactionAmount: 1000000,
        dailyTransactionLimit: 2000000,
        monthlyTransactionLimit: 10000000,
      }
    ],
    skipDuplicates: true
  });

  console.log(`✅ Created ${tiers.count} wallet tiers`);

  try {
    const defaultTier = await prisma.walletTier.findFirst({
      where: { isDefault: true }
    });

    if (defaultTier) {
      const existingUser = await prisma.mobileUser.findFirst({
        where: {
          phoneNumber: '+265888123456',
          context: 'WALLET'
        }
      });

      if (!existingUser) {
        const sampleUser = await prisma.mobileUser.create({
          data: {
            context: 'WALLET',
            phoneNumber: '+265888123456',
            isActive: true
          }
        });

        await prisma.mobileUserAccount.create({
          data: {
            mobileUserId: sampleUser.id,
            context: 'WALLET',
            accountNumber: sampleUser.phoneNumber!,
            accountName: 'Wallet Account',
            accountType: 'WALLET',
            currency: 'MWK',
            balance: 0,
            isPrimary: true,
            isActive: true
          }
        });

        await prisma.mobileUserKYC.create({
          data: {
            mobileUserId: sampleUser.id,
            walletTierId: defaultTier.id
          }
        });

        await prisma.mobileUserProfile.create({
          data: {
            mobileUserId: sampleUser.id,
            firstName: 'Sample',
            lastName: 'User',
            secondaryPhone: '+265888123456'
          }
        });

        console.log('✅ Sample wallet user created with phone: +265888123456');
      } else {
        console.log('ℹ️  Sample wallet user already exists');
      }
    }
  } catch (error) {
    console.log('⚠️  Could not create sample user:', error);
  }

  console.log('✅ Wallet tiers seeding completed');
}

if (require.main === module) {
  seedWalletTiers()
    .catch((e) => {
      console.error(e);
      process.exit(1);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}

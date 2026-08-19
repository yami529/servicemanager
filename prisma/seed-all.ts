import {
  seedRolesAndPermissions,
  seedAdminUser,
  seedWalletTiers,
  ensureIndexes,
  seedTranslations,
  seedSystemConfigurations,
  seedProviders,
} from "./seed";

async function main() {
  console.log("🌱 Starting database seeding...\n");

  const seeders = [
    { name: "Roles & Permissions", fn: seedRolesAndPermissions },
    { name: "Indexes", fn: ensureIndexes },
    { name: "Wallet Tiers", fn: seedWalletTiers },
    { name: "System Configurations", fn: seedSystemConfigurations },
    { name: "Admin User", fn: seedAdminUser },
    { name: "Translations", fn: seedTranslations },
    { name: "Providers", fn: seedProviders },
  ];

  for (const seeder of seeders) {
    try {
      await seeder.fn();
    } catch (error) {
      console.error(`\n❌ Seeder "${seeder.name}" failed:`, error);
      throw error;
    }
  }

  console.log("\n✅ Database seeding completed successfully!");
}

main()
  .catch((error) => {
    console.error("\n❌ Database seeding failed:", error);
    process.exit(1);
  })
  .finally(async () => {
    const { prisma } = await import("./seed/client");
    await prisma.$disconnect();
  });

import { prisma } from "./client";

const DEFAULT_SETTINGS = [
  {
    key: "wallet_suspense_account",
    value: "1520000114607",
    description: "Suspense account for wallet transfers and fund reservations",
  },
  {
    key: "default_currency",
    value: "MWK",
    description: "ISO 4217 currency code used as the system default",
  },
  {
    key: "password_expiry_days",
    value: "90",
    description: "Number of days before admin passwords expire. 0 = disabled.",
  },
  {
    key: "registration_requests_enabled",
    value: "true",
    description: "Whether admin portal registration requests are accepted.",
  },
  {
    key: "suspense_account_inbound",
    value: "1520000114607",
    description: "Inbound suspense account for transfers",
  },
  {
    key: "suspense_account_outbound",
    value: "1520000114608",
    description: "Outbound suspense account for transfers",
  },
  {
    key: "suspense_account",
    value: "1520000114607",
    description: "Legacy suspense account fallback",
  },
];

export async function seedSystemConfigurations() {
  console.log("🔧 Seeding system configurations...");

  for (const setting of DEFAULT_SETTINGS) {
    await prisma.systemConfiguration.upsert({
      where: { key: setting.key },
      update: {},
      create: {
        id: crypto.randomUUID(),
        key: setting.key,
        value: setting.value,
        description: setting.description,
        updatedAt: new Date(),
      },
    });
    console.log(`  ✅ ${setting.key}: ${setting.value}`);
  }

  console.log("✅ System configurations seeded successfully");
}

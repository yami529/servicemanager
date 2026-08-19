/**
 * One-time migration: convert ThirdPartyApiKey.permissions from string[]
 * to ThirdPartyPermission[] ({ key, requiresApproval: false }).
 *
 * Run before deploying new third-party routes:
 *   npx tsx scripts/migrate-third-party-permissions.ts
 */

import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const keys = await prisma.thirdPartyApiKey.findMany({
    select: { id: true, permissions: true },
  });

  let migrated = 0;
  let skipped = 0;

  for (const key of keys) {
    const perms = key.permissions as unknown[];

    if (!Array.isArray(perms) || perms.length === 0) {
      skipped++;
      continue;
    }

    // Already migrated if first element is an object with a `key` property
    if (typeof perms[0] === "object" && perms[0] !== null && "key" in perms[0]) {
      skipped++;
      continue;
    }

    const structured = (perms as string[]).map((p) => ({
      key: p,
      requiresApproval: false,
    }));

    await prisma.thirdPartyApiKey.update({
      where: { id: key.id },
      data: { permissions: structured },
    });

    migrated++;
    console.log(`  Migrated key ${key.id}: ${JSON.stringify(perms)} → structured`);
  }

  console.log(`\nDone. Migrated: ${migrated}  Skipped (already structured or empty): ${skipped}`);
}

main()
  .catch((e) => {
    console.error("Migration failed:", e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());

import { prisma } from "../lib/db/prisma";

async function main() {
  console.log("🔍 Starting BillerTransaction migration...");

  const billers = await prisma.biller.findMany();
  const billerMap = new Map(billers.map((b) => [b.slug, b.id]));

  const transactions = await prisma.billerTransaction.findMany({
    where: {
      billerId: null,
    },
  });

  console.log(`Found ${transactions.length} transactions to migrate.`);

  let migrated = 0;
  let skipped = 0;

  for (const txn of transactions) {
    // Try to find biller by billerType (slug) or billerName
    let billerId = txn.billerType ? billerMap.get(txn.billerType as string) : null;

    if (!billerId && txn.billerName) {
      const billerByName = billers.find(b => b.name === txn.billerName || b.displayName === txn.billerName);
      if (billerByName) {
        billerId = billerByName.id;
      }
    }

    if (billerId) {
      await prisma.billerTransaction.update({
        where: { id: txn.id },
        data: { billerId },
      });
      migrated++;
    } else {
      console.warn(`⚠️ Could not find biller for transaction ${txn.id} (Type: ${txn.billerType}, Name: ${txn.billerName})`);
      skipped++;
    }
  }

  console.log(`✅ Migration complete: ${migrated} migrated, ${skipped} skipped.`);
}

main()
  .catch((e) => {
    console.error("❌ Migration failed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

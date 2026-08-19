import { executeMigration } from "@/lib/services/migration-executor";

async function main() {
  console.log("Running migration 1: Malawi third_party_clients...");
  const result1 = await executeMigration(1, "SKIP_DUPLICATES");
  console.log("Result:", JSON.stringify(result1, null, 2));

  console.log("\nRunning migration 2: API keys...");
  const result2 = await executeMigration(2, "SKIP_DUPLICATES");
  console.log("Result:", JSON.stringify(result2, null, 2));
}

main().catch(console.error).finally(() => process.exit());

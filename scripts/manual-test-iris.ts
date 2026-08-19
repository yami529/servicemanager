/**
 * Manual IRIS probe for account 1000207159.
 *
 * Run with:
 *   npx tsx scripts/manual-test-iris.ts
 *
 * This calls the real IRIS endpoints via MozCoreBankingService and prints
 * the raw/normalised responses so we can verify field mappings.
 */

import { MozCoreBankingService } from "@/lib/services/moz/core-banking";
import { irisReferenceService } from "@/lib/services/moz/reference";

const ACCOUNT = process.argv[2] || "1000207159";

async function main() {
  const service = new MozCoreBankingService();

  console.log(`\n=== IRIS probe for ${ACCOUNT} ===\n`);

  console.log("--- 1. Raw account details ---");
  const details = await irisReferenceService.getAccountDetails(ACCOUNT);
  console.log(JSON.stringify(details, null, 2));

  console.log("\n--- 2. Normalised getFormattedDetails ---");
  const formatted = await service.getFormattedDetails(ACCOUNT);
  console.log(JSON.stringify(formatted, null, 2));

  console.log("\n--- 3. Normalised getBalance ---");
  const balance = await service.getBalance(ACCOUNT);
  console.log(JSON.stringify(balance, null, 2));

  console.log("\n--- 4. Raw recent transactions ---");
  const rawTxns = await irisReferenceService.getRecentTransactions(ACCOUNT, 10);
  console.log(JSON.stringify(rawTxns, null, 2));

  console.log("\n--- 5. Normalised getTransactions ---");
  const txns = await service.getTransactions(ACCOUNT);
  console.log(JSON.stringify(txns, null, 2));

  console.log("\n--- 6. Normalised getStatement (date-filtered fallback) ---");
  const normStmt = await service.getStatement(ACCOUNT, "2026-06-01", "2026-06-30");
  console.log(JSON.stringify(normStmt, null, 2));

  console.log("\n--- 7. Normalised getStatement (range with no matches) ---");
  const emptyStmt = await service.getStatement(ACCOUNT, "2025-01-01", "2025-01-31");
  console.log(JSON.stringify(emptyStmt, null, 2));

  console.log("\n--- 8. Normalised getTransactionByReference (recent-transactions scan) ---");
  const REFERENCE = process.argv[3] || "";
  if (REFERENCE) {
    const byRef = await service.getTransactionByReference(ACCOUNT, REFERENCE);
    console.log(JSON.stringify(byRef, null, 2));
  } else {
    console.log("Skipping: pass a reference as the second argument to test getTransactionByReference");
  }

  process.exit(0);
}

main().catch((err) => {
  console.error("Probe failed:", err);
  process.exit(1);
});

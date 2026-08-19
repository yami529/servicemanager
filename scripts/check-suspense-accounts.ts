/**
 * Check Suspense Account Reachability
 *
 * Queries T24 (via ESB) Account Details for every biller suspense account in
 * prisma/seed/billers.ts to see which ones T24 actually recognizes.
 *
 * This does NOT post any transactions or move money — it's a read-only
 * account lookup (GET /api/esb/accounts/1.0/account/{accountNumber}).
 *
 * Run with: npx tsx scripts/check-suspense-accounts.ts
 *
 * Must be run somewhere with network access to the ESB host
 * (T24_ESB_URL, default https://abakula.kamstar.tech) — this will NOT work
 * from a sandboxed / offline environment.
 */

import { ESBClient } from "../lib/services/shared/esb-client";
import { ESB_BASE_URL } from "../lib/config/esb-config";

// Keep in sync with prisma/seed/billers.ts (only active, non-commented entries)
const SUSPENSE_ACCOUNTS: { slug: string; name: string; suspenseAccount: string }[] = [
  { slug: "LWB_POSTPAID", name: "Lilongwe Water Board", suspenseAccount: "1330000332902" },
  { slug: "BWB_POSTPAID", name: "Blantyre Water Board", suspenseAccount: "1850000046539" },
  { slug: "CRWB_POSTPAID", name: "Central Region Water Board", suspenseAccount: "1330000356569" },
  { slug: "SRWB_POSTPAID", name: "Southern Region Water Board", suspenseAccount: "1040000258941" },
  { slug: "MASM", name: "MASM", suspenseAccount: "1850000032589" },
  { slug: "ESCOM_PREPAID", name: "ESCOM", suspenseAccount: "1040000157207" },
  { slug: "REGISTER_GENERAL", name: "Register General", suspenseAccount: "1040000152833" },
  { slug: "TNM_AIRTIME", name: "TNM Airtime", suspenseAccount: "1850000209567" },
  { slug: "AIRTEL_AIRTIME", name: "Airtel Airtime", suspenseAccount: "1850000209551" },
];

const client = new ESBClient();

interface CheckResult {
  slug: string;
  name: string;
  suspenseAccount: string;
  responded: boolean;
  status: number;
  holderName?: string;
  accountStatus?: string;
  error?: string;
}

async function checkAccount(entry: (typeof SUSPENSE_ACCOUNTS)[number]): Promise<CheckResult> {
  const result = await client.get(`/api/esb/accounts/1.0/account/${entry.suspenseAccount}`);

  if (!result.ok) {
    return {
      ...entry,
      responded: false,
      status: result.status,
      error: result.error || `HTTP ${result.status}`,
    };
  }

  const body = Array.isArray(result.data?.body) ? result.data.body[0] : undefined;

  return {
    ...entry,
    responded: !!body,
    status: result.status,
    holderName: body?.holderName,
    accountStatus: body?.accountStatus,
    error: body ? undefined : "200 OK but empty body — account likely does not exist",
  };
}

async function main() {
  console.log(`Checking ${SUSPENSE_ACCOUNTS.length} suspense accounts against ${ESB_BASE_URL}\n`);

  const results: CheckResult[] = [];
  for (const entry of SUSPENSE_ACCOUNTS) {
    process.stdout.write(`  ${entry.name.padEnd(30)} (${entry.suspenseAccount}) ... `);
    const r = await checkAccount(entry);
    results.push(r);
    console.log(r.responded ? `OK — ${r.holderName || "?"} [${r.accountStatus || "?"}]` : `NO RESPONSE — ${r.error}`);
  }

  const ok = results.filter((r) => r.responded);
  const bad = results.filter((r) => !r.responded);

  console.log(`\n${"=".repeat(60)}`);
  console.log(`✅ Responding (${ok.length}): ${ok.map((r) => r.name).join(", ") || "none"}`);
  console.log(`❌ Not responding (${bad.length}): ${bad.map((r) => r.name).join(", ") || "none"}`);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("Script failed:", err);
    process.exit(1);
  });

import { prisma } from "./client";
import { BillerEndpointType } from "@prisma/client";

/**
 * Seeds `Provider` + `ProviderPrefix` rows.
 *
 * Source of truth for the prefix data below: the hardcoded MNO detection in
 * `AirtimeService.validateNumber()` (lib/services/airtime/airtime-service.ts)
 * — Airtel matches numbers starting "99"/"98", TNM matches "88"/"31". The
 * 9-digit local-significant-number length (e.g. "991234567", "999000111")
 * was cross-checked against the `+265...` phone fixtures used throughout
 * `__tests__/**` and against `IspService`'s local-digit-matching contract
 * (lib/services/isp/isp-service.ts), which strips the "265" country code
 * before matching a `ProviderPrefix`.
 *
 * Only Malawi is seeded here. Per `docs/exec-plans/active/isp-provider-module.md`
 * ("Both regions ... modeled from the start ... even though only Malawi MNOs
 * (Airtel, TNM) are seeded today" and T11: "AIRTEL_MW/TNM_MW minimum"), there
 * is no real Mozambique MNO/prefix data anywhere in this codebase to seed
 * from (only region/currency/routing config exists for Mozambique, no MNO
 * detection logic) — inventing placeholder Vodacom/Movitel/Tmcel prefixes
 * would violate the "do not invent placeholder data" rule this script must
 * follow. When real Mozambique MNO/prefix data becomes available, add a
 * `MOZAMBIQUE_PROVIDERS` array below following the same `ProviderSeed` shape;
 * it will be picked up by the same upsert loop with no other code changes.
 */

type ProviderSeed = {
  region: string;
  mno: string;
  displayName: string;
  /** Biller.slug to resolve hasAirtimeApi/billerId/postEndpointId from, if any. */
  billerSlug?: string;
  sortOrder: number;
  prefixes: { prefix: string; minLength?: number; maxLength?: number }[];
};

const MALAWI_PROVIDERS: ProviderSeed[] = [
  {
    region: "malawi",
    mno: "AIRTEL",
    displayName: "Airtel Malawi",
    billerSlug: "AIRTEL_AIRTIME",
    sortOrder: 1,
    prefixes: [
      { prefix: "99", minLength: 9, maxLength: 9 },
      { prefix: "98", minLength: 9, maxLength: 9 },
    ],
  },
  {
    region: "malawi",
    mno: "TNM",
    displayName: "TNM Malawi",
    billerSlug: "TNM_AIRTIME",
    sortOrder: 2,
    prefixes: [
      { prefix: "88", minLength: 9, maxLength: 9 },
      { prefix: "31", minLength: 9, maxLength: 9 },
    ],
  },
];

// See doc comment above — intentionally empty until real Mozambique MNO/
// prefix data is sourced. Do not fabricate entries here.
const MOZAMBIQUE_PROVIDERS: ProviderSeed[] = [];

const ALL_PROVIDERS: ProviderSeed[] = [...MALAWI_PROVIDERS, ...MOZAMBIQUE_PROVIDERS];

export async function seedProviders() {
  console.log("🌱 Seeding providers...");

  let created = 0;
  let updated = 0;

  for (const p of ALL_PROVIDERS) {
    let billerId: string | null = null;
    let postEndpointId: string | null = null;
    let hasAirtimeApi = false;

    if (p.billerSlug) {
      const biller = await prisma.biller.findUnique({
        where: { slug: p.billerSlug },
        include: { endpoints: { where: { endpointType: BillerEndpointType.PAYMENT } } },
      });

      if (biller && biller.endpoints.length === 1) {
        billerId = biller.id;
        postEndpointId = biller.endpoints[0].id;
        hasAirtimeApi = true;
      } else if (biller) {
        console.warn(
          `   ⚠️  ${p.displayName}: Biller "${p.billerSlug}" has ${biller.endpoints.length} PAYMENT endpoints (expected exactly 1) — leaving hasAirtimeApi=false, billerId/postEndpointId null. TODO: resolve the ambiguous PAYMENT endpoint before T8 relies on postEndpointId.`
        );
      } else {
        console.warn(
          `   ⚠️  ${p.displayName}: no Biller found with slug "${p.billerSlug}" — leaving hasAirtimeApi=false, billerId/postEndpointId null. TODO: verify/seed the biller before wiring this provider's airtime API.`
        );
      }
    }

    const existing = await prisma.provider.findUnique({
      where: { region_mno: { region: p.region, mno: p.mno } },
    });

    const provider = await prisma.provider.upsert({
      where: { region_mno: { region: p.region, mno: p.mno } },
      update: {
        displayName: p.displayName,
        hasAirtimeApi,
        billerId,
        postEndpointId,
        sortOrder: p.sortOrder,
        isActive: true,
      },
      create: {
        region: p.region,
        mno: p.mno,
        displayName: p.displayName,
        hasAirtimeApi,
        billerId,
        postEndpointId,
        sortOrder: p.sortOrder,
        isActive: true,
      },
    });

    existing ? updated++ : created++;

    // Idempotently replace this provider's prefixes. ProviderPrefix rows are
    // owned entirely by their Provider (onDelete: Cascade, no other table
    // references them), so delete-then-recreate is safe to re-run.
    await prisma.providerPrefix.deleteMany({ where: { providerId: provider.id } });
    await prisma.providerPrefix.createMany({
      data: p.prefixes.map((pfx) => ({
        providerId: provider.id,
        prefix: pfx.prefix,
        minLength: pfx.minLength ?? null,
        maxLength: pfx.maxLength ?? null,
        isActive: true,
      })),
    });

    console.log(
      `   ✅ ${p.displayName} (${p.region}/${p.mno}) — ${p.prefixes.length} prefixes, hasAirtimeApi=${hasAirtimeApi}`
    );
  }

  console.log(`✅ Providers seeding completed: ${created} created, ${updated} updated`);
}

if (require.main === module) {
  seedProviders()
    .catch((e) => {
      console.error("❌ Provider seeder failed:", e);
      process.exit(1);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}

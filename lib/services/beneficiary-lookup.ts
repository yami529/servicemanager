import { prisma } from "@/lib/db/prisma";
import { getActiveCoreService } from "@/lib/services/core-banking";
import { billerService } from "@/lib/services/billers/biller-service";

export interface BeneficiaryLookupResult {
  found: boolean;
  lookedUpName: string | null;
  message?: string;
}

export function buildPhoneVariants(phoneNumber: string): string[] {
  const clean = phoneNumber.trim().replace(/\s+/g, "");
  const variants = new Set<string>([clean]);

  if (clean.startsWith("265")) {
    variants.add("0" + clean.substring(3));
    variants.add("+265" + clean.substring(3));
  } else if (clean.startsWith("+265")) {
    variants.add(clean.substring(1));
    variants.add("0" + clean.substring(4));
  } else if (clean.startsWith("0")) {
    variants.add("265" + clean.substring(1));
    variants.add("+265" + clean.substring(1));
  } else {
    variants.add("0" + clean);
    variants.add("265" + clean);
    variants.add("+265" + clean);
  }

  return Array.from(variants);
}

function getHolderName(walletUser: any): string | null {
  if (walletUser.profile) {
    const fullName = `${walletUser.profile.firstName || ""} ${walletUser.profile.lastName || ""}`.trim();
    if (fullName) return fullName;
  }
  return walletUser.username || null;
}

export async function resolveBeneficiaryLookup(input: {
  beneficiaryType: string;
  accountNumber?: string | null;
  externalBankType?: string | null;
}): Promise<BeneficiaryLookupResult | null> {
  const { beneficiaryType, accountNumber } = input;

  if (beneficiaryType === "FDH_BANK") {
    if (!accountNumber) return { found: false, lookedUpName: null, message: "Account number is required" };
    const result = await (await getActiveCoreService()).getFormattedDetails(accountNumber);
    if (!result.ok || !result.data) {
      return { found: false, lookedUpName: null, message: result.error || "Account not found or invalid" };
    }
    return { found: true, lookedUpName: result.data.holderName || null };
  }

  if (beneficiaryType === "FDH_WALLET") {
    if (!accountNumber) return { found: false, lookedUpName: null, message: "Phone number is required" };
    const phoneVariants = buildPhoneVariants(accountNumber);
    const walletUser = await prisma.mobileUser.findFirst({
      where: {
        context: "WALLET",
        phoneNumber: { in: phoneVariants },
        isActive: true,
        isBlocked: false,
      },
      include: { profile: true },
    });
    if (!walletUser) {
      return { found: false, lookedUpName: null, message: "Wallet account not found or inactive" };
    }
    return { found: true, lookedUpName: getHolderName(walletUser) };
  }

  if (beneficiaryType === "EXTERNAL_BANK" || beneficiaryType === "EXTERNAL_WALLET") {
    // No interbank/inter-provider lookup API exists today. See Known Gaps
    // in docs/superpowers/specs/2026-08-07-beneficiary-lookup-verification-design.md.
    return null;
  }

  // Anything else: check whether it's a biller slug with a live LOOKUP endpoint.
  const biller = await prisma.biller.findUnique({
    where: { slug: beneficiaryType },
    include: { endpoints: { where: { endpointType: "LOOKUP", isActive: true } } },
  });

  if (!biller || biller.endpoints.length === 0) {
    return null;
  }

  const result = await billerService.lookupAccount(beneficiaryType, {
    accountNumber: accountNumber ?? undefined,
  });

  if (!result.ok) {
    return { found: false, lookedUpName: null, message: result.error || "Account not found" };
  }

  return { found: true, lookedUpName: result.data?.customerName || result.data?.name || null };
}

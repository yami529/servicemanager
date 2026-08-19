import { prisma } from "@/lib/db/prisma";
import { ConfigurationService } from "@/lib/services/configuration-service";
import { normalizePhoneNumber } from "@/lib/utils/phone";
import type { Region } from "@/lib/config/region-config";
import type { Provider, ProviderPrefix } from "@prisma/client";

export type ProviderWithPrefixes = Provider & { prefixes: ProviderPrefix[] };

/**
 * Discriminated union result of `IspService.resolveProvider()`.
 *
 * Deliberately distinguishes "number matched no known prefix" from "number
 * matched a provider that's currently disabled" — collapsing both into a bare
 * `provider: null` is the bug being replaced (see
 * `AirtimeService.validateNumber()`, which reports `isValid: true` purely
 * from length even when no MNO prefix matched).
 */
export type ResolveProviderResult =
  | { status: "resolved"; provider: ProviderWithPrefixes; normalized: string }
  | { status: "provider_inactive"; provider: ProviderWithPrefixes; normalized: string }
  | { status: "unrecognized"; normalized: string };

/**
 * Strips the leading `+` and region country-code from an E.164 number,
 * returning the local significant digits that `ProviderPrefix.prefix` values
 * (e.g. "99", "88", "31") are matched against.
 */
function toLocalDigits(e164: string, region: Region): string {
  const digits = e164.replace(/^\+/, "");
  const countryCode = region === "mozambique" ? "258" : "265";
  return digits.startsWith(countryCode) ? digits.slice(countryCode.length) : digits;
}

function matchesPrefix(localDigits: string, prefix: ProviderPrefix): boolean {
  if (!localDigits.startsWith(prefix.prefix)) return false;
  if (prefix.minLength != null && localDigits.length < prefix.minLength) return false;
  if (prefix.maxLength != null && localDigits.length > prefix.maxLength) return false;
  return true;
}

export class IspService {
  /**
   * Normalizes `msisdn` for the given (or configured-default) region, then
   * matches it against `ProviderPrefix` rows for that region.
   *
   * Queries Prisma directly (no cache layer here — `ProviderCacheService`,
   * built separately, only caches already-active providers, which would hide
   * the `provider_inactive` case this method needs to detect).
   */
  static async resolveProvider(
    msisdn: string,
    region?: Region
  ): Promise<ResolveProviderResult> {
    const resolvedRegion = region ?? (await ConfigurationService.getRegion());
    const normalized = normalizePhoneNumber(msisdn, resolvedRegion);
    const localDigits = toLocalDigits(normalized, resolvedRegion);

    const providers = await prisma.provider.findMany({
      where: { region: resolvedRegion },
      include: { prefixes: { where: { isActive: true } } },
      orderBy: { sortOrder: "asc" },
    });

    for (const provider of providers) {
      for (const prefix of provider.prefixes) {
        if (!matchesPrefix(localDigits, prefix)) continue;

        return provider.isActive
          ? { status: "resolved", provider, normalized }
          : { status: "provider_inactive", provider, normalized };
      }
    }

    return { status: "unrecognized", normalized };
  }
}

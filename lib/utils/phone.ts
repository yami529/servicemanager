import { ConfigurationService } from "@/lib/services/configuration-service";
import type { Region } from "@/lib/config/region-config";

/**
 * Normalize a raw phone string to E.164 for the given region.
 *   malawi     → +265...
 *   mozambique → +258...
 */
export function normalizePhoneNumber(
  phone: string | null | undefined,
  region: Region = "malawi"
): string {
  if (!phone) return "";
  const cleaned = phone.trim().replace(/\s+/g, "");
  if (cleaned.startsWith("+")) return cleaned;

  if (region === "mozambique") {
    if (cleaned.startsWith("258")) return `+${cleaned}`;
    if (cleaned.startsWith("0")) return `+258${cleaned.slice(1)}`;
    return `+258${cleaned}`;
  }

  if (cleaned.startsWith("265")) return `+${cleaned}`;
  if (cleaned.startsWith("0")) return `+265${cleaned.slice(1)}`;
  return `+265${cleaned}`;
}

/** Reads the active region from DB/cache then normalizes. */
export async function normalizePhoneNumberAsync(
  phone: string | null | undefined
): Promise<string> {
  const region = await ConfigurationService.getRegion();
  return normalizePhoneNumber(phone, region);
}

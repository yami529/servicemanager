"use server";

import { ConfigurationService } from "@/lib/services/configuration-service";
import { getRegionCurrency } from "@/lib/config/region-config";

export async function getActiveRegionCurrency(): Promise<string> {
  const region = await ConfigurationService.getRegion();
  return getRegionCurrency(region);
}


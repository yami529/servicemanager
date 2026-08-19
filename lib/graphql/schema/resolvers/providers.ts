import { GraphQLContext } from "../../context";
import { ProviderCacheService } from "@/lib/services/isp/provider-cache-service";
import type { Region } from "@/lib/config/region-config";

/**
 * Provider Resolvers
 *
 * Backs the mobile airtime provider picker with active MNO providers per
 * region. Reads through ProviderCacheService (Redis-backed, falls back to
 * Prisma on cache miss).
 */
export const providersResolvers = {
  Query: {
    /**
     * Get active providers (with prefixes) for a region.
     */
    availableProviders: async (
      _: unknown,
      { region }: { region: Region },
      context: GraphQLContext
    ) => {
      return ProviderCacheService.getByRegion(region);
    },
  },
};

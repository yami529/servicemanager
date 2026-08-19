import { prisma } from "@/lib/db/prisma";
import { redis } from "@/lib/db/redis";
import type { Provider, ProviderPrefix } from "@prisma/client";

const PROVIDER_TTL = 600; // 10 minutes

export type ProviderWithPrefixes = Provider & { prefixes: ProviderPrefix[] };

function regionKey(region: string) { return `provider:region:${region}`; }

import { validatePhoneAgainstPrefixes } from "./provider-prefix-validation";

export class ProviderCacheService {
    /** Returns all active providers for a region (with prefixes included), ordered by sortOrder. */
    static async getByRegion(region: string): Promise<ProviderWithPrefixes[]> {
        try {
            const cached = await redis.get(regionKey(region));
            if (cached) return JSON.parse(cached) as ProviderWithPrefixes[];
        } catch { /* fall through */ }

        const providers = await prisma.provider.findMany({
            where: { region, isActive: true },
            include: { prefixes: { where: { isActive: true } } },
            orderBy: { sortOrder: "asc" },
        });

        try {
            await redis.setex(regionKey(region), PROVIDER_TTL, JSON.stringify(providers));
        } catch { /* non-fatal */ }

        return providers;
    }

    /**
     * Find the active provider in a region whose prefixes match the given phone
     * number. Returns null if no provider matches or if multiple providers match.
     */
    static async findByPhoneNumber(
        region: string,
        phoneNumber: string
    ): Promise<ProviderWithPrefixes | null> {
        const providers = await this.getByRegion(region);
        const matches = providers.filter((provider) => {
            const result = validatePhoneAgainstPrefixes(phoneNumber, provider.prefixes);
            return result.valid;
        });

        if (matches.length !== 1) {
            return null;
        }

        return matches[0];
    }

    static async invalidate(region: string): Promise<void> {
        try {
            await redis.del(regionKey(region));
        } catch { /* non-fatal */ }
    }
}

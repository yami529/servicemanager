import { prisma } from "@/lib/db/prisma";
import { redis } from "@/lib/db/redis";
import type { Biller, BillerEndpoint } from "@prisma/client";

const BILLER_TTL = 600;   // 10 minutes
const ENDPOINT_TTL = 300; // 5 minutes

function billerKey(slug: string) { return `biller:slug:${slug}`; }
function idKey(id: string)       { return `biller:id:${id}`; }
function endpointKey(slug: string) { return `biller:slug:${slug}:endpoints`; }

export class BillerCacheService {
    static async getBySlug(slug: string): Promise<Biller | null> {
        try {
            const cached = await redis.get(billerKey(slug));
            if (cached) return JSON.parse(cached) as Biller;
        } catch { /* fall through */ }

        const biller = await prisma.biller.findUnique({ where: { slug } });
        if (!biller) return null;

        try {
            await Promise.all([
                redis.setex(billerKey(slug), BILLER_TTL, JSON.stringify(biller)),
                redis.setex(idKey(biller.id), BILLER_TTL, slug),
            ]);
        } catch { /* non-fatal */ }

        return biller;
    }

    static async getById(id: string): Promise<Biller | null> {
        try {
            const slug = await redis.get(idKey(id));
            if (slug) return this.getBySlug(slug);
        } catch { /* fall through */ }

        const biller = await prisma.biller.findUnique({ where: { id } });
        if (!biller) return null;

        try {
            await Promise.all([
                redis.setex(billerKey(biller.slug), BILLER_TTL, JSON.stringify(biller)),
                redis.setex(idKey(id), BILLER_TTL, biller.slug),
            ]);
        } catch { /* non-fatal */ }

        return biller;
    }

    /** Returns all active endpoints for a biller, optionally filtered by endpointType. */
    static async getEndpoints(slug: string, endpointType?: string): Promise<BillerEndpoint[]> {
        let endpoints: BillerEndpoint[] | null = null;

        try {
            const cached = await redis.get(endpointKey(slug));
            if (cached) endpoints = JSON.parse(cached) as BillerEndpoint[];
        } catch { /* fall through */ }

        if (!endpoints) {
            const biller = await prisma.biller.findUnique({
                where: { slug },
                include: { endpoints: { where: { isActive: true } } },
            });
            endpoints = biller?.endpoints ?? [];

            try {
                await redis.setex(endpointKey(slug), ENDPOINT_TTL, JSON.stringify(endpoints));
            } catch { /* non-fatal */ }
        }

        return endpointType
            ? endpoints.filter(e => e.endpointType === endpointType)
            : endpoints;
    }

    static async invalidate(slug: string, id?: string): Promise<void> {
        const keys = [billerKey(slug), endpointKey(slug)];
        if (id) keys.push(idKey(id));

        try {
            await redis.del(...keys);
        } catch { /* non-fatal */ }
    }

    static async invalidateEndpoints(slug: string): Promise<void> {
        try {
            await redis.del(endpointKey(slug));
        } catch { /* non-fatal */ }
    }
}

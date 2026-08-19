import { prisma } from "@/lib/db/prisma";

const CACHE_TTL_MS = 30_000;

let cache: { filter: Record<string, unknown>; expiresAt: number } | null = null;

/** Call this whenever account category visibility settings change. */
export function invalidateMobileCategoryFilter(): void {
  cache = null;
}

/**
 * Returns a Prisma `where` fragment that excludes accounts whose category
 * has displayToMobile = false. Result is cached for 30 seconds; call
 * invalidateMobileCategoryFilter() after any category mutation for instant effect.
 *
 * Accounts with null categoryId (not yet enriched from T24) are shown by
 * default since their category is unknown.
 *
 * Safe to spread into any `where` object — uses AND so it never clobbers an
 * existing OR clause on the caller's where.
 */
export async function getMobileCategoryFilter(): Promise<Record<string, unknown>> {
  if (cache && Date.now() < cache.expiresAt) {
    return cache.filter;
  }

  const hidden = await prisma.accountCategory.findMany({
    where: { displayToMobile: false },
    select: { category: true },
  });

  const hiddenCategoryIds = hidden.map((c: { category: string }) => c.category);

  const filter: Record<string, unknown> =
    hiddenCategoryIds.length === 0
      ? {}
      : {
          AND: [
            {
              OR: [
                { categoryId: null },
                { categoryId: { notIn: hiddenCategoryIds } },
              ],
            },
          ],
        };

  cache = { filter, expiresAt: Date.now() + CACHE_TTL_MS };
  return filter;
}

# Admin Performance Optimization — Design Spec

**Date:** 2026-05-15  
**Status:** Approved  
**Scope:** Surgical fixes for hangs on list and detail pages experienced by admin users

---

## Problem

Admin users report hangs on information pages — primarily list pages (Mobile Users, Transactions, Wallet KYC) and detail pages. Root cause analysis found five compounding issues:

1. **N+1 query explosion on list pages** — The `MobileUser` GraphQL type has 5 field resolvers that each fire a separate DB query per row. A 50-row list fires 255+ DB queries.
2. **Per-request DB overhead in GraphQL context** — Every GraphQL request fires 3 DB calls before any resolver executes: one `adminWebUser.findUnique` + two `SELECT set_config(...)` for RLS.
3. **Over-fetching in Prisma queries** — Resolvers use `include:` (loads full relation trees) where only specific fields are needed.
4. **Unnecessary network round-trips from Apollo** — Seven list pages override the Apollo default with `fetchPolicy: "network-only"`, bypassing the client cache entirely on every mount.
5. **Synchronous `console.log` in hot paths** — 64 debug log calls in request-critical code paths block the Node.js event loop under load.

---

## Approach

Surgical fixes targeting root causes. No caching layers that introduce stale data risk. No new dependencies.

---

## Section 1 — DataLoader Expansion

**File:** `lib/graphql/dataloaders/index.ts`

Add 5 new batch loaders to the existing `GraphQLDataLoaders` interface:

| Loader | Batch key | Replaces |
|---|---|---|
| `profileByUserId` | `mobileUserId` | `MobileUser.profile` field resolver |
| `accountsByUserId` | `mobileUserId` | `MobileUser.accounts` field resolver |
| `primaryAccountByUserId` | `mobileUserId` | `MobileUser.primaryAccount` field resolver |
| `walletTierById` | `walletTierId` | `MobileUser.walletTier` field resolver |
| `adminUserById` | `adminWebUserId` | `MobileUser.onboardedByAdmin` field resolver |

Two loader shapes are needed:

**Single-result loaders** (`DataLoader<number, T | null>`) — for one-to-one relations:
- `profileByUserId`, `walletTierById`, `primaryAccountByUserId`, `adminUserById`
- Batch function: `findMany` where `id IN keys`, map each key to first matching result or `null`

**Array-result loader** (`DataLoader<number, T[]>`) — for one-to-many relations:
- `accountsByUserId`
- Batch function: `findMany` where `mobileUserId IN keys`, group results by key, map each key to its array (or `[]` for misses)

All loaders:
1. Receive an array of keys collected in one event-loop tick
2. Fire exactly one `prisma.findMany`
3. Map results back to the original key order

**File:** `lib/graphql/schema/resolvers/mobileUser.ts`

Replace the 5 field resolver bodies:

```ts
// Before — fires 1 query per row
MobileUser: {
  async profile(parent: any) {
    return prisma.mobileUserProfile.findFirst({
      where: { mobileUserId: parent.id }
    })
  }
}

// After — batched, 1 query for all rows
MobileUser: {
  async profile(parent: any, _args: any, context: GraphQLContext) {
    return context.loaders.profileByUserId.load(parent.id)
  }
}
```

**Impact:** 50-user list page: 255 DB queries → 6.

---

## Section 2 — Admin Context Caching + RLS Batching

### 2a — Admin User Cache

**File:** `lib/graphql/context.ts`

Add a module-level `Map` cache for admin user lookups, keyed by JWT token hash, with a 30-second TTL.

```
Map<tokenHash, { adminUser: AdminWebUser, expiresAt: number }>
```

On each request:
- Hash the token (already done for `tokenHash` in session lookup)
- Check cache: if hit and not expired, skip `prisma.adminWebUser.findUnique`
- On miss: fetch, store with `expiresAt = Date.now() + 30_000`, continue
- Evict stale entries lazily on each cache write (keep Map bounded)

Trade-off: deactivated admin retains access for at most 30 seconds. Acceptable for an internal admin panel; document this in code.

### 2b — RLS Batching

**File:** `lib/db/rls.ts`

Combine the two `$executeRaw` calls in `setRLSContext` into one:

```ts
// Before — 2 round-trips
await prisma.$executeRaw`SELECT set_config('app.current_user_id', ${id}, false)`
await prisma.$executeRaw`SELECT set_config('app.current_user_role_id', ${role}, false)`

// After — 1 round-trip
await prisma.$executeRaw`
  SELECT
    set_config('app.current_user_id', ${id}, false),
    set_config('app.current_user_role_id', ${role}, false)
`
```

**Impact:** Per-request overhead drops from 3 DB calls to 0 (cache hit) or 2 (first request in 30s window).

---

## Section 3 — Prisma `select` Optimization

**Files:** `lib/graphql/schema/resolvers/mobileUser.ts`, `lib/graphql/schema/resolvers/mobileUserAccount.ts`, and the 5 new DataLoader batch functions.

Replace `include:` with `select:` on all list-path queries. Select only the columns the resolver maps to GraphQL fields.

```ts
// Before
prisma.mobileUserAccount.findMany({
  where: { mobileUserId: userId },
  include: { mobileUser: { include: { profile: true } } }
})

// After
prisma.mobileUserAccount.findMany({
  where: { mobileUserId: userId },
  select: {
    id: true, accountNumber: true, accountName: true,
    accountType: true, currency: true, isPrimary: true,
    isActive: true, balance: true, workingBalance: true,
    frozen: true, isHidden: true, context: true,
  }
})
```

Scope: apply to the 5 DataLoader batch functions and the top-level `mobileUsers` and `mobileUserAccounts` query resolvers. Do not change mutation resolvers — they need full models for validation logic.

**Impact:** Reduces bytes transferred from Postgres and columns scanned on wide tables.

---

## Section 4 — Console.log Removal

Remove all debug/info `console.log` calls from request-critical paths. Keep `console.error` calls that signal genuine failures.

| File | Calls to remove | Keep |
|---|---|---|
| `lib/graphql/context.ts` | All 6 info/debug logs | None |
| `app/api/graphql/route.ts` | 1 per-request log | None |
| `lib/graphql/client/apollo-client.ts` | 10 SSE subscription logs | None |
| `lib/graphql/schema/resolvers/*.ts` | ~44 debug/info logs | `console.error` on actual errors |

Rule: if the log exists to trace request flow during development, remove it. If it fires only on an error branch with a caught exception, keep it.

**Impact:** Unblocks the Node.js event loop under concurrent load. `console.log` is synchronous I/O in Node — under high concurrency it serializes writes and stalls subsequent requests.

---

## Section 5 — Apollo Client Fetch Policy Corrections

**Files:** 7 page components

Remove `fetchPolicy: "network-only"` overrides on pages that do not require strictly fresh data on every mount. Replace with `cache-and-network` (explicit) or remove the override entirely to inherit the already-correct client default.

| Page | Change |
|---|---|
| `mobile-banking/registration-requests/page.tsx` | Remove override |
| `wallet/kyc/page.tsx` | Remove override |
| `customer-care/faqs/page.tsx` | Remove override |
| `customer-care/privacy-policy/page.tsx` | Remove override |
| `customer-care/branch-locations/page.tsx` | Remove override |
| `customer-care/terms-and-conditions/page.tsx` | Remove override |
| `mobile-banking/cardless-withdrawals/page.tsx` | Remove override |

**Keep `network-only` on:** `administration/approvals` — live operational state that must not show stale approval queues.

**Impact:** Page navigations render instantly from Apollo cache; background refresh happens silently. Eliminates redundant server round-trips on every page mount.

---

## Data Flow After Changes

```
Admin navigates to Mobile Users list
  → Apollo checks InMemoryCache (cache-and-network)
  → Returns cached rows instantly (0ms perceived latency on revisit)
  → Fires background GraphQL POST to /api/graphql

GraphQL POST arrives
  → Context: token hash checked in Map cache → skip DB lookup (cache hit)
  → RLS: 1 SQL call (batched set_config)
  → Resolver: mobileUsers query → 1 prisma.findMany (select: only needed columns)
  → Field resolvers: DataLoader.load() called per row, batched into:
      1x profileByUserId batch query
      1x accountsByUserId batch query
      1x walletTierById batch query
  → Total DB calls: ~5 (vs 255 before)
  → Response assembled, returned, Apollo cache updated
```

---

## Error Handling

- **DataLoader null returns:** All loaders return `null` for missing keys. Field resolvers must handle `null` gracefully — existing resolvers already do for most fields; verify `walletTier` and `onboardedByAdmin` return `null` without throwing.
- **Admin cache stale entry:** If an admin is deactivated mid-session, they retain access for ≤30s. On next cache miss the DB lookup will find `isActive: false` and return unauthenticated context.
- **RLS batching:** If the combined `set_config` query fails, the existing `try/catch` in `setRLSContext` handles it identically to the current two-call version.

---

## Testing

### Unit tests (Vitest)

1. **DataLoader batch functions**
   - Given N keys, assert `prisma.findMany` is called exactly once
   - Assert results are mapped back in correct key order
   - Assert `null` returned for missing keys

2. **Admin context cache**
   - First call: assert `prisma.adminWebUser.findUnique` is called
   - Second call within TTL: assert `findUnique` is NOT called
   - Call after TTL expires: assert `findUnique` is called again

3. **RLS batching**
   - Assert `prisma.$executeRaw` is called exactly once (not twice) in `setRLSContext`

### Manual verification

- Enable `log: ["query"]` on Prisma in dev; load Mobile Users list; count queries before/after. Target: ≤10 queries.
- Load a list page twice in the browser; second load should render instantly from Apollo cache (Network tab shows response served from cache before background request completes).

### Rollback signal

If after deployment a list page shows data that never updates: the Apollo cache policy change is the cause — re-add `network-only` to that specific page and investigate. Admin context cache TTL can be reduced from 30s to 5s if deactivation latency is a concern.

---

## Files Changed

| File | Type of change |
|---|---|
| `lib/graphql/dataloaders/index.ts` | Add 5 batch loaders |
| `lib/graphql/schema/resolvers/mobileUser.ts` | Use loaders in field resolvers; select optimization |
| `lib/graphql/schema/resolvers/mobileUserAccount.ts` | select optimization |
| `lib/graphql/context.ts` | Admin cache + remove console.log |
| `lib/db/rls.ts` | Batch set_config calls |
| `app/api/graphql/route.ts` | Remove per-request log |
| `lib/graphql/client/apollo-client.ts` | Remove SSE debug logs |
| `lib/graphql/schema/resolvers/*.ts` | Remove debug console.log |
| 7 list page components | Remove network-only overrides |

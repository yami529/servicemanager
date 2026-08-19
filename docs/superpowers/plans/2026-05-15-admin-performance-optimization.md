# Admin Performance Optimization Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Eliminate admin list/detail page hangs by fixing N+1 GraphQL queries, reducing per-request DB overhead, removing hot-path logging, and fixing Apollo cache bypass.

**Architecture:** Five coordinated changes with no new dependencies: expand DataLoader coverage so MobileUser field resolvers batch instead of N+1; cache admin user DB lookup per-request with 30s TTL; batch two RLS `set_config` calls into one; replace `include:` with `select:` on list-path Prisma queries; remove debug `console.log` from hot paths and drop `network-only` Apollo overrides on seven pages.

**Tech Stack:** TypeScript, Next.js 16, graphql-yoga, Apollo Client 3, DataLoader 2, Prisma 7, Vitest 4, `vi.mock` for unit tests

**Spec:** `docs/superpowers/specs/2026-05-15-admin-performance-optimization-design.md`

---

## File Map

| File | What changes |
|---|---|
| `lib/graphql/dataloaders/index.ts` | Add 5 new batch loaders; expand `GraphQLDataLoaders` interface |
| `lib/graphql/schema/resolvers/mobileUser.ts` | Wire loaders into 5 field resolvers; add `select:` to `mobileUsers` query |
| `lib/graphql/context.ts` | Add 30s admin user Map cache; remove 6 debug `console.log` calls |
| `lib/db/rls.ts` | Combine two `$executeRaw` into one |
| `app/api/graphql/route.ts` | Remove 1 per-request `console.log` |
| `lib/graphql/client/apollo-client.ts` | Remove 10 SSE subscription debug logs |
| `lib/graphql/schema/resolvers/*.ts` | Remove debug `console.log` calls (keep `console.error` on error branches) |
| 7 page components (listed in Task 9) | Remove `fetchPolicy: "network-only"` overrides |
| `__tests__/lib/graphql/dataloaders.test.ts` | New: DataLoader batch tests |
| `__tests__/lib/graphql/context-cache.test.ts` | New: admin context cache tests |
| `__tests__/lib/db/rls.test.ts` | New: RLS batching test |

---

## Task 1: Single-Result DataLoaders — profile, primaryAccount, adminUser

**Files:**
- Modify: `lib/graphql/dataloaders/index.ts`
- Create: `__tests__/lib/graphql/dataloaders.test.ts`

- [ ] **Step 1: Create the test file**

```ts
// __tests__/lib/graphql/dataloaders.test.ts
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/db/prisma', () => ({
  prisma: {
    mobileUserProfile: { findMany: vi.fn() },
    mobileUserAccount: { findMany: vi.fn() },
    mobileUserKYC: { findMany: vi.fn() },
    adminWebUser: { findMany: vi.fn() },
  },
}))

import { createDataLoaders } from '@/lib/graphql/dataloaders'
import { prisma } from '@/lib/db/prisma'

describe('profileByUserId', () => {
  beforeEach(() => vi.clearAllMocks())

  it('batches two loads into one DB call', async () => {
    vi.mocked(prisma.mobileUserProfile.findMany).mockResolvedValue([
      { id: 1, mobileUserId: 10, firstName: 'Alice' } as any,
      { id: 2, mobileUserId: 20, firstName: 'Bob' } as any,
    ])
    const loaders = createDataLoaders()
    const [p1, p2] = await Promise.all([
      loaders.profileByUserId.load(10),
      loaders.profileByUserId.load(20),
    ])
    expect(prisma.mobileUserProfile.findMany).toHaveBeenCalledTimes(1)
    expect(p1).toMatchObject({ mobileUserId: 10 })
    expect(p2).toMatchObject({ mobileUserId: 20 })
  })

  it('returns null for missing key', async () => {
    vi.mocked(prisma.mobileUserProfile.findMany).mockResolvedValue([])
    const loaders = createDataLoaders()
    expect(await loaders.profileByUserId.load(999)).toBeNull()
  })
})

describe('primaryAccountByUserId', () => {
  beforeEach(() => vi.clearAllMocks())

  it('batches two loads into one DB call', async () => {
    vi.mocked(prisma.mobileUserAccount.findMany).mockResolvedValue([
      { id: 1, mobileUserId: 10, isPrimary: true, isActive: true } as any,
      { id: 2, mobileUserId: 20, isPrimary: true, isActive: true } as any,
    ])
    const loaders = createDataLoaders()
    const [a1, a2] = await Promise.all([
      loaders.primaryAccountByUserId.load(10),
      loaders.primaryAccountByUserId.load(20),
    ])
    expect(prisma.mobileUserAccount.findMany).toHaveBeenCalledTimes(1)
    expect(a1).toMatchObject({ mobileUserId: 10 })
    expect(a2).toMatchObject({ mobileUserId: 20 })
  })

  it('returns null when no primary account exists', async () => {
    vi.mocked(prisma.mobileUserAccount.findMany).mockResolvedValue([])
    const loaders = createDataLoaders()
    expect(await loaders.primaryAccountByUserId.load(10)).toBeNull()
  })
})

describe('adminUserById', () => {
  beforeEach(() => vi.clearAllMocks())

  it('batches two loads into one DB call', async () => {
    vi.mocked(prisma.adminWebUser.findMany).mockResolvedValue([
      { id: 5, name: 'Admin A' } as any,
      { id: 6, name: 'Admin B' } as any,
    ])
    const loaders = createDataLoaders()
    const [a1, a2] = await Promise.all([
      loaders.adminUserById.load(5),
      loaders.adminUserById.load(6),
    ])
    expect(prisma.adminWebUser.findMany).toHaveBeenCalledTimes(1)
    expect(a1).toMatchObject({ id: 5 })
    expect(a2).toMatchObject({ id: 6 })
  })

  it('returns null for missing key', async () => {
    vi.mocked(prisma.adminWebUser.findMany).mockResolvedValue([])
    const loaders = createDataLoaders()
    expect(await loaders.adminUserById.load(999)).toBeNull()
  })
})
```

- [ ] **Step 2: Run tests — expect FAIL (loaders don't exist yet)**

```bash
cd /subsystem/home/jimmykamanga/Documents/Play/service_manager/admin
npx vitest run __tests__/lib/graphql/dataloaders.test.ts
```

Expected: failures about `loaders.profileByUserId`, `loaders.primaryAccountByUserId`, `loaders.adminUserById` being undefined.

- [ ] **Step 3: Add the three single-result loaders to `lib/graphql/dataloaders/index.ts`**

Replace the entire file with:

```ts
import DataLoader from 'dataloader';
import { prisma } from '@/lib/db/prisma';
import {
  MobileUserAccount,
  MobileUserProfile,
  AdminWebUser,
  MobileUserKYC,
  WalletTier,
} from '@prisma/client';

export interface GraphQLDataLoaders {
  // Existing
  accountByNumber: DataLoader<string, MobileUserAccount | null>;
  // New single-result loaders
  profileByUserId: DataLoader<number, MobileUserProfile | null>;
  primaryAccountByUserId: DataLoader<number, MobileUserAccount | null>;
  adminUserById: DataLoader<number, AdminWebUser | null>;
  // New array-result loader (Task 2)
  accountsByUserId: DataLoader<number, MobileUserAccount[]>;
  // New KYC+walletTier loader (Task 2)
  kycWithWalletTierByUserId: DataLoader<number, (MobileUserKYC & { walletTier: WalletTier | null }) | null>;
}

export function createDataLoaders(): GraphQLDataLoaders {
  return {
    // ── Existing ──────────────────────────────────────────────────────────────
    accountByNumber: new DataLoader<string, MobileUserAccount | null>(
      async (accountNumbers: readonly string[]) => {
        const accounts = await prisma.mobileUserAccount.findMany({
          where: { accountNumber: { in: [...accountNumbers] } },
          include: { mobileUser: { include: { profile: true } } },
        });
        return accountNumbers.map(num =>
          accounts.find((a: any) => a.accountNumber === num) ?? null
        );
      }
    ),

    // ── profileByUserId ───────────────────────────────────────────────────────
    profileByUserId: new DataLoader<number, MobileUserProfile | null>(
      async (userIds: readonly number[]) => {
        const profiles = await prisma.mobileUserProfile.findMany({
          where: { mobileUserId: { in: [...userIds] } },
        });
        return userIds.map(id =>
          profiles.find((p: any) => p.mobileUserId === id) ?? null
        );
      }
    ),

    // ── primaryAccountByUserId ───────────────────────────────────────────────
    primaryAccountByUserId: new DataLoader<number, MobileUserAccount | null>(
      async (userIds: readonly number[]) => {
        const accounts = await prisma.mobileUserAccount.findMany({
          where: {
            mobileUserId: { in: [...userIds] },
            isPrimary: true,
            isActive: true,
          },
        });
        return userIds.map(id =>
          accounts.find((a: any) => a.mobileUserId === id) ?? null
        );
      }
    ),

    // ── adminUserById ─────────────────────────────────────────────────────────
    adminUserById: new DataLoader<number, AdminWebUser | null>(
      async (adminIds: readonly number[]) => {
        const admins = await prisma.adminWebUser.findMany({
          where: { id: { in: [...adminIds] } },
        });
        return adminIds.map(id =>
          admins.find((a: any) => a.id === id) ?? null
        );
      }
    ),

    // ── accountsByUserId (array-result) ──────────────────────────────────────
    accountsByUserId: new DataLoader<number, MobileUserAccount[]>(
      async (userIds: readonly number[]) => {
        const accounts = await prisma.mobileUserAccount.findMany({
          where: { mobileUserId: { in: [...userIds] } },
          orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
        });
        return userIds.map(id =>
          accounts.filter((a: any) => a.mobileUserId === id)
        );
      }
    ),

    // ── kycWithWalletTierByUserId ─────────────────────────────────────────────
    kycWithWalletTierByUserId: new DataLoader<
      number,
      (MobileUserKYC & { walletTier: WalletTier | null }) | null
    >(
      async (userIds: readonly number[]) => {
        const kycRecords = await prisma.mobileUserKYC.findMany({
          where: { mobileUserId: { in: [...userIds] } },
          include: { walletTier: true },
        });
        return userIds.map(id =>
          (kycRecords.find((k: any) => k.mobileUserId === id) as any) ?? null
        );
      }
    ),
  };
}
```

- [ ] **Step 4: Run tests — expect PASS**

```bash
npx vitest run __tests__/lib/graphql/dataloaders.test.ts
```

Expected: all 6 tests pass.

- [ ] **Step 5: Commit**

```bash
git add lib/graphql/dataloaders/index.ts __tests__/lib/graphql/dataloaders.test.ts
git commit -m "feat(perf): add single-result DataLoaders for profile, primaryAccount, adminUser"
```

---

## Task 2: Array-Result and KYC DataLoader Tests

**Files:**
- Modify: `__tests__/lib/graphql/dataloaders.test.ts`

The loaders were already written in Task 1. This task adds their tests.

- [ ] **Step 1: Append tests for `accountsByUserId` and `kycWithWalletTierByUserId`**

Add to the bottom of `__tests__/lib/graphql/dataloaders.test.ts`:

```ts
describe('accountsByUserId', () => {
  beforeEach(() => vi.clearAllMocks())

  it('batches two loads and returns arrays grouped by userId', async () => {
    vi.mocked(prisma.mobileUserAccount.findMany).mockResolvedValue([
      { id: 1, mobileUserId: 10 } as any,
      { id: 2, mobileUserId: 10 } as any,
      { id: 3, mobileUserId: 20 } as any,
    ])
    const loaders = createDataLoaders()
    const [accs10, accs20] = await Promise.all([
      loaders.accountsByUserId.load(10),
      loaders.accountsByUserId.load(20),
    ])
    expect(prisma.mobileUserAccount.findMany).toHaveBeenCalledTimes(1)
    expect(accs10).toHaveLength(2)
    expect(accs20).toHaveLength(1)
  })

  it('returns empty array for userId with no accounts', async () => {
    vi.mocked(prisma.mobileUserAccount.findMany).mockResolvedValue([])
    const loaders = createDataLoaders()
    expect(await loaders.accountsByUserId.load(999)).toEqual([])
  })
})

describe('kycWithWalletTierByUserId', () => {
  beforeEach(() => vi.clearAllMocks())

  it('batches two loads into one DB call', async () => {
    vi.mocked(prisma.mobileUserKYC.findMany).mockResolvedValue([
      { id: 1, mobileUserId: 10, walletTier: { id: 1, name: 'Basic' } } as any,
      { id: 2, mobileUserId: 20, walletTier: null } as any,
    ])
    const loaders = createDataLoaders()
    const [k10, k20] = await Promise.all([
      loaders.kycWithWalletTierByUserId.load(10),
      loaders.kycWithWalletTierByUserId.load(20),
    ])
    expect(prisma.mobileUserKYC.findMany).toHaveBeenCalledTimes(1)
    expect(k10?.walletTier?.name).toBe('Basic')
    expect(k20?.walletTier).toBeNull()
  })

  it('returns null when no KYC record exists', async () => {
    vi.mocked(prisma.mobileUserKYC.findMany).mockResolvedValue([])
    const loaders = createDataLoaders()
    expect(await loaders.kycWithWalletTierByUserId.load(999)).toBeNull()
  })
})
```

- [ ] **Step 2: Run all DataLoader tests — expect PASS**

```bash
npx vitest run __tests__/lib/graphql/dataloaders.test.ts
```

Expected: all 10 tests pass.

- [ ] **Step 3: Commit**

```bash
git add __tests__/lib/graphql/dataloaders.test.ts
git commit -m "test(perf): add tests for accountsByUserId and kycWithWalletTierByUserId loaders"
```

---

## Task 3: Wire DataLoaders into MobileUser Field Resolvers

**Files:**
- Modify: `lib/graphql/schema/resolvers/mobileUser.ts`

Replace the 5 field resolver bodies and add `context` parameter. The field resolver signatures need `context: GraphQLContext` as third argument to access `context.loaders`.

- [ ] **Step 1: Update the `accounts` field resolver (line ~75)**

Find this block:
```ts
async accounts(parent: any) {
  const accounts = await prisma.mobileUserAccount.findMany({
    where: { mobileUserId: parent.id },
    orderBy: [
      { isPrimary: 'desc' },
      { createdAt: 'asc' }
    ]
  });

  return accounts.map((account: any) => ({
    id: account.id.toString(),
    ...
  }));
},
```

Replace with:
```ts
async accounts(parent: any, _args: any, context: GraphQLContext) {
  const accounts = await context.loaders.accountsByUserId.load(parent.id);

  return accounts.map((account: any) => ({
    id: account.id.toString(),
    accountNumber: account.accountNumber,
    accountName: account.accountName,
    accountType: account.accountType,
    currency: account.currency,
    categoryId: account.categoryId,
    categoryName: account.categoryName,
    accountStatus: account.accountStatus,
    holderName: account.holderName,
    nickName: account.nickName,
    balance: account.balance?.toString() || null,
    workingBalance: account.workingBalance?.toString() || null,
    frozen: account.frozen ?? false,
    isHidden: account.isHidden ?? false,
    isPrimary: account.isPrimary ?? false,
    isActive: account.isActive ?? false,
    mobileUserId: account.mobileUserId.toString(),
    createdAt: account.createdAt.toISOString(),
    updatedAt: account.updatedAt.toISOString(),
  }));
},
```

- [ ] **Step 2: Update the `primaryAccount` field resolver (line ~108)**

Replace:
```ts
async primaryAccount(parent: any) {
  const account = await prisma.mobileUserAccount.findFirst({
    where: {
      mobileUserId: parent.id,
      isPrimary: true,
      isActive: true
    }
  });
```

With:
```ts
async primaryAccount(parent: any, _args: any, context: GraphQLContext) {
  const account = await context.loaders.primaryAccountByUserId.load(parent.id);
```

Leave the rest of the resolver body (the null check and mapping) unchanged.

- [ ] **Step 3: Update the `profile` field resolver (line ~143)**

Replace:
```ts
async profile(parent: any) {
  const profile = await prisma.mobileUserProfile.findUnique({
    where: { mobileUserId: parent.id }
  });
```

With:
```ts
async profile(parent: any, _args: any, context: GraphQLContext) {
  const profile = await context.loaders.profileByUserId.load(parent.id);
```

Leave the rest of the resolver body (the null check and mapping) unchanged.

- [ ] **Step 4: Update the `walletTier` field resolver (line ~167)**

Replace:
```ts
async walletTier(parent: any) {
  if (parent.context !== 'WALLET') return null;

  const kyc = await prisma.mobileUserKYC.findUnique({
    where: { mobileUserId: parent.id },
    include: { walletTier: true }
  });
```

With:
```ts
async walletTier(parent: any, _args: any, context: GraphQLContext) {
  if (parent.context !== 'WALLET') return null;

  const kyc = await context.loaders.kycWithWalletTierByUserId.load(parent.id);
```

Leave the rest of the resolver body (the null check and mapping) unchanged.

- [ ] **Step 5: Update the `onboardedByAdmin` field resolver (line ~196)**

Replace:
```ts
async onboardedByAdmin(parent: any) {
  if (!parent.onboardedBy) return null;
  const admin = await prisma.adminWebUser.findUnique({
    where: { id: parent.onboardedBy }
  });
```

With:
```ts
async onboardedByAdmin(parent: any, _args: any, context: GraphQLContext) {
  if (!parent.onboardedBy) return null;
  const admin = await context.loaders.adminUserById.load(parent.onboardedBy);
```

Leave the rest of the resolver body (the null check and mapping) unchanged.

- [ ] **Step 6: Verify `GraphQLContext` is imported at the top of the file**

Check the imports at the top of `lib/graphql/schema/resolvers/mobileUser.ts`. If `GraphQLContext` is not imported, add:

```ts
import type { GraphQLContext } from '@/lib/graphql/context';
```

- [ ] **Step 7: Run the full test suite**

```bash
npx vitest run
```

Expected: all existing tests pass; no new failures.

- [ ] **Step 8: Commit**

```bash
git add lib/graphql/schema/resolvers/mobileUser.ts
git commit -m "feat(perf): wire DataLoaders into MobileUser field resolvers — eliminates N+1"
```

---

## Task 4: Admin Context Cache

**Files:**
- Modify: `lib/graphql/context.ts`
- Create: `__tests__/lib/graphql/context-cache.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// __tests__/lib/graphql/context-cache.test.ts
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('@/lib/db/prisma', () => ({
  prisma: {
    adminWebUser: { findUnique: vi.fn() },
    deviceSession: { findUnique: vi.fn(), update: vi.fn() },
  },
}))

vi.mock('@/lib/db/rls', () => ({
  setRLSContext: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/lib/graphql/dataloaders', () => ({
  createDataLoaders: vi.fn().mockReturnValue({}),
}))

vi.mock('@/lib/auth/jwt', () => ({
  extractTokenFromHeader: vi.fn(),
  verifyToken: vi.fn(),
}))

import { createGraphQLContext } from '@/lib/graphql/context'
import { prisma } from '@/lib/db/prisma'
import { verifyToken } from '@/lib/auth/jwt'

const mockAdminUser = {
  id: 1,
  email: 'admin@test.com',
  isActive: true,
  roleId: 2,
  name: 'Test Admin',
}

function makeFakeRequest(token: string) {
  return {
    headers: {
      get: (name: string) => (name === 'cookie' ? `admin_token=${token}` : null),
    },
    cookies: { get: (name: string) => (name === 'admin_token' ? { value: token } : undefined) },
  }
}

describe('admin context cache', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(verifyToken).mockReturnValue({
      userId: 1,
      context: 'ADMIN_WEB',
    } as any)
    vi.mocked(prisma.adminWebUser.findUnique).mockResolvedValue(mockAdminUser as any)
  })

  it('calls findUnique on first request', async () => {
    await createGraphQLContext({ req: makeFakeRequest('token-a') })
    expect(prisma.adminWebUser.findUnique).toHaveBeenCalledTimes(1)
  })

  it('does NOT call findUnique on second request with same token within TTL', async () => {
    await createGraphQLContext({ req: makeFakeRequest('token-b') })
    await createGraphQLContext({ req: makeFakeRequest('token-b') })
    expect(prisma.adminWebUser.findUnique).toHaveBeenCalledTimes(1)
  })

  it('calls findUnique again after TTL expires', async () => {
    vi.useFakeTimers()
    await createGraphQLContext({ req: makeFakeRequest('token-c') })
    vi.advanceTimersByTime(31_000) // past 30s TTL
    await createGraphQLContext({ req: makeFakeRequest('token-c') })
    expect(prisma.adminWebUser.findUnique).toHaveBeenCalledTimes(2)
    vi.useRealTimers()
  })
})
```

- [ ] **Step 2: Run test — expect FAIL**

```bash
npx vitest run __tests__/lib/graphql/context-cache.test.ts
```

Expected: second test fails because `findUnique` is called twice (no cache yet).

- [ ] **Step 3: Add the cache to `lib/graphql/context.ts`**

At the top of `lib/graphql/context.ts`, after the imports, add:

```ts
// Admin user cache: avoids a DB lookup on every GraphQL request.
// TTL is 30s — a deactivated admin may retain access for at most 30s.
const ADMIN_CACHE_TTL_MS = 30_000;
const adminUserCache = new Map<string, { adminUser: AdminWebUser; expiresAt: number }>();
```

Then inside `createGraphQLContext`, find the block that handles admin tokens:

```ts
if (decoded.context === AuditUserType.ADMIN || decoded.context === "ADMIN_WEB") {
  const adminUser = await prisma.adminWebUser.findUnique({
    where: { id: decoded.userId },
  });

  if (!adminUser || !adminUser.isActive) {
    return { loaders };
  }

  await setRLSContext(adminUser.id, adminUser.roleId);
  ...
}
```

Replace with:

```ts
if (decoded.context === AuditUserType.ADMIN || decoded.context === "ADMIN_WEB") {
  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
  const now = Date.now();

  // Evict stale entry if present
  const cached = adminUserCache.get(tokenHash);
  let adminUser: AdminWebUser | null = null;

  if (cached && cached.expiresAt > now) {
    adminUser = cached.adminUser;
  } else {
    adminUser = await prisma.adminWebUser.findUnique({
      where: { id: decoded.userId },
    });
    if (adminUser && adminUser.isActive) {
      // Evict one old entry per write to keep the Map bounded
      if (adminUserCache.size > 500) {
        const firstKey = adminUserCache.keys().next().value;
        if (firstKey) adminUserCache.delete(firstKey);
      }
      adminUserCache.set(tokenHash, { adminUser, expiresAt: now + ADMIN_CACHE_TTL_MS });
    }
  }

  if (!adminUser || !adminUser.isActive) {
    return { loaders };
  }

  await setRLSContext(adminUser.id, adminUser.roleId);
  ...
}
```

- [ ] **Step 4: Run tests — expect PASS**

```bash
npx vitest run __tests__/lib/graphql/context-cache.test.ts
```

Expected: all 3 tests pass.

- [ ] **Step 5: Commit**

```bash
git add lib/graphql/context.ts __tests__/lib/graphql/context-cache.test.ts
git commit -m "feat(perf): cache admin user DB lookup in GraphQL context with 30s TTL"
```

---

## Task 5: RLS Batching

**Files:**
- Modify: `lib/db/rls.ts`
- Create: `__tests__/lib/db/rls.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// __tests__/lib/db/rls.test.ts
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/db/prisma', () => ({
  prisma: {
    $executeRaw: vi.fn().mockResolvedValue(1),
  },
}))

import { setRLSContext } from '@/lib/db/rls'
import { prisma } from '@/lib/db/prisma'

describe('setRLSContext', () => {
  beforeEach(() => vi.clearAllMocks())

  it('executes exactly one raw query (not two)', async () => {
    await setRLSContext(7, 3)
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(1)
  })
})
```

- [ ] **Step 2: Run test — expect FAIL**

```bash
npx vitest run __tests__/lib/db/rls.test.ts
```

Expected: `$executeRaw` called twice, assertion fails.

- [ ] **Step 3: Combine the two `$executeRaw` calls in `lib/db/rls.ts`**

Find `setRLSContext`:

```ts
export async function setRLSContext(userId: number, roleId: number | null): Promise<void> {
  try {
    await prisma.$executeRaw`SELECT set_config('app.current_user_id', ${userId.toString()}, false)`;
    await prisma.$executeRaw`SELECT set_config('app.current_user_role_id', ${(roleId ?? '').toString()}, false)`;
  } catch (error) {
    console.error("Failed to set RLS context:", error);
    throw error;
  }
}
```

Replace with:

```ts
export async function setRLSContext(userId: number, roleId: number | null): Promise<void> {
  try {
    await prisma.$executeRaw`
      SELECT
        set_config('app.current_user_id', ${userId.toString()}, false),
        set_config('app.current_user_role_id', ${(roleId ?? '').toString()}, false)
    `;
  } catch (error) {
    console.error("Failed to set RLS context:", error);
    throw error;
  }
}
```

- [ ] **Step 4: Run tests — expect PASS**

```bash
npx vitest run __tests__/lib/db/rls.test.ts
```

Expected: 1 test passes.

- [ ] **Step 5: Commit**

```bash
git add lib/db/rls.ts __tests__/lib/db/rls.test.ts
git commit -m "feat(perf): batch RLS set_config calls into a single DB round-trip"
```

---

## Task 6: Prisma `select` Optimization on `mobileUsers` Query

**Files:**
- Modify: `lib/graphql/schema/resolvers/mobileUser.ts`

The `mobileUsers` query resolver at line ~214 does `prisma.mobileUser.findMany({ where })` with no `select:`, pulling every column. The resolver then maps only 12 fields. Add a `select:` to limit what Postgres sends back.

- [ ] **Step 1: Add `select:` to the `mobileUsers` query resolver**

Find:
```ts
const mobileUsers = await prisma.mobileUser.findMany({ where });
```

Replace with:
```ts
const mobileUsers = await prisma.mobileUser.findMany({
  where,
  select: {
    id: true,
    context: true,
    username: true,
    phoneNumber: true,
    customerNumber: true,
    accountNumber: true,
    isActive: true,
    isBlocked: true,
    blockedAt: true,
    blockedBy: true,
    blockReason: true,
    onboardedBy: true,
    createdAt: true,
    updatedAt: true,
  },
});
```

- [ ] **Step 2: Run the full test suite**

```bash
npx vitest run
```

Expected: all tests pass.

- [ ] **Step 3: Commit**

```bash
git add lib/graphql/schema/resolvers/mobileUser.ts
git commit -m "perf: add select to mobileUsers query to reduce Postgres payload"
```

---

## Task 7: Console.log Removal from Hot Paths

**Files:**
- Modify: `lib/graphql/context.ts`
- Modify: `app/api/graphql/route.ts`
- Modify: `lib/graphql/client/apollo-client.ts`
- Modify: `lib/graphql/schema/resolvers/*.ts` (any with debug logs)

**Rule:** Remove any `console.log` / `console.info` / `console.warn` that traces request flow or subscription events. Keep `console.error` on caught exceptions.

- [ ] **Step 1: Remove 6 debug logs from `lib/graphql/context.ts`**

Delete these exact lines (lines 107, 112, 117, 122, 128, 137):
```ts
console.log("Session not found or inactive");
console.log("Session mismatch");
console.log("Device mismatch");
console.log("User mismatch");
console.log("User account inactive or blocked");
console.log("Session expired due to inactivity");
```

Keep both `console.error` calls that remain in the file.

- [ ] **Step 2: Remove the per-request log from `app/api/graphql/route.ts`**

Delete this line inside `handleGraphQLRequest`:
```ts
console.log(`[GraphQL] ${request.method} request to ${request.url}`);
```

- [ ] **Step 3: Remove SSE subscription debug logs from `lib/graphql/client/apollo-client.ts`**

In the `sseLink` Observable block, delete all `console.log` and `console.info` lines. Keep the `console.error` in the error handler. The cleaned `sseLink` should look like:

```ts
const sseLink = new ApolloLink((operation: Operation) => {
  return new Observable((sink) => {
    const unsubscribe = sseClient.subscribe(
      {
        ...operation,
        query: print(operation.query),
      },
      {
        next: (result) => { sink.next(result as FetchResult); },
        complete: () => { sink.complete(); },
        error: (err) => {
          console.error(`[SSE-Link] Error in: ${operation.operationName}`, err);
          sink.error(err);
        },
      }
    );
    return () => { unsubscribe(); };
  });
});
```

Also remove the `console.warn` for auth redirection (keep the redirect logic, just remove the `console.warn` line before `setTimeout`).

- [ ] **Step 4: Remove debug logs from resolver files**

Run this to find remaining resolver debug logs:
```bash
grep -rn "console\.log\|console\.info" lib/graphql/schema/resolvers/ --include="*.ts"
```

For each file with results: delete lines that log request flow, operation names, or variable values. Keep any `console.error` on caught exceptions. Common patterns to delete:
- `console.log(\`[accountTransactions] Serving WALLET transactions for ${accountNumber} from DB\``)`
- `console.error(\`Failed to fetch transactions for ${accountNumber}:\`, ...)` — **keep** this one
- Any line that logs a method name, query name, or variable value for debugging

- [ ] **Step 5: Run the full test suite**

```bash
npx vitest run
```

Expected: all tests pass.

- [ ] **Step 6: Commit**

```bash
git add lib/graphql/context.ts app/api/graphql/route.ts lib/graphql/client/apollo-client.ts lib/graphql/schema/resolvers/
git commit -m "perf: remove debug console.log from hot request paths"
```

---

## Task 8: Apollo Fetch Policy Corrections

**Files:** 7 page components

Remove `fetchPolicy: "network-only"` from pages that do not require strictly live data. These pages will inherit the client default (`cache-and-network`) which renders from cache immediately while refreshing in the background.

- [ ] **Step 1: Fix `app/(dashboard)/mobile-banking/registration-requests/page.tsx` line 96**

Find:
```ts
fetchPolicy: "network-only",
```
Delete that line (leave the rest of the `useQuery` options intact).

- [ ] **Step 2: Fix `app/(dashboard)/wallet/kyc/page.tsx` line 59**

Find:
```ts
fetchPolicy: "network-only",
```
Delete that line.

- [ ] **Step 3: Fix `app/(dashboard)/(authenticated)/customer-care/faqs/page.tsx` line 86**

Find:
```ts
{ fetchPolicy: "network-only" }
```
If this is the only option in the object, replace the entire options argument with nothing (remove the second argument to `useLazyQuery`/`useQuery` if it becomes empty). Otherwise delete only that key.

- [ ] **Step 4: Fix `app/(dashboard)/(authenticated)/customer-care/privacy-policy/page.tsx` line 83**

Same as Step 3 — delete `{ fetchPolicy: "network-only" }`.

- [ ] **Step 5: Fix `app/(dashboard)/(authenticated)/customer-care/branch-locations/page.tsx` line 88**

Same — delete `{ fetchPolicy: "network-only" }`.

- [ ] **Step 6: Fix `app/(dashboard)/(authenticated)/customer-care/terms-and-conditions/page.tsx` line 84**

Same — delete `{ fetchPolicy: "network-only" }`.

- [ ] **Step 7: Fix `app/(dashboard)/mobile-banking/cardless-withdrawals/page.tsx` line 140**

Find:
```ts
fetchPolicy: "network-only",
```
Delete that line.

- [ ] **Step 8: Run the full test suite**

```bash
npx vitest run
```

Expected: all tests pass.

- [ ] **Step 9: Commit**

```bash
git add \
  "app/(dashboard)/mobile-banking/registration-requests/page.tsx" \
  "app/(dashboard)/wallet/kyc/page.tsx" \
  "app/(dashboard)/(authenticated)/customer-care/faqs/page.tsx" \
  "app/(dashboard)/(authenticated)/customer-care/privacy-policy/page.tsx" \
  "app/(dashboard)/(authenticated)/customer-care/branch-locations/page.tsx" \
  "app/(dashboard)/(authenticated)/customer-care/terms-and-conditions/page.tsx" \
  "app/(dashboard)/mobile-banking/cardless-withdrawals/page.tsx"
git commit -m "perf: remove network-only Apollo overrides — pages now render from cache instantly"
```

---

## Task 9: Manual Verification

No code changes. Confirm the optimizations work end-to-end in a running dev instance.

- [ ] **Step 1: Enable Prisma query logging temporarily**

In `lib/db/prisma.ts`, change:
```ts
log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
```
To:
```ts
log: process.env.NODE_ENV === "development" ? ["query", "error", "warn"] : ["error"],
```

- [ ] **Step 2: Start the dev server**

```bash
docker-compose up -d
npm run dev
```

- [ ] **Step 3: Load the Mobile Users list page and count queries in terminal output**

Navigate to the Mobile Users list in a browser. Count `prisma:query` lines in the terminal.

**Before (baseline from git log):** ~255 queries for 50 users  
**Target after:** ≤10 queries (1 mobileUsers + 1 per loader type + 1 RLS)

- [ ] **Step 4: Verify Apollo cache behavior**

Open browser DevTools → Network tab. Navigate to any of the 7 fixed pages (e.g. KYC list). Navigate away. Navigate back. The second visit should show the page content **before** the GraphQL XHR completes (rendered from cache).

- [ ] **Step 5: Revert the temporary Prisma query logging**

```ts
log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
```

- [ ] **Step 6: Commit the revert**

```bash
git add lib/db/prisma.ts
git commit -m "chore: revert temporary Prisma query logging"
```

---

## Quick Reference

| Symptom after deploy | Likely cause | Fix |
|---|---|---|
| List page shows stale data that never refreshes | Apollo cache policy change on that page | Re-add `fetchPolicy: "network-only"` to that specific page |
| Deactivated admin still logged in > 30s | Context cache TTL | Reduce `ADMIN_CACHE_TTL_MS` to `5_000` in `lib/graphql/context.ts` |
| TypeScript error on loader in field resolver | `GraphQLContext` not imported | Add `import type { GraphQLContext } from '@/lib/graphql/context'` |
| DataLoader returns wrong user's data | DataLoader shared across requests | Verify `createDataLoaders()` is called inside `createGraphQLContext`, not at module level |

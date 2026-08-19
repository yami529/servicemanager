# Server-Side Pagination Standardisation — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace client-side pagination with server-driven pagination on every DataTable page that loads unbounded rows, following the pattern already established by `registration-requests`, `cardless-withdrawals`, and `wallet/kyc`.

**Architecture:** Each migration is a three-layer change — GraphQL typedef (add args + result type), resolver (add `page`/`pageSize`/`search`, use `Promise.all([findMany, count])`), page component (swap flat array query for paginated query and wire `useServerTable` → `DataTable`). The shared `Pagination` type in `core.ts` is reused everywhere. No changes to `DataTable` or `useServerTable`.

**Tech Stack:** Next.js 14, Apollo Client, GraphQL (SDL), Prisma (PostgreSQL), Vitest + Testing Library

---

## Reference implementation to read before starting

Before writing any code, read these three files to understand the working pattern:

- `hooks/use-server-table.ts` — hook that owns `{page, pageSize, search}` state + 300ms debounce
- `app/(dashboard)/mobile-banking/registration-requests/page.tsx` — frontend wiring reference
- `lib/graphql/schema/resolvers/registration.ts:26-90` — resolver pattern reference (the `registrationRequests` query)
- `lib/graphql/schema/typeDefs/core.ts:125-130` — the shared `Pagination` type (do not redefine it)

Run tests at any point with:
```bash
npx vitest run
```

---

## File Map

| File | Change |
|---|---|
| `lib/graphql/schema/typeDefs/admin.ts` | Add `AdminUsersResult` type; change `adminWebUsers` return type |
| `lib/graphql/schema/resolvers/adminWebUser.ts` | Add pagination args to `adminWebUsers` query |
| `app/(dashboard)/admin-users/page.tsx` | Wire `useServerTable` + paginated query |
| `lib/graphql/schema/typeDefs/mobileUser.ts` | Add `MobileUsersResult` type; change `mobileUsers` return type; update `loginAttempts` signature; add `LoginAttemptsPageResult` |
| `lib/graphql/schema/resolvers/mobileUser.ts` | Add pagination to `mobileUsers` |
| `app/(dashboard)/mobile-users/page.tsx` | Wire `useServerTable` + paginated query |
| `lib/graphql/schema/resolvers/loginAttempt.ts` | Normalise `offset`/`limit` → `page`/`pageSize`; return `{ data, pagination }` |
| `app/(dashboard)/system/login-attempts/page.tsx` | Wire `useServerTable` + paginated query |
| `lib/graphql/schema/resolvers/auditLog.ts` | Normalise `offset`/`limit` → `page`/`pageSize`; return `{ data, pagination }` |
| `lib/graphql/schema/typeDefs/audit.ts` | Add `AuditLogsPageResult` type; update `auditLogs` signature |
| `app/(dashboard)/system/audit-logs/page.tsx` | Wire `useServerTable` + paginated query |
| `app/(dashboard)/mobile-banking/checkbook-requests/page.tsx` | Wire `useServerTable` — resolver already paginates |
| `lib/graphql/schema/resolvers/accountCategory.ts` | Add pagination; batch `categoryName` enrichment |
| `lib/graphql/schema/typeDefs/admin.ts` | Add `AccountCategoriesResult` type; change `accountCategories` return type |
| `app/(dashboard)/mobile-banking/account-categories/page.tsx` | Wire `useServerTable` + paginated query |
| `lib/graphql/schema/resolvers/scheduledPayment.ts` | Expose existing admin `scheduledPayments` with standard `Pagination` shape |
| `lib/graphql/schema/typeDefs/scheduledPayment.ts` | Add `AdminScheduledPaymentsResult`; update admin query |
| `app/(dashboard)/mobile-banking/scheduled-payments/page.tsx` | Wire `useServerTable` + paginated query |
| `lib/graphql/schema/resolvers/approvals.ts` | Normalise `approvalRequests` from `offset`/`limit` → `page`/`pageSize`; return `{ data, pagination }` |
| `lib/graphql/schema/typeDefs/approvals.ts` | Update `approvalRequests` signature + result type |
| `app/(dashboard)/administration/approvals/page.tsx` | Wire `useServerTable` to the "All Pending" tab only |
| `__tests__/lib/graphql/resolvers/` | New resolver unit tests for each paginated query |

> **Accounts + Transactions pages:** Both `mobile-banking/accounts` and `mobile-banking/transactions` proxy T24 (the core banking system) rather than querying Postgres. Pagination for these depends on T24 API capabilities and is out of scope for this plan — investigate separately.

---

## Task 1: admin-users — TypeDef + Resolver

**Files:**
- Modify: `lib/graphql/schema/typeDefs/admin.ts`
- Modify: `lib/graphql/schema/resolvers/adminWebUser.ts`
- Create: `__tests__/lib/graphql/resolvers/adminWebUser.test.ts`

- [ ] **Step 1: Write the failing resolver test**

Create `__tests__/lib/graphql/resolvers/adminWebUser.test.ts`:

```typescript
import { describe, it, expect, vi, beforeEach } from "vitest";

// Mock Prisma
vi.mock("@/lib/db", () => ({
  prisma: {
    adminWebUser: {
      findMany: vi.fn(),
      count: vi.fn(),
    },
  },
}));

// Mock auth guard
vi.mock("@/lib/graphql/auth-guard", () => ({
  requireAdminPermission: vi.fn().mockResolvedValue(undefined),
}));

import { prisma } from "@/lib/db";
import { adminWebUserResolvers } from "@/lib/graphql/schema/resolvers/adminWebUser";

const ctx = { user: { id: "1" }, loaders: {} } as any;

describe("adminWebUsers", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns first page of users with pagination metadata", async () => {
    const fakeUsers = [
      { id: 1, email: "a@b.com", name: "Alice", isActive: true, roleId: 1, role: { id: 1, name: "Admin" }, createdAt: new Date("2024-01-01"), updatedAt: new Date("2024-01-01") },
    ];
    vi.mocked(prisma.adminWebUser.findMany).mockResolvedValue(fakeUsers as any);
    vi.mocked(prisma.adminWebUser.count).mockResolvedValue(1);

    const result = await adminWebUserResolvers.Query.adminWebUsers(
      undefined, { page: 1, pageSize: 20 }, ctx
    );

    expect(result).toEqual({
      data: [expect.objectContaining({ email: "a@b.com" })],
      pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
    });
    expect(prisma.adminWebUser.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 0, take: 20 })
    );
  });

  it("filters by search term on name and email", async () => {
    vi.mocked(prisma.adminWebUser.findMany).mockResolvedValue([]);
    vi.mocked(prisma.adminWebUser.count).mockResolvedValue(0);

    await adminWebUserResolvers.Query.adminWebUsers(
      undefined, { page: 1, pageSize: 20, search: "alice" }, ctx
    );

    expect(prisma.adminWebUser.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          OR: [
            { name: { contains: "alice", mode: "insensitive" } },
            { email: { contains: "alice", mode: "insensitive" } },
          ],
        },
      })
    );
  });

  it("calculates correct skip for page 2", async () => {
    vi.mocked(prisma.adminWebUser.findMany).mockResolvedValue([]);
    vi.mocked(prisma.adminWebUser.count).mockResolvedValue(25);

    const result = await adminWebUserResolvers.Query.adminWebUsers(
      undefined, { page: 2, pageSize: 10 }, ctx
    );

    expect(prisma.adminWebUser.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 10, take: 10 })
    );
    expect(result.pagination).toEqual({ page: 2, pageSize: 10, total: 25, totalPages: 3 });
  });
});
```

- [ ] **Step 2: Run test — verify it fails**

```bash
npx vitest run __tests__/lib/graphql/resolvers/adminWebUser.test.ts
```

Expected: FAIL — `adminWebUsers` currently ignores `page`/`pageSize` args and returns a flat array.

- [ ] **Step 3: Update the TypeDef**

In `lib/graphql/schema/typeDefs/admin.ts`, add the result type and update the query. Find the block with `adminWebUsers`:

```graphql
  type AdminUsersResult {
    data: [AdminWebUser!]!
    pagination: Pagination!
  }
```

Change the query line from:
```graphql
    adminWebUsers: [AdminWebUser!]!
```
to:
```graphql
    adminWebUsers(page: Int, pageSize: Int, search: String): AdminUsersResult!
```

- [ ] **Step 4: Update the resolver**

In `lib/graphql/schema/resolvers/adminWebUser.ts`, replace the `adminWebUsers` query handler (currently at line ~233):

```typescript
async adminWebUsers(
  _parent: unknown,
  args: { page?: number; pageSize?: number; search?: string },
  ctx: GraphQLContext
) {
  await requireAdminPermission(ctx, "admin_users", "read");

  const page = args.page ?? 1;
  const pageSize = args.pageSize ?? 20;
  const skip = (page - 1) * pageSize;

  const where = args.search
    ? {
        OR: [
          { name: { contains: args.search, mode: "insensitive" as const } },
          { email: { contains: args.search, mode: "insensitive" as const } },
        ],
      }
    : {};

  const [users, total] = await Promise.all([
    prisma.adminWebUser.findMany({
      where,
      orderBy: { createdAt: "desc" },
      include: { role: true },
      skip,
      take: pageSize,
    }),
    prisma.adminWebUser.count({ where }),
  ]);

  return {
    data: users.map((user: any) => ({
      id: user.id,
      email: user.email,
      name: user.name,
      isActive: user.isActive,
      roleId: user.roleId,
      role: user.role,
      createdAt: user.createdAt.toISOString(),
      updatedAt: user.updatedAt.toISOString(),
    })),
    pagination: {
      page,
      pageSize,
      total,
      totalPages: Math.ceil(total / pageSize),
    },
  };
},
```

- [ ] **Step 5: Run test — verify it passes**

```bash
npx vitest run __tests__/lib/graphql/resolvers/adminWebUser.test.ts
```

Expected: PASS (3 tests).

- [ ] **Step 6: Commit**

```bash
git add lib/graphql/schema/typeDefs/admin.ts \
        lib/graphql/schema/resolvers/adminWebUser.ts \
        __tests__/lib/graphql/resolvers/adminWebUser.test.ts
git commit -m "feat(graphql): paginate adminWebUsers query with page/pageSize/search"
```

---

## Task 2: admin-users — Frontend Wiring

**Files:**
- Modify: `app/(dashboard)/admin-users/page.tsx`

- [ ] **Step 1: Add `useServerTable` import and initialise the hook**

At the top of `app/(dashboard)/admin-users/page.tsx`, add:
```typescript
import { useServerTable } from "@/hooks/use-server-table";
```

Inside the component body (alongside the other hooks), add:
```typescript
const server = useServerTable(20);
```

- [ ] **Step 2: Update the `GetAdminWebUsers` GQL query**

Find the `GET_ADMIN_WEB_USERS` (or equivalent) `gql` constant in the file. Update it to:

```typescript
const GET_ADMIN_WEB_USERS = gql`
  query GetAdminWebUsers($page: Int, $pageSize: Int, $search: String) {
    adminWebUsers(page: $page, pageSize: $pageSize, search: $search) {
      data {
        id
        email
        name
        isActive
        roleId
        createdAt
        role {
          id
          name
        }
        approvalLock {
          requestId
          type
          currentLevel
          requiredLevels
          status
        }
      }
      pagination {
        page
        pageSize
        total
        totalPages
      }
    }
  }
`;
```

- [ ] **Step 3: Wire `server.vars` to the query**

Find the `useQuery(GET_ADMIN_WEB_USERS, ...)` call. Update it to pass `server.vars` as variables and use `cache-and-network`:

```typescript
const { data, loading, error, refetch } = useQuery(GET_ADMIN_WEB_USERS, {
  variables: server.vars,
  fetchPolicy: "cache-and-network",
});
```

- [ ] **Step 4: Update data references**

The query now returns `data.adminWebUsers.data` (array) and `data.adminWebUsers.pagination`. Find every place the old flat array was accessed (e.g. `data?.adminWebUsers`) and update:

```typescript
const users = data?.adminWebUsers?.data ?? [];
const pagination = data?.adminWebUsers?.pagination;
```

- [ ] **Step 5: Wire the DataTable to server mode**

Find the `<DataTable ... />` for admin users. Add the server props:

```tsx
<DataTable
  {...server.tableProps}
  serverPage={pagination?.page ?? 1}
  serverTotalPages={pagination?.totalPages ?? 1}
  serverTotal={pagination?.total ?? 0}
  serverLoading={loading}
  // keep all existing props (columns, data={users}, etc.)
/>
```

Remove any `pageSize={N}` prop if it was previously hardcoded — `useServerTable(20)` owns the page size now.

- [ ] **Step 6: Verify in browser**

Start the dev server and visit `/admin-users`. Confirm:
- Table shows 20 rows on first load (not all rows)
- Typing in the search box triggers a new network request after ~300ms
- Pagination controls work and send the correct `page` variable

```bash
# in docker
docker compose exec admin npx next dev
# or locally
npm run dev
```

- [ ] **Step 7: Commit**

```bash
git add app/\(dashboard\)/admin-users/page.tsx
git commit -m "feat(ui): wire admin-users page to server-side pagination"
```

---

## Task 3: mobile-users — TypeDef + Resolver

**Files:**
- Modify: `lib/graphql/schema/typeDefs/mobileUser.ts`
- Modify: `lib/graphql/schema/resolvers/mobileUser.ts`
- Create: `__tests__/lib/graphql/resolvers/mobileUser.test.ts`

- [ ] **Step 1: Write the failing test**

Create `__tests__/lib/graphql/resolvers/mobileUser.test.ts`:

```typescript
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/db", () => ({
  prisma: {
    mobileUser: {
      findMany: vi.fn(),
      count: vi.fn(),
    },
  },
}));

vi.mock("@/lib/graphql/auth-guard", () => ({
  requireAdminPermission: vi.fn().mockResolvedValue(undefined),
}));

import { prisma } from "@/lib/db";
import { mobileUserResolvers } from "@/lib/graphql/schema/resolvers/mobileUser";

const ctx = { user: { id: "1" }, loaders: {} } as any;

describe("mobileUsers", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns paginated mobile users", async () => {
    const fakeUser = {
      id: 1,
      context: "BANKING",
      username: "john",
      phoneNumber: "0900000001",
      customerNumber: "CUS001",
      isActive: true,
      isBlocked: false,
      blockedAt: null,
      blockedBy: null,
      blockReason: null,
      onboardedBy: null,
      createdAt: new Date("2024-01-01"),
      updatedAt: new Date("2024-01-01"),
    };
    vi.mocked(prisma.mobileUser.findMany).mockResolvedValue([fakeUser] as any);
    vi.mocked(prisma.mobileUser.count).mockResolvedValue(1);

    const result = await mobileUserResolvers.Query.mobileUsers(
      undefined, { page: 1, pageSize: 20 }, ctx
    );

    expect(result.pagination).toEqual({ page: 1, pageSize: 20, total: 1, totalPages: 1 });
    expect(result.data[0].username).toBe("john");
  });

  it("searches on username, phoneNumber, customerNumber", async () => {
    vi.mocked(prisma.mobileUser.findMany).mockResolvedValue([]);
    vi.mocked(prisma.mobileUser.count).mockResolvedValue(0);

    await mobileUserResolvers.Query.mobileUsers(
      undefined, { page: 1, pageSize: 20, search: "john" }, ctx
    );

    expect(prisma.mobileUser.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          OR: [
            { username: { contains: "john", mode: "insensitive" } },
            { phoneNumber: { contains: "john", mode: "insensitive" } },
            { customerNumber: { contains: "john", mode: "insensitive" } },
          ],
        },
      })
    );
  });
});
```

- [ ] **Step 2: Run test — verify it fails**

```bash
npx vitest run __tests__/lib/graphql/resolvers/mobileUser.test.ts
```

Expected: FAIL.

- [ ] **Step 3: Update the TypeDef**

In `lib/graphql/schema/typeDefs/mobileUser.ts`, add after the existing `MobileUser` type block:

```graphql
  type MobileUsersResult {
    data: [MobileUser!]!
    pagination: Pagination!
  }
```

Change the `mobileUsers` query from:
```graphql
    mobileUsers(context: MobileUserContext): [MobileUser!]!
```
to:
```graphql
    mobileUsers(page: Int, pageSize: Int, search: String, context: MobileUserContext): MobileUsersResult!
```

- [ ] **Step 4: Update the resolver**

In `lib/graphql/schema/resolvers/mobileUser.ts`, replace the `mobileUsers` query handler (currently at line ~201):

```typescript
async mobileUsers(
  _parent: unknown,
  args: { page?: number; pageSize?: number; search?: string; context?: string },
  context: any
) {
  await requireAdminPermission(context, "mobile_users", "read");

  const page = args.page ?? 1;
  const pageSize = args.pageSize ?? 20;
  const skip = (page - 1) * pageSize;

  const where: any = {};
  if (args.context) where.context = args.context;
  if (args.search) {
    where.OR = [
      { username: { contains: args.search, mode: "insensitive" } },
      { phoneNumber: { contains: args.search, mode: "insensitive" } },
      { customerNumber: { contains: args.search, mode: "insensitive" } },
    ];
  }

  const [mobileUsers, total] = await Promise.all([
    prisma.mobileUser.findMany({
      where,
      select: {
        id: true,
        context: true,
        username: true,
        phoneNumber: true,
        customerNumber: true,
        isActive: true,
        isBlocked: true,
        blockedAt: true,
        blockedBy: true,
        blockReason: true,
        onboardedBy: true,
        createdAt: true,
        updatedAt: true,
      },
      skip,
      take: pageSize,
    }),
    prisma.mobileUser.count({ where }),
  ]);

  return {
    data: mobileUsers.map((mobileUser: any) => ({
      id: mobileUser.id,
      context: mobileUser.context,
      username: mobileUser.username,
      phoneNumber: mobileUser.phoneNumber,
      customerNumber: mobileUser.customerNumber,
      isActive: mobileUser.isActive,
      isBlocked: mobileUser.isBlocked,
      blockedAt: mobileUser.blockedAt?.toISOString() || null,
      blockedBy: mobileUser.blockedBy,
      blockReason: mobileUser.blockReason,
      onboardedBy: mobileUser.onboardedBy,
      createdAt: mobileUser.createdAt.toISOString(),
      updatedAt: mobileUser.updatedAt.toISOString(),
    })),
    pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
  };
},
```

- [ ] **Step 5: Run test — verify it passes**

```bash
npx vitest run __tests__/lib/graphql/resolvers/mobileUser.test.ts
```

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add lib/graphql/schema/typeDefs/mobileUser.ts \
        lib/graphql/schema/resolvers/mobileUser.ts \
        __tests__/lib/graphql/resolvers/mobileUser.test.ts
git commit -m "feat(graphql): paginate mobileUsers query with page/pageSize/search"
```

---

## Task 4: mobile-users — Frontend Wiring

**Files:**
- Modify: `app/(dashboard)/mobile-users/page.tsx`

- [ ] **Step 1: Add import and hook**

```typescript
import { useServerTable } from "@/hooks/use-server-table";
// inside component:
const server = useServerTable(20);
```

- [ ] **Step 2: Update the GQL query**

```typescript
const GET_MOBILE_USERS = gql`
  query GetMobileUsers($page: Int, $pageSize: Int, $search: String, $context: MobileUserContext) {
    mobileUsers(page: $page, pageSize: $pageSize, search: $search, context: $context) {
      data {
        id
        username
        phoneNumber
        customerNumber
        context
        isActive
        isBlocked
        createdAt
        approvalLock {
          requestId
          type
          currentLevel
          requiredLevels
          status
        }
      }
      pagination {
        page
        pageSize
        total
        totalPages
      }
    }
  }
`;
```

- [ ] **Step 3: Wire variables and data references**

```typescript
const { data, loading, error } = useQuery(GET_MOBILE_USERS, {
  variables: server.vars,
  fetchPolicy: "cache-and-network",
});

const users = data?.mobileUsers?.data ?? [];
const pagination = data?.mobileUsers?.pagination;
```

- [ ] **Step 4: Wire DataTable**

```tsx
<DataTable
  {...server.tableProps}
  serverPage={pagination?.page ?? 1}
  serverTotalPages={pagination?.totalPages ?? 1}
  serverTotal={pagination?.total ?? 0}
  serverLoading={loading}
  // keep existing: columns, data={users}, etc.
/>
```

- [ ] **Step 5: Commit**

```bash
git add app/\(dashboard\)/mobile-users/page.tsx
git commit -m "feat(ui): wire mobile-users page to server-side pagination"
```

---

## Task 5: checkbook-requests — Frontend Wiring

The resolver already paginates (`page`/`pageSize`, `Promise.all`). The existing result type returns `{ requests, page, pageSize, total, totalPages }`. The frontend just needs wiring.

**Files:**
- Modify: `app/(dashboard)/mobile-banking/checkbook-requests/page.tsx`

- [ ] **Step 1: Read the current query shape**

Open `app/(dashboard)/mobile-banking/checkbook-requests/page.tsx` and find the `gql` query for `checkbookRequests`. Note the existing fields — it likely selects a flat array. Also confirm the existing `checkbookRequests` query args in `lib/graphql/schema/typeDefs/checkbook.ts` (it has `page: Int`, `pageSize: Int`, `status`).

- [ ] **Step 2: Update the GQL query to fetch pagination fields**

The query must add the pagination fields from the existing result type. The checkbook result type uses `requests` (not `data`) and returns `page`, `pageSize`, `total`, `totalPages` at the top level:

```typescript
const GET_CHECKBOOK_REQUESTS = gql`
  query GetCheckbookRequests($page: Int, $pageSize: Int, $search: String, $status: CheckbookRequestStatus) {
    checkbookRequests(page: $page, pageSize: $pageSize, status: $status) {
      requests {
        id
        accountNumber
        customerNumber
        numberOfLeaves
        status
        createdAt
        # ... keep all fields the page was already selecting
      }
      page
      pageSize
      total
      totalPages
    }
  }
`;
```

- [ ] **Step 3: Add `useServerTable` and wire variables**

```typescript
import { useServerTable } from "@/hooks/use-server-table";
// inside component:
const server = useServerTable(20);

const { data, loading } = useQuery(GET_CHECKBOOK_REQUESTS, {
  variables: server.vars,
  fetchPolicy: "cache-and-network",
});

const requests = data?.checkbookRequests?.requests ?? [];
const cbPagination = data?.checkbookRequests;
```

- [ ] **Step 4: Wire DataTable**

```tsx
<DataTable
  {...server.tableProps}
  serverPage={cbPagination?.page ?? 1}
  serverTotalPages={cbPagination?.totalPages ?? 1}
  serverTotal={cbPagination?.total ?? 0}
  serverLoading={loading}
  data={requests}
  // keep existing: columns, etc.
/>
```

- [ ] **Step 5: Commit**

```bash
git add app/\(dashboard\)/mobile-banking/checkbook-requests/page.tsx
git commit -m "feat(ui): wire checkbook-requests page to server-side pagination"
```

---

## Task 6: login-attempts — Resolver Normalisation + Frontend

**Files:**
- Modify: `lib/graphql/schema/typeDefs/mobileUser.ts`
- Modify: `lib/graphql/schema/resolvers/loginAttempt.ts`
- Modify: `app/(dashboard)/system/login-attempts/page.tsx`

The current resolver takes `limit`/`offset` and returns `{ attempts, total }`. Normalise to `page`/`pageSize` and return `{ data, pagination }`.

- [ ] **Step 1: Write the failing test**

Create `__tests__/lib/graphql/resolvers/loginAttempt.test.ts`:

```typescript
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/db", () => ({
  prisma: {
    deviceLoginAttempt: {
      findMany: vi.fn(),
      count: vi.fn(),
    },
  },
}));
vi.mock("@/lib/graphql/auth-guard", () => ({
  requireAdminPermission: vi.fn().mockResolvedValue(undefined),
}));

import { prisma } from "@/lib/db";
import { loginAttemptResolvers } from "@/lib/graphql/schema/resolvers/loginAttempt";

const ctx = { user: { id: "1" }, loaders: {} } as any;

describe("loginAttempts", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns paginated login attempts", async () => {
    const fakeAttempt = { id: 1, username: "alice", createdAt: new Date(), status: "FAILED", phoneNumber: "09000" };
    vi.mocked(prisma.deviceLoginAttempt.findMany).mockResolvedValue([fakeAttempt] as any);
    vi.mocked(prisma.deviceLoginAttempt.count).mockResolvedValue(1);

    const result = await loginAttemptResolvers.Query.loginAttempts(
      undefined, { page: 1, pageSize: 20 }, ctx
    );

    expect(result.pagination).toEqual({ page: 1, pageSize: 20, total: 1, totalPages: 1 });
    expect(result.data).toHaveLength(1);
  });

  it("searches on username and phoneNumber", async () => {
    vi.mocked(prisma.deviceLoginAttempt.findMany).mockResolvedValue([]);
    vi.mocked(prisma.deviceLoginAttempt.count).mockResolvedValue(0);

    await loginAttemptResolvers.Query.loginAttempts(
      undefined, { page: 1, pageSize: 20, search: "alice" }, ctx
    );

    expect(prisma.deviceLoginAttempt.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          OR: [
            { username: { contains: "alice", mode: "insensitive" } },
            { phoneNumber: { contains: "alice", mode: "insensitive" } },
          ],
        }),
      })
    );
  });
});
```

- [ ] **Step 2: Run test — verify it fails**

```bash
npx vitest run __tests__/lib/graphql/resolvers/loginAttempt.test.ts
```

Expected: FAIL.

- [ ] **Step 3: Update the TypeDef**

In `lib/graphql/schema/typeDefs/mobileUser.ts`, add a new result type:

```graphql
  type LoginAttemptsPageResult {
    data: [DeviceLoginAttempt!]!
    pagination: Pagination!
  }
```

Update the `loginAttempts` query signature (currently `loginAttempts(limit: Int, offset: Int, status: String, username: String): LoginAttemptsResult!`):

```graphql
    loginAttempts(page: Int, pageSize: Int, search: String, status: String): LoginAttemptsPageResult!
```

- [ ] **Step 4: Update the resolver**

In `lib/graphql/schema/resolvers/loginAttempt.ts`, find the `loginAttempts` query handler and replace it:

```typescript
async loginAttempts(
  _parent: unknown,
  args: { page?: number; pageSize?: number; search?: string; status?: string },
  context: any
) {
  await requireAdminPermission(context, "login_attempts", "read");

  const page = args.page ?? 1;
  const pageSize = args.pageSize ?? 20;
  const skip = (page - 1) * pageSize;

  const where: any = {};
  if (args.status) where.status = args.status;
  if (args.search) {
    where.OR = [
      { username: { contains: args.search, mode: "insensitive" } },
      { phoneNumber: { contains: args.search, mode: "insensitive" } },
    ];
  }

  const [attempts, total] = await Promise.all([
    prisma.deviceLoginAttempt.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: pageSize,
    }),
    prisma.deviceLoginAttempt.count({ where }),
  ]);

  return {
    data: attempts,
    pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
  };
},
```

- [ ] **Step 5: Run test — verify it passes**

```bash
npx vitest run __tests__/lib/graphql/resolvers/loginAttempt.test.ts
```

Expected: PASS.

- [ ] **Step 6: Wire the frontend**

In `app/(dashboard)/system/login-attempts/page.tsx`:

```typescript
import { useServerTable } from "@/hooks/use-server-table";
// inside component:
const server = useServerTable(20);
```

Update the GQL query:
```typescript
const GET_LOGIN_ATTEMPTS = gql`
  query GetLoginAttempts($page: Int, $pageSize: Int, $search: String, $status: String) {
    loginAttempts(page: $page, pageSize: $pageSize, search: $search, status: $status) {
      data {
        id
        username
        phoneNumber
        status
        createdAt
        # keep all existing fields
      }
      pagination {
        page
        pageSize
        total
        totalPages
      }
    }
  }
`;
```

Wire query and DataTable:
```typescript
const { data, loading } = useQuery(GET_LOGIN_ATTEMPTS, {
  variables: server.vars,
  fetchPolicy: "cache-and-network",
});

const attempts = data?.loginAttempts?.data ?? [];
const pagination = data?.loginAttempts?.pagination;
```

```tsx
<DataTable
  {...server.tableProps}
  serverPage={pagination?.page ?? 1}
  serverTotalPages={pagination?.totalPages ?? 1}
  serverTotal={pagination?.total ?? 0}
  serverLoading={loading}
  data={attempts}
/>
```

- [ ] **Step 7: Commit**

```bash
git add lib/graphql/schema/typeDefs/mobileUser.ts \
        lib/graphql/schema/resolvers/loginAttempt.ts \
        __tests__/lib/graphql/resolvers/loginAttempt.test.ts \
        app/\(dashboard\)/system/login-attempts/page.tsx
git commit -m "feat: normalise loginAttempts to page/pageSize and wire server pagination"
```

---

## Task 7: audit-logs — Resolver Normalisation + Frontend

**Files:**
- Modify: whichever typedef file contains `auditLogs` query (find with `grep -rn "auditLogs" lib/graphql/schema/typeDefs/`)
- Modify: `lib/graphql/schema/resolvers/auditLog.ts`
- Modify: `app/(dashboard)/system/audit-logs/page.tsx`

The current resolver takes `limit`/`offset` and queries MongoDB (not Prisma). It already returns `{ data, total }` — just needs the shape normalised.

- [ ] **Step 1: Update the TypeDef**

File: `lib/graphql/schema/typeDefs/audit.ts`

Add result type:
```graphql
  type AuditLogsPageResult {
    data: [AuditLog!]!
    pagination: Pagination!
  }
```

Update signature from `auditLogs(limit: Int, offset: Int, ...)` to:
```graphql
    auditLogs(page: Int, pageSize: Int, search: String, ...existingFilters): AuditLogsPageResult!
```

Keep any existing filter args (`eventType`, `fromDate`, `toDate`, etc.) — add `page`, `pageSize`, `search` alongside them.

- [ ] **Step 2: Update the resolver**

In `lib/graphql/schema/resolvers/auditLog.ts`, find the `auditLogs` handler. Replace the `limit`/`offset` logic:

```typescript
const page = args.page ?? 1;
const pageSize = args.pageSize ?? 20;
const skip = (page - 1) * pageSize;
```

Replace `.skip(offset).limit(limit)` with `.skip(skip).limit(pageSize)`.

Add search filter to the MongoDB `$match` stage when `args.search` is provided:
```typescript
if (args.search) {
  matchStage.$or = [
    { entityType: { $regex: args.search, $options: "i" } },
    { action: { $regex: args.search, $options: "i" } },
    { performedBy: { $regex: args.search, $options: "i" } },
  ];
}
```

Update the return value:
```typescript
return {
  data: logs,   // was previously the array field name — check existing code
  pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
};
```

- [ ] **Step 3: Wire the frontend**

In `app/(dashboard)/system/audit-logs/page.tsx`, apply the same three-step wiring pattern used in all previous tasks:
1. `const server = useServerTable(20)`
2. Pass `variables: server.vars` to `useQuery`
3. Extract `data?.auditLogs?.data` and `data?.auditLogs?.pagination`
4. Spread `{...server.tableProps}` + server props onto `<DataTable />`

- [ ] **Step 4: Run all tests**

```bash
npx vitest run
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/graphql/schema/typeDefs/ \
        lib/graphql/schema/resolvers/auditLog.ts \
        app/\(dashboard\)/system/audit-logs/page.tsx
git commit -m "feat: normalise auditLogs to page/pageSize and wire server pagination"
```

---

## Task 8: account-categories — Resolver Pagination + N+1 Fix + Frontend

**Files:**
- Modify: `lib/graphql/schema/typeDefs/admin.ts`
- Modify: `lib/graphql/schema/resolvers/accountCategory.ts`
- Modify: `app/(dashboard)/mobile-banking/account-categories/page.tsx`
- Create: `__tests__/lib/graphql/resolvers/accountCategory.test.ts`

The resolver currently does one `mobileUserAccount.findFirst()` per category to get `categoryName` — an N+1 query. Fix this at the same time as adding pagination.

- [ ] **Step 1: Write the failing test**

Create `__tests__/lib/graphql/resolvers/accountCategory.test.ts`:

```typescript
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/db", () => ({
  prisma: {
    accountCategory: { findMany: vi.fn(), count: vi.fn() },
    mobileUserAccount: { findMany: vi.fn() },
  },
}));
vi.mock("@/lib/graphql/auth-guard", () => ({
  requireAdminPermission: vi.fn().mockResolvedValue(undefined),
}));

import { prisma } from "@/lib/db";
import { accountCategoryResolvers } from "@/lib/graphql/schema/resolvers/accountCategory";

const ctx = { user: { id: "1" }, loaders: {} } as any;

describe("accountCategories", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns paginated categories with batched categoryName", async () => {
    vi.mocked(prisma.accountCategory.findMany).mockResolvedValue([
      { id: 1, category: "CAT1", displayToMobile: true, dailyLimit: 0, weeklyLimit: 0, monthlyLimit: 0, createdAt: new Date(), updatedAt: new Date() },
    ] as any);
    vi.mocked(prisma.accountCategory.count).mockResolvedValue(1);
    vi.mocked(prisma.mobileUserAccount.findMany).mockResolvedValue([
      { categoryId: "CAT1", categoryName: "Savings" },
    ] as any);

    const result = await accountCategoryResolvers.Query.accountCategories(
      undefined, { page: 1, pageSize: 20 }, ctx
    );

    expect(result.pagination).toEqual({ page: 1, pageSize: 20, total: 1, totalPages: 1 });
    expect(result.data[0].categoryName).toBe("Savings");
    // Must only call findMany once for categoryName enrichment (not once per row)
    expect(prisma.mobileUserAccount.findMany).toHaveBeenCalledTimes(1);
  });
});
```

- [ ] **Step 2: Run test — verify it fails**

```bash
npx vitest run __tests__/lib/graphql/resolvers/accountCategory.test.ts
```

Expected: FAIL.

- [ ] **Step 3: Update the TypeDef**

In `lib/graphql/schema/typeDefs/admin.ts`, add:
```graphql
  type AccountCategoriesResult {
    data: [AccountCategory!]!
    pagination: Pagination!
  }
```

Change the query from `accountCategories: [AccountCategory!]!` to:
```graphql
    accountCategories(page: Int, pageSize: Int, search: String): AccountCategoriesResult!
```

- [ ] **Step 4: Update the resolver — paginate and fix N+1**

In `lib/graphql/schema/resolvers/accountCategory.ts`, replace the `accountCategories` query:

```typescript
async accountCategories(
  _parent: unknown,
  args: { page?: number; pageSize?: number; search?: string },
  ctx: any
) {
  await requireAdminPermission(ctx, "account_categories", "read");

  const page = args.page ?? 1;
  const pageSize = args.pageSize ?? 20;
  const skip = (page - 1) * pageSize;

  const where = args.search
    ? { category: { contains: args.search, mode: "insensitive" as const } }
    : {};

  const [categories, total] = await Promise.all([
    prisma.accountCategory.findMany({
      where,
      orderBy: { category: "asc" },
      skip,
      take: pageSize,
    }),
    prisma.accountCategory.count({ where }),
  ]);

  // Batch categoryName lookup — one query for all category IDs on this page
  const categoryIds = categories.map((c: any) => c.category);
  const accountRows = await prisma.mobileUserAccount.findMany({
    where: { categoryId: { in: categoryIds } },
    select: { categoryId: true, categoryName: true },
    distinct: ["categoryId"],
  });
  const nameMap = new Map(accountRows.map((r: any) => [r.categoryId, r.categoryName]));

  return {
    data: categories.map((cat: any) => ({
      id: cat.id,
      category: cat.category,
      categoryName: nameMap.get(cat.category) ?? null,
      displayToMobile: cat.displayToMobile,
      dailyLimit: Number(cat.dailyLimit),
      weeklyLimit: Number(cat.weeklyLimit),
      monthlyLimit: Number(cat.monthlyLimit),
      createdAt: cat.createdAt.toISOString(),
      updatedAt: cat.updatedAt.toISOString(),
    })),
    pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
  };
},
```

- [ ] **Step 5: Run test — verify it passes**

```bash
npx vitest run __tests__/lib/graphql/resolvers/accountCategory.test.ts
```

Expected: PASS.

- [ ] **Step 6: Wire the frontend**

In `app/(dashboard)/mobile-banking/account-categories/page.tsx`:

```typescript
import { useServerTable } from "@/hooks/use-server-table";
const server = useServerTable(20);
```

Update GQL query:
```typescript
const GET_ACCOUNT_CATEGORIES = gql`
  query GetAccountCategories($page: Int, $pageSize: Int, $search: String) {
    accountCategories(page: $page, pageSize: $pageSize, search: $search) {
      data {
        id
        category
        categoryName
        displayToMobile
        dailyLimit
        weeklyLimit
        monthlyLimit
        createdAt
        approvalLock { requestId type currentLevel requiredLevels status }
      }
      pagination { page pageSize total totalPages }
    }
  }
`;
```

```typescript
const { data, loading } = useQuery(GET_ACCOUNT_CATEGORIES, {
  variables: server.vars,
  fetchPolicy: "cache-and-network",
});
const categories = data?.accountCategories?.data ?? [];
const pagination = data?.accountCategories?.pagination;
```

```tsx
<DataTable
  {...server.tableProps}
  serverPage={pagination?.page ?? 1}
  serverTotalPages={pagination?.totalPages ?? 1}
  serverTotal={pagination?.total ?? 0}
  serverLoading={loading}
  data={categories}
/>
```

- [ ] **Step 7: Commit**

```bash
git add lib/graphql/schema/typeDefs/admin.ts \
        lib/graphql/schema/resolvers/accountCategory.ts \
        __tests__/lib/graphql/resolvers/accountCategory.test.ts \
        app/\(dashboard\)/mobile-banking/account-categories/page.tsx
git commit -m "feat: paginate accountCategories and fix N+1 categoryName enrichment"
```

---

## Task 9: scheduled-payments — TypeDef + Resolver + Frontend

**Files:**
- Modify: `lib/graphql/schema/typeDefs/scheduledPayment.ts`
- Modify: `lib/graphql/schema/resolvers/scheduledPayment.ts`
- Modify: `app/(dashboard)/mobile-banking/scheduled-payments/page.tsx`

The resolver already has a `scheduledPayments` admin query at line ~85 that supports `page`/`pageSize`. Verify the return shape and expose it cleanly.

- [ ] **Step 1: Read the existing resolver**

Open `lib/graphql/schema/resolvers/scheduledPayment.ts` and read the `scheduledPayments` query (line ~85). Note the current return shape.

- [ ] **Step 2: Update the TypeDef**

In `lib/graphql/schema/typeDefs/scheduledPayment.ts`, add:
```graphql
  type AdminScheduledPaymentsResult {
    data: [ScheduledPayment!]!
    pagination: Pagination!
  }
```

Ensure the `scheduledPayments` admin query signature uses `page`/`pageSize`/`search` and returns `AdminScheduledPaymentsResult!`. Add or update it in `extend type Query`:
```graphql
    scheduledPayments(page: Int, pageSize: Int, search: String, status: ScheduledPaymentStatus): AdminScheduledPaymentsResult!
```

- [ ] **Step 3: Update the resolver return shape**

If the existing `scheduledPayments` resolver returns `{ payments, ... }` instead of `{ data, pagination }`, update it to:

```typescript
return {
  data: results,   // the array that was previously returned as `payments`
  pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
};
```

Also add `search` filtering if not already present:
```typescript
if (args.search) {
  where.OR = [
    { reference: { contains: args.search, mode: "insensitive" } },
    { accountNumber: { contains: args.search, mode: "insensitive" } },
  ];
}
```

- [ ] **Step 4: Wire the frontend**

Apply the same three-step pattern in `app/(dashboard)/mobile-banking/scheduled-payments/page.tsx`:

```typescript
import { useServerTable } from "@/hooks/use-server-table";
const server = useServerTable(20);

const GET_SCHEDULED_PAYMENTS = gql`
  query GetScheduledPayments($page: Int, $pageSize: Int, $search: String) {
    scheduledPayments(page: $page, pageSize: $pageSize, search: $search) {
      data {
        id
        reference
        accountNumber
        status
        amount
        nextRunAt
        createdAt
        # ... keep all fields the page was selecting
      }
      pagination { page pageSize total totalPages }
    }
  }
`;

const { data, loading } = useQuery(GET_SCHEDULED_PAYMENTS, {
  variables: server.vars,
  fetchPolicy: "cache-and-network",
});
const payments = data?.scheduledPayments?.data ?? [];
const pagination = data?.scheduledPayments?.pagination;
```

```tsx
<DataTable
  {...server.tableProps}
  serverPage={pagination?.page ?? 1}
  serverTotalPages={pagination?.totalPages ?? 1}
  serverTotal={pagination?.total ?? 0}
  serverLoading={loading}
  data={payments}
/>
```

- [ ] **Step 5: Commit**

```bash
git add lib/graphql/schema/typeDefs/scheduledPayment.ts \
        lib/graphql/schema/resolvers/scheduledPayment.ts \
        app/\(dashboard\)/mobile-banking/scheduled-payments/page.tsx
git commit -m "feat: standardise scheduledPayments pagination and wire frontend"
```

---

## Task 10: approvals — Resolver Normalisation + Frontend

**Files:**
- Modify: `lib/graphql/schema/typeDefs/approvals.ts`
- Modify: `lib/graphql/schema/resolvers/approvals.ts`
- Modify: `app/(dashboard)/administration/approvals/page.tsx`

The `approvalRequests` query currently uses `offset`/`limit` and returns `{ requests, total, limit, offset }` via MongoDB (`findApprovalRequests`). Normalise to `page`/`pageSize`.

**Important:** The approvals page has three tabs — "Awaiting my action", "My requests", and "All pending". Only the "All pending" tab (`approvalRequests`) should be server-paginated. The other two tabs load at most a few dozen records and can stay client-side.

- [ ] **Step 1: Update the TypeDef**

In `lib/graphql/schema/typeDefs/approvals.ts`, add a new result type:
```graphql
  type ApprovalRequestsResult {
    data: [ApprovalRequest!]!
    pagination: Pagination!
  }
```

Update the `approvalRequests` query (keep existing filter args, replace `limit`/`offset` with `page`/`pageSize`):
```graphql
    approvalRequests(
      status: ApprovalStatus
      page: Int
      pageSize: Int
      search: String
    ): ApprovalRequestsResult!
```

- [ ] **Step 2: Update the resolver**

In `lib/graphql/schema/resolvers/approvals.ts`, find `approvalRequests` (line ~96). Replace `limit`/`offset` args with `page`/`pageSize`:

```typescript
const page = args.page ?? 1;
const pageSize = args.pageSize ?? 20;

const { requests, total } = await findApprovalRequests({
  status: args.status,
  limit: pageSize,
  offset: (page - 1) * pageSize,
});

return {
  data: requests.map(mapApprovalRequest),
  pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
};
```

(`findApprovalRequests` already accepts `limit`/`offset` internally — keep those internal args, just derive them from `page`/`pageSize` externally.)

- [ ] **Step 3: Wire only the "All Pending" tab**

In `app/(dashboard)/administration/approvals/page.tsx`:

```typescript
import { useServerTable } from "@/hooks/use-server-table";
// inside component:
const server = useServerTable(20);
```

Update `APPROVAL_REQUESTS_QUERY`:
```typescript
const APPROVAL_REQUESTS_QUERY = gql`
  query ApprovalRequests($status: ApprovalStatus, $page: Int, $pageSize: Int) {
    approvalRequests(status: $status, page: $page, pageSize: $pageSize) {
      data {
        id
        type
        entityType
        entityId
        status
        requestedBy { name email }
        currentLevel
        requiredLevels
        createdAt
        # keep all existing fields
      }
      pagination { page pageSize total totalPages }
    }
  }
`;
```

Wire query (pass `server.vars` — the `status` filter is already a separate state variable in the page, pass it alongside):
```typescript
const { data: allData, loading: allLoading } = useQuery(APPROVAL_REQUESTS_QUERY, {
  variables: { ...server.vars, status: selectedStatus },
  fetchPolicy: "cache-and-network",
});

const allRequests = allData?.approvalRequests?.data ?? [];
const allPagination = allData?.approvalRequests?.pagination;
```

Wire the DataTable for the "All Pending" tab only:
```tsx
<DataTable
  {...server.tableProps}
  serverPage={allPagination?.page ?? 1}
  serverTotalPages={allPagination?.totalPages ?? 1}
  serverTotal={allPagination?.total ?? 0}
  serverLoading={allLoading}
  data={allRequests}
  columns={columns}
/>
```

Leave the "Awaiting my action" and "My requests" tabs unchanged (they use separate queries with `limit: 100` — acceptable since they are bounded by the logged-in user's activity).

- [ ] **Step 4: Run all tests**

```bash
npx vitest run
```

Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/graphql/schema/typeDefs/approvals.ts \
        lib/graphql/schema/resolvers/approvals.ts \
        app/\(dashboard\)/administration/approvals/page.tsx
git commit -m "feat: normalise approvalRequests to page/pageSize and wire All Pending tab"
```

---

## Task 11: Final verification

- [ ] **Step 1: Run the full test suite**

```bash
npx vitest run
```

Expected: all tests pass. Fix any failures before continuing.

- [ ] **Step 2: Manual smoke test — each migrated page**

Visit each page and confirm:
- First load shows ≤20 rows (a spinner while loading, then data)
- The row count shown in the DataTable footer matches the server total
- Search box triggers a new network request after ~300ms (check Network tab in DevTools)
- Next/Prev page controls work
- No console errors

Pages to check:
1. `/admin-users`
2. `/mobile-users`
3. `/mobile-banking/checkbook-requests`
4. `/system/login-attempts`
5. `/system/audit-logs`
6. `/mobile-banking/account-categories`
7. `/mobile-banking/scheduled-payments`
8. `/administration/approvals` (All Pending tab)

- [ ] **Step 3: Final commit if any cleanup was done**

```bash
git add -p   # stage only intentional changes
git commit -m "chore: cleanup after server pagination standardisation"
```

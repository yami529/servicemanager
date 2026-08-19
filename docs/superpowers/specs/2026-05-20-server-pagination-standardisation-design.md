# Server-Side Pagination Standardisation — Design Spec

**Date:** 2026-05-20
**Status:** Approved

## Problem

Several admin pages load all database rows into the browser at once, then paginate, filter and sort in JavaScript. Pages like `admin-users`, `mobile-users`, `accounts`, and `transactions` slow down as the dataset grows because the full result set travels over the network and is held in memory before the user sees anything.

The `DataTable` component and `useServerTable` hook already support server-driven pagination. Three pages (`registration-requests`, `cardless-withdrawals`, `wallet/kyc`) already use the pattern correctly. The goal is to apply the same pattern consistently across all remaining DataTable pages.

---

## Standard Pattern

Every migration is the same three-layer change.

### 1. TypeDef

```graphql
# Add args to the query
query(page: Int, pageSize: Int, search: String): <Entity>Result!

# Add result type (entity-specific, reuses shared Pagination)
type <Entity>Result {
  data: [<Entity>!]!
  pagination: Pagination!
}
```

`Pagination` is already defined in `lib/graphql/schema/typeDefs/core.ts`:

```graphql
type Pagination {
  page: Int!
  pageSize: Int!
  total: Int!
  totalPages: Int!
}
```

### 2. Resolver

```typescript
async entityList(_parent, args, ctx) {
  const page = args.page ?? 1;
  const pageSize = args.pageSize ?? 20;
  const skip = (page - 1) * pageSize;

  const where = args.search
    ? { OR: [{ field1: { contains: args.search, mode: "insensitive" } }, ...] }
    : {};

  const [data, total] = await Promise.all([
    prisma.entity.findMany({ where, skip, take: pageSize, orderBy: { createdAt: "desc" } }),
    prisma.entity.count({ where }),
  ]);

  return { data, pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) } };
}
```

`Promise.all` fetches the page and total count in a single round-trip.

### 3. Page component

```tsx
const server = useServerTable(20);

const { data, loading } = useQuery(QUERY, {
  variables: server.vars,           // { page, pageSize, search }
  fetchPolicy: "cache-and-network",
});

const pagination = data?.entityList?.pagination;

<DataTable
  {...server.tableProps}            // onSearch, onPageChange, onPageSizeChange
  serverPage={pagination?.page ?? 1}
  serverTotalPages={pagination?.totalPages ?? 1}
  serverTotal={pagination?.total ?? 0}
  serverLoading={loading}
/>
```

`DataTable` activates server mode automatically when `onPageChange` is present — no changes to the component itself.

---

## Tier 1 — Resolver + Frontend (large datasets, highest impact)

These pages load unbounded rows today and are the primary cause of slowness.

### `admin-users`
- **File:** `app/(dashboard)/admin-users/page.tsx`
- **Resolver:** `lib/graphql/schema/resolvers/adminWebUser.ts` → `adminWebUsers`
- **TypeDef:** `lib/graphql/schema/typeDefs/admin.ts`
- **New result type:** `AdminUsersResult`
- **Search fields:** `name`, `email`
- **Notes:** Page also queries `GetRoles` and `PendingAdminUserCreates` — these stay unchanged, only `GetAdminWebUsers` gets paginated.

### `mobile-users`
- **File:** `app/(dashboard)/mobile-users/page.tsx`
- **Resolver:** `lib/graphql/schema/resolvers/mobileUser.ts` → `mobileUsers`
- **TypeDef:** `lib/graphql/schema/typeDefs/mobileUser.ts`
- **New result type:** `MobileUsersResult`
- **Search fields:** `username`, `phoneNumber`, `customerNumber`

### `mobile-banking/accounts`
- **File:** `app/(dashboard)/mobile-banking/accounts/page.tsx`
- **Resolver:** `lib/graphql/schema/resolvers/mobileUser.ts` (accounts query — confirm exact resolver name during implementation)
- **New result type:** `AccountsResult`
- **Search fields:** `accountNumber`, `customerNumber`, `phoneNumber`

### `mobile-banking/transactions`
- **File:** `app/(dashboard)/mobile-banking/transactions/page.tsx`
- **Resolver:** `lib/graphql/schema/resolvers/transaction.ts`
- **New result type:** `TransactionsResult`
- **Search fields:** `reference`, `accountNumber`, `narration`

---

## Tier 2 — Frontend Wiring + Resolver Normalisation

These resolvers already paginate internally but use a non-standard `offset`/`limit` style. Normalise to `page`/`pageSize` first, then wire the frontend.

### `checkbook-requests`
- **File:** `app/(dashboard)/mobile-banking/checkbook-requests/page.tsx`
- **Resolver:** `lib/graphql/schema/resolvers/checkbookRequest.ts`
- **Resolver change:** Already uses `page`/`pageSize` — frontend wiring only.
- **Search fields:** `accountNumber`, `customerNumber`

### `login-attempts`
- **File:** `app/(dashboard)/system/login-attempts/page.tsx`
- **Resolver:** `lib/graphql/schema/resolvers/loginAttempt.ts`
- **Resolver change:** Normalise `offset`/`limit` → `page`/`pageSize`; update return shape to `{ data, pagination }`.
- **Search fields:** `username`, `phoneNumber`

### `audit-logs`
- **File:** `app/(dashboard)/system/audit-logs/page.tsx`
- **Resolver:** `lib/graphql/schema/resolvers/auditLog.ts`
- **Resolver change:** Normalise `offset` → `page`/`pageSize`; update return shape to `{ data, pagination }`.
- **Search fields:** `entityType`, `action`, `performedBy`

---

## Tier 3 — Small Config Pages (low urgency)

Small tables unlikely to cause real slowness, but migrate for consistency.

### `account-categories`
- **File:** `app/(dashboard)/mobile-banking/account-categories/page.tsx`
- **Resolver:** `lib/graphql/schema/resolvers/accountCategory.ts`
- **New result type:** `AccountCategoriesResult`
- **Search fields:** `category`, `categoryName`
- **Extra fix:** Replace the per-row `mobileUserAccount.findFirst()` call (N+1) with a single `findMany({ where: { categoryId: { in: categoryIds } } })` batched before mapping.

### `scheduled-payments`
- **File:** `app/(dashboard)/mobile-banking/scheduled-payments/page.tsx`
- **Resolver:** `lib/graphql/schema/resolvers/scheduledPayment.ts`
- **New result type:** `ScheduledPaymentsResult`
- **Search fields:** `reference`, `accountNumber`

### `administration/approvals`
- **File:** `app/(dashboard)/administration/approvals/page.tsx`
- **Resolver:** `lib/graphql/schema/resolvers/approval.ts` (or equivalent)
- **New result type:** `ApprovalsResult`
- **Search fields:** `entityType`, `requestedBy`

---

## What Is Not Changing

- `DataTable` component — no changes needed
- `useServerTable` hook — no changes needed
- `Pagination` GraphQL type — already in `core.ts`, shared by all
- Apollo client config — `cache-and-network` fetch policy is sufficient; no new cache policies
- Pages already migrated: `registration-requests`, `cardless-withdrawals`, `wallet/kyc`
- Small static pages with no realistic growth: `roles`, `forms`, `workflows`, `exchange-rates`, `external-banks`

---

## Success Criteria

- Each migrated page sends only one page of rows (default 20) on first load
- Search triggers a debounced server query, not a client-side filter
- Navigating back to a page shows cached data instantly, then refreshes in background (`cache-and-network`)
- No changes to the DataTable component or shared hooks

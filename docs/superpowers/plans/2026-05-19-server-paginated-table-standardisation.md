# Server-Paginated Table Standardisation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Standardise all server-paginated admin tables so they load exactly one page of data from the server and apply all filtering (search, status, date range) server-side using the page size set in the table.

**Architecture:** A new `useServerTable` hook owns page/pageSize/search state and exposes `vars` for query variables and `tableProps` for DataTable callbacks. DataTable gains optional server-mode props (`onSearch`, `onPageChange`, `onPageSizeChange`, `serverPage`, `serverTotalPages`, `serverTotal`, `serverLoading`) that, when present, bypass all client-side filtering/sorting/pagination. Three pages (registration-requests, cardless-withdrawals, kyc) are migrated to use the hook; two resolvers (cardlessWithdrawals, pendingKycVerifications) get `search: String` added.

**Tech Stack:** Next.js 14 App Router, Apollo Client `useQuery`, graphql-yoga, Prisma ORM, Vitest + @testing-library/react, TypeScript

---

## File Map

| File | Action |
|------|--------|
| `hooks/use-server-table.ts` | Create |
| `__tests__/hooks/use-server-table.test.ts` | Create |
| `components/data-table.tsx` | Modify — add server-mode props |
| `lib/graphql/schema/typeDefs/transaction.ts` | Modify — add `search: String` to `cardlessWithdrawals` |
| `lib/services/cardless-withdrawal-service.ts` | Modify — add `search` filter |
| `lib/graphql/schema/resolvers/cardlessWithdrawal.ts` | Modify — pass `search` to service |
| `lib/graphql/schema/typeDefs/kyc.ts` | Modify — add `search: String` to `pendingKycVerifications` |
| `lib/graphql/schema/resolvers/mobileUserKyc.ts` | Modify — apply `search` in `where` |
| `app/(dashboard)/mobile-banking/registration-requests/page.tsx` | Modify — migrate to server mode |
| `app/(dashboard)/mobile-banking/cardless-withdrawals/page.tsx` | Modify — migrate to server mode |
| `app/(dashboard)/wallet/kyc/page.tsx` | Modify — migrate to server mode |

---

### Task 1: `useServerTable` hook

**Files:**
- Create: `hooks/use-server-table.ts`
- Create: `__tests__/hooks/use-server-table.test.ts`

- [ ] **Step 1: Write the failing tests**

```ts
// __tests__/hooks/use-server-table.test.ts
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useServerTable } from "@/hooks/use-server-table";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("useServerTable", () => {
  it("initialises with defaults", () => {
    const { result } = renderHook(() => useServerTable(20));
    expect(result.current.vars).toEqual({ page: 1, pageSize: 20, search: undefined });
  });

  it("search debounces at 300ms and resets page to 1", async () => {
    const { result } = renderHook(() => useServerTable(20));
    // advance to page 2 first
    act(() => { result.current.tableProps.onPageChange(2); });
    expect(result.current.vars.page).toBe(2);

    act(() => { result.current.tableProps.onSearch("hello"); });
    expect(result.current.vars.search).toBeUndefined(); // not yet

    act(() => { vi.advanceTimersByTime(300); });
    expect(result.current.vars.search).toBe("hello");
    expect(result.current.vars.page).toBe(1); // reset
  });

  it("vars.search is undefined when blank", () => {
    const { result } = renderHook(() => useServerTable(20));
    act(() => { result.current.tableProps.onSearch(""); });
    act(() => { vi.advanceTimersByTime(300); });
    expect(result.current.vars.search).toBeUndefined();
  });

  it("changing pageSize resets page to 1", () => {
    const { result } = renderHook(() => useServerTable(20));
    act(() => { result.current.tableProps.onPageChange(3); });
    expect(result.current.vars.page).toBe(3);

    act(() => { result.current.tableProps.onPageSizeChange(50); });
    expect(result.current.vars.pageSize).toBe(50);
    expect(result.current.vars.page).toBe(1);
  });
});
```

- [ ] **Step 2: Run tests to confirm they fail**

```bash
cd /subsystem/home/jimmykamanga/Documents/Play/service_manager/admin
npx vitest run __tests__/hooks/use-server-table.test.ts
```

Expected: FAIL — `Cannot find module '@/hooks/use-server-table'`

- [ ] **Step 3: Create the hook**

```ts
// hooks/use-server-table.ts
"use client";

import { useState, useEffect } from "react";

export interface ServerTableVars {
  page: number;
  pageSize: number;
  search: string | undefined;
}

export interface ServerTableProps {
  onSearch: (query: string) => void;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
}

export function useServerTable(defaultPageSize = 20): {
  vars: ServerTableVars;
  tableProps: ServerTableProps;
} {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(defaultPageSize);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  const handlePageSizeChange = (size: number) => {
    setPageSize(size);
    setPage(1);
  };

  return {
    vars: {
      page,
      pageSize,
      search: debouncedSearch || undefined,
    },
    tableProps: {
      onSearch: setSearch,
      onPageChange: setPage,
      onPageSizeChange: handlePageSizeChange,
    },
  };
}
```

- [ ] **Step 4: Run tests to confirm they pass**

```bash
npx vitest run __tests__/hooks/use-server-table.test.ts
```

Expected: PASS — 4 tests

- [ ] **Step 5: Commit**

```bash
git add hooks/use-server-table.ts __tests__/hooks/use-server-table.test.ts
git commit -m "feat: add useServerTable hook for server-side pagination state"
```

---

### Task 2: DataTable server-mode props

**Files:**
- Modify: `components/data-table.tsx`

The existing `DataTableProps<T>` starts at line 110. The component function starts at line 124.

- [ ] **Step 1: Write the failing tests**

```ts
// __tests__/components/data-table-server-mode.test.tsx
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { DataTable, type DataTableColumn } from "@/components/data-table";

// Minimal i18n mock (DataTable uses useI18n internally)
vi.mock("@/components/providers/i18n-provider", () => ({
  useI18n: () => ({ translate: (k: string) => k }),
}));

interface Row { id: number; name: string; }

const columns: DataTableColumn<Row>[] = [
  { id: "name", header: "Name", accessor: (r) => r.name },
];

const data: Row[] = [
  { id: 1, name: "Alice" },
  { id: 2, name: "Bob" },
];

describe("DataTable server mode", () => {
  it("renders all provided data without client-side slicing", () => {
    render(
      <DataTable
        data={data}
        columns={columns}
        onSearch={vi.fn()}
        onPageChange={vi.fn()}
        onPageSizeChange={vi.fn()}
        serverPage={1}
        serverTotalPages={3}
        serverTotal={60}
      />
    );
    expect(screen.getByText("Alice")).toBeInTheDocument();
    expect(screen.getByText("Bob")).toBeInTheDocument();
  });

  it("calls onSearch when search input changes", () => {
    const onSearch = vi.fn();
    render(
      <DataTable
        data={data}
        columns={columns}
        onSearch={onSearch}
        onPageChange={vi.fn()}
        onPageSizeChange={vi.fn()}
        serverPage={1}
        serverTotalPages={1}
        serverTotal={2}
      />
    );
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "ali" } });
    expect(onSearch).toHaveBeenCalledWith("ali");
  });

  it("calls onPageChange when Next is clicked", () => {
    const onPageChange = vi.fn();
    render(
      <DataTable
        data={data}
        columns={columns}
        onSearch={vi.fn()}
        onPageChange={onPageChange}
        onPageSizeChange={vi.fn()}
        serverPage={1}
        serverTotalPages={3}
        serverTotal={60}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: /next/i }));
    expect(onPageChange).toHaveBeenCalledWith(2);
  });

  it("applies opacity when serverLoading is true", () => {
    const { container } = render(
      <DataTable
        data={data}
        columns={columns}
        onSearch={vi.fn()}
        onPageChange={vi.fn()}
        onPageSizeChange={vi.fn()}
        serverPage={1}
        serverTotalPages={1}
        serverTotal={2}
        serverLoading={true}
      />
    );
    expect(container.querySelector("tbody")).toHaveClass("opacity-50");
  });
});
```

- [ ] **Step 2: Run tests to confirm they fail**

```bash
npx vitest run __tests__/components/data-table-server-mode.test.tsx
```

Expected: FAIL — tests reference props that don't exist yet

- [ ] **Step 3: Add server-mode props to `DataTableProps`**

In `components/data-table.tsx`, find `DataTableProps<T>` (line 110). Add new props after `hideSearch`:

```ts
export type DataTableProps<T> = {
  data: T[];
  columns: DataTableColumn<T>[];
  searchableKeys?: (keyof T)[];
  filterFn?: (row: T, query: string) => boolean;
  initialSortKey?: keyof T;
  pageSize?: number;
  searchPlaceholder?: string;
  showRowNumbers?: boolean;
  rowNumberHeader?: React.ReactNode;
  initialSortDirection?: "asc" | "desc";
  hideSearch?: boolean;
  // Server-mode props — provide any of these to activate server-driven pagination
  onSearch?: (query: string) => void;
  onPageChange?: (page: number) => void;
  onPageSizeChange?: (size: number) => void;
  serverPage?: number;
  serverTotalPages?: number;
  serverTotal?: number;
  serverLoading?: boolean;
};
```

- [ ] **Step 4: Destructure new props in the function signature**

Find the `export function DataTable<T extends Record<string, any>>({` line (line 124). Add the new props to the destructure:

```ts
export function DataTable<T extends Record<string, any>>({
  data,
  columns,
  searchableKeys = [],
  filterFn,
  initialSortKey,
  pageSize = 10,
  searchPlaceholder = "Search",
  showRowNumbers = false,
  rowNumberHeader = "#",
  initialSortDirection = "asc",
  hideSearch = false,
  onSearch,
  onPageChange,
  onPageSizeChange,
  serverPage,
  serverTotalPages,
  serverTotal,
  serverLoading,
}: DataTableProps<T>) {
```

- [ ] **Step 5: Add server mode detection and update `filteredAndSorted`**

After the `const [pageSizeState, setPageSizeState] = useState(pageSize);` line (~line 146), add:

```ts
const isServerMode = !!onSearch || !!onPageChange;
```

Find the `const filteredAndSorted = useMemo(` block (starts ~line 232). Replace it entirely:

```ts
const filteredAndSorted = useMemo(() => {
  if (isServerMode) return data;

  const text = search.toLowerCase().trim();

  let items = data;

  if (text.length > 0) {
    if (filterFn) {
      items = items.filter((item) => filterFn(item, text));
    } else if (searchableKeys.length > 0) {
      items = items.filter((item) => {
        return searchableKeys.some((key) => {
          const value = item[key];
          if (value == null) return false;
          return String(value).toLowerCase().includes(text);
        });
      });
    }
  }

  if (sortKey) {
    items = [...items].sort((a, b) => {
      const aValue = a[sortKey];
      const bValue = b[sortKey];

      if (aValue == null && bValue == null) return 0;
      if (aValue == null) return sortDirection === "asc" ? -1 : 1;
      if (bValue == null) return sortDirection === "asc" ? 1 : -1;

      if (aValue < bValue) return sortDirection === "asc" ? -1 : 1;
      if (aValue > bValue) return sortDirection === "asc" ? 1 : -1;
      return 0;
    });
  }

  return items;
}, [data, search, searchableKeys, filterFn, sortKey, sortDirection, isServerMode]);
```

- [ ] **Step 6: Update pagination values to use server props when in server mode**

Find these lines (just after `filteredAndSorted`):

```ts
const total = filteredAndSorted.length;
const totalPages = Math.max(1, Math.ceil(total / pageSizeState));
const currentPage = Math.min(page, totalPages);
const startIndex = (currentPage - 1) * pageSizeState;
const endIndex = startIndex + pageSizeState;
const pageItems = filteredAndSorted.slice(startIndex, endIndex);
```

Replace with:

```ts
const total = isServerMode ? (serverTotal ?? 0) : filteredAndSorted.length;
const totalPages = isServerMode
  ? (serverTotalPages ?? 1)
  : Math.max(1, Math.ceil(total / pageSizeState));
const currentPage = isServerMode ? (serverPage ?? 1) : Math.min(page, totalPages);
const startIndex = (currentPage - 1) * pageSizeState;
const endIndex = startIndex + pageSizeState;
const pageItems = isServerMode ? filteredAndSorted : filteredAndSorted.slice(startIndex, endIndex);
```

- [ ] **Step 7: Update the search input `onChange`**

Find the `<Input` for search (inside the `!hideSearch &&` block, ~line 290). Update its `onChange`:

```tsx
onChange={(event) => {
  if (isServerMode && onSearch) {
    onSearch(event.target.value);
  } else {
    setSearch(event.target.value);
    setPage(1);
  }
}}
```

- [ ] **Step 8: Update the page-size input `onChange`**

Find the `<Input` for rows per page (`type="number"` with `min={1} max={500}`, ~line 302). Update its `onChange`:

```tsx
onChange={(event) => {
  const next = Number(event.target.value) || 1;
  const clamped = Math.min(Math.max(next, 1), 500);
  if (isServerMode && onPageSizeChange) {
    onPageSizeChange(clamped);
  } else {
    setPageSizeState(clamped);
    setPage(1);
  }
}}
```

- [ ] **Step 9: Hide sort arrows in server mode**

Find the `<TableHead` loop (~line 327). Update the `className` expression on the sort key check:

```tsx
className={
  (column.sortKey && !isServerMode ? "cursor-pointer select-none " : "") +
  (column.id === "actions"
    ? "whitespace-nowrap text-center"
    : column.alignRight
      ? "whitespace-nowrap text-right"
      : column.alignCenter
        ? "whitespace-nowrap text-center"
        : "whitespace-nowrap")
}
onClick={() => !isServerMode && toggleSort(column.sortKey)}
```

- [ ] **Step 10: Add loading opacity to TableBody**

Find `<TableBody className="divide-y divide-border">` (~line 347). Replace with:

```tsx
<TableBody
  className={`divide-y divide-border${isServerMode && serverLoading ? " opacity-50 pointer-events-none" : ""}`}
>
```

- [ ] **Step 11: Update pagination bar to call server callbacks**

Find the go-to-page `<Input` (~line 398). Update its `onChange`:

```tsx
onChange={(event) => {
  const next = Number(event.target.value) || 1;
  const clamped = Math.min(Math.max(next, 1), totalPages);
  if (isServerMode && onPageChange) {
    onPageChange(clamped);
  } else {
    setPage(clamped);
  }
}}
```

Find the Previous `<Button>` (~line 411). Update its `onClick`:

```tsx
onClick={() => {
  if (isServerMode && onPageChange) onPageChange(currentPage - 1);
  else setPage((previous) => Math.max(1, previous - 1));
}}
```

Find the Next `<Button>` (~line 420). Update its `onClick`:

```tsx
onClick={() => {
  if (isServerMode && onPageChange) onPageChange(currentPage + 1);
  else setPage((previous) => Math.min(totalPages, previous + 1));
}}
```

- [ ] **Step 12: Run tests to confirm they pass**

```bash
npx vitest run __tests__/components/data-table-server-mode.test.tsx
```

Expected: PASS — 4 tests

- [ ] **Step 13: Commit**

```bash
git add components/data-table.tsx __tests__/components/data-table-server-mode.test.tsx
git commit -m "feat(data-table): add server-mode props for server-driven pagination and search"
```

---

### Task 3: Add `search` to `cardlessWithdrawals` resolver

**Files:**
- Modify: `lib/graphql/schema/typeDefs/transaction.ts` (line 352)
- Modify: `lib/services/cardless-withdrawal-service.ts` (line 248)
- Modify: `lib/graphql/schema/resolvers/cardlessWithdrawal.ts` (line 18)

- [ ] **Step 1: Update the typedef**

In `lib/graphql/schema/typeDefs/transaction.ts`, find:

```graphql
    cardlessWithdrawals(
      status: CardlessWithdrawalStatus
      mobileUserId: Int
      page: Int
      pageSize: Int
    ): CardlessWithdrawalConnection!
```

Replace with:

```graphql
    cardlessWithdrawals(
      status: CardlessWithdrawalStatus
      mobileUserId: Int
      page: Int
      pageSize: Int
      search: String
    ): CardlessWithdrawalConnection!
```

- [ ] **Step 2: Update the service `getAll` method**

In `lib/services/cardless-withdrawal-service.ts`, find (line 248):

```ts
    static async getAll(filters: {
        status?: CardlessWithdrawalStatus;
        mobileUserId?: number;
        page?: number;
        pageSize?: number;
    }) {
        const { status, mobileUserId, page = 1, pageSize = 20 } = filters;
        const where: Prisma.CardlessWithdrawalWhereInput = {};
        if (status) where.status = status;
        if (mobileUserId) where.mobileUserId = mobileUserId;
```

Replace with:

```ts
    static async getAll(filters: {
        status?: CardlessWithdrawalStatus;
        mobileUserId?: number;
        page?: number;
        pageSize?: number;
        search?: string;
    }) {
        const { status, mobileUserId, page = 1, pageSize = 20, search } = filters;
        const where: Prisma.CardlessWithdrawalWhereInput = {};
        if (status) where.status = status;
        if (mobileUserId) where.mobileUserId = mobileUserId;
        if (search) {
            where.OR = [
                { reference: { contains: search, mode: "insensitive" } },
                { accountNumber: { contains: search, mode: "insensitive" } },
                { mobileUser: { username: { contains: search, mode: "insensitive" } } },
                { mobileUser: { phoneNumber: { contains: search, mode: "insensitive" } } },
            ];
        }
```

- [ ] **Step 3: Update the resolver to pass `search` through**

In `lib/graphql/schema/resolvers/cardlessWithdrawal.ts`, find (line 18):

```ts
        async cardlessWithdrawals(
            _parent: unknown,
            args: {
                status?: CardlessWithdrawalStatus;
                mobileUserId?: number;
                page?: number;
                pageSize?: number;
            },
            ctx: GraphQLContext
        ) {
            await requireAdminPermission(ctx, "cardless_withdrawals", "read");
            const result = await CardlessWithdrawalService.getAll({
                status: args.status,
                mobileUserId: args.mobileUserId,
                page: args.page,
                pageSize: args.pageSize,
            });
```

Replace with:

```ts
        async cardlessWithdrawals(
            _parent: unknown,
            args: {
                status?: CardlessWithdrawalStatus;
                mobileUserId?: number;
                page?: number;
                pageSize?: number;
                search?: string;
            },
            ctx: GraphQLContext
        ) {
            await requireAdminPermission(ctx, "cardless_withdrawals", "read");
            const result = await CardlessWithdrawalService.getAll({
                status: args.status,
                mobileUserId: args.mobileUserId,
                page: args.page,
                pageSize: args.pageSize,
                search: args.search,
            });
```

- [ ] **Step 4: Commit**

```bash
git add lib/graphql/schema/typeDefs/transaction.ts \
        lib/services/cardless-withdrawal-service.ts \
        lib/graphql/schema/resolvers/cardlessWithdrawal.ts
git commit -m "feat(graphql): add search param to cardlessWithdrawals resolver"
```

---

### Task 4: Add `search` to `pendingKycVerifications` resolver

**Files:**
- Modify: `lib/graphql/schema/typeDefs/kyc.ts` (line 114)
- Modify: `lib/graphql/schema/resolvers/mobileUserKyc.ts` (line 100)

- [ ] **Step 1: Update the typedef**

In `lib/graphql/schema/typeDefs/kyc.ts`, find line 114:

```graphql
    pendingKycVerifications(page: Int, pageSize: Int): KycVerificationResponse!
```

Replace with:

```graphql
    pendingKycVerifications(page: Int, pageSize: Int, search: String): KycVerificationResponse!
```

- [ ] **Step 2: Update the resolver**

In `lib/graphql/schema/resolvers/mobileUserKyc.ts`, replace the `pendingKycVerifications` function (lines 100–138):

```ts
    async pendingKycVerifications(
      _parent: unknown,
      args: { page?: number; pageSize?: number; search?: string },
      context: any
    ) {
      await requireAdminPermission(context, "wallet", "read");
      const page = args.page || 1;
      const pageSize = args.pageSize || 20;
      const skip = (page - 1) * pageSize;

      const where: any = {
        kycComplete: false,
        mobileUser: args.search
          ? {
              context: "WALLET",
              OR: [
                { username: { contains: args.search, mode: "insensitive" } },
                { phoneNumber: { contains: args.search, mode: "insensitive" } },
              ],
            }
          : { context: "WALLET" },
      };

      const [data, total] = await Promise.all([
        prisma.mobileUserKYC.findMany({
          where,
          orderBy: { createdAt: "desc" },
          skip,
          take: pageSize,
        }),
        prisma.mobileUserKYC.count({ where }),
      ]);

      return {
        data,
        pagination: {
          page,
          pageSize,
          total,
          totalPages: Math.ceil(total / pageSize),
        },
      };
    },
```

- [ ] **Step 3: Commit**

```bash
git add lib/graphql/schema/typeDefs/kyc.ts \
        lib/graphql/schema/resolvers/mobileUserKyc.ts
git commit -m "feat(graphql): add search param to pendingKycVerifications resolver"
```

---

### Task 5: Migrate registration-requests page

**Files:**
- Modify: `app/(dashboard)/mobile-banking/registration-requests/page.tsx`

The `$search` variable is already supported by the resolver. This task wires up the frontend.

- [ ] **Step 1: Add the `useServerTable` import**

At the top of the file, after the last import, add:

```ts
import { useServerTable } from "@/hooks/use-server-table";
```

- [ ] **Step 2: Replace `const [page, setPage]` with the hook**

Find:

```ts
  const [page, setPage] = useState(1);
```

Replace with:

```ts
  const server = useServerTable(20);
```

- [ ] **Step 3: Add `$search` to the GraphQL query document**

Find the `REGISTRATIONS_QUERY` definition. Replace:

```ts
const REGISTRATIONS_QUERY = gql`
  query RegistrationRequests(
    $page: Int
    $pageSize: Int
    $status: RegistrationStatus
    $dateFrom: DateTime
    $dateTo: DateTime
  ) {
    registrationRequests(
      page: $page
      pageSize: $pageSize
      status: $status
      dateFrom: $dateFrom
      dateTo: $dateTo
    ) {
```

With:

```ts
const REGISTRATIONS_QUERY = gql`
  query RegistrationRequests(
    $page: Int
    $pageSize: Int
    $status: RegistrationStatus
    $dateFrom: DateTime
    $dateTo: DateTime
    $search: String
  ) {
    registrationRequests(
      page: $page
      pageSize: $pageSize
      status: $status
      dateFrom: $dateFrom
      dateTo: $dateTo
      search: $search
    ) {
```

- [ ] **Step 4: Update `useQuery` variables**

Find:

```ts
  const { data, loading, error, refetch } = useQuery(REGISTRATIONS_QUERY, {
    variables: {
      page,
      pageSize: 20,
      status: statusFilter === "ALL" ? undefined : statusFilter,
      dateFrom: dateFrom ? new Date(dateFrom).toISOString() : undefined,
      dateTo: dateTo ? new Date(dateTo + "T23:59:59.999Z").toISOString() : undefined,
    },
  });
```

Replace with:

```ts
  const { data, loading, error, refetch } = useQuery(REGISTRATIONS_QUERY, {
    variables: {
      ...server.vars,
      status: statusFilter === "ALL" ? undefined : statusFilter,
      dateFrom: dateFrom ? new Date(dateFrom).toISOString() : undefined,
      dateTo: dateTo ? new Date(dateTo + "T23:59:59.999Z").toISOString() : undefined,
    },
  });
```

- [ ] **Step 5: Update the `<DataTable>` usage**

Find the `<DataTable<RegistrationRequest>` block inside the JSX. Replace it entirely with:

```tsx
<DataTable<RegistrationRequest>
  data={filteredRegistrations}
  columns={columns}
  initialSortKey="createdAt"
  showRowNumbers
  rowNumberHeader="#"
  {...server.tableProps}
  serverPage={pagination?.page ?? 1}
  serverTotalPages={pagination?.totalPages ?? 1}
  serverTotal={total}
  serverLoading={loading}
/>
```

- [ ] **Step 6: Remove the manual pagination block**

Find and delete the entire block (it is after the `<DataTable>` and before the closing `</TablePageCard>`):

```tsx
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2 mt-4">
          <Button
            variant="outline"
            size="sm"
            className="text-muted-foreground"
            disabled={page === 1}
            onClick={() => setPage(page - 1)}
          >
            {translate("common.table.previous")}
          </Button>
          <span className="text-sm text-muted-foreground">
            {translate("common.table.page")} {page} {translate("common.table.of")} {totalPages}
          </span>
          <Button
            variant="outline"
            size="sm"
            className="text-muted-foreground"
            disabled={page === totalPages}
            onClick={() => setPage(page + 1)}
          >
            {translate("common.table.next")}
          </Button>
        </div>
      )}
```

- [ ] **Step 7: Commit**

```bash
git add app/\(dashboard\)/mobile-banking/registration-requests/page.tsx
git commit -m "feat(registrations): migrate to server-side pagination with useServerTable"
```

---

### Task 6: Migrate cardless-withdrawals page

**Files:**
- Modify: `app/(dashboard)/mobile-banking/cardless-withdrawals/page.tsx`

> **Note:** The stat cards at the top of this page count records by status from the currently loaded page (e.g. `filteredWithdrawals.filter(w => w.status === s).length`). After migrating to server pagination, these counts will only reflect the current page. This is a known limitation — fixing stat card counts to use server-side aggregates is a separate follow-up task.

- [ ] **Step 1: Add the `useServerTable` import**

After the last import in the file, add:

```ts
import { useServerTable } from "@/hooks/use-server-table";
```

- [ ] **Step 2: Replace `const [page, setPage]` with the hook**

Find:

```ts
    const [page, setPage] = useState(1);
```

Replace with:

```ts
    const server = useServerTable(20);
```

- [ ] **Step 3: Add `$search` to the GraphQL query document**

Find `CARDLESS_WITHDRAWALS_QUERY`. Replace:

```ts
const CARDLESS_WITHDRAWALS_QUERY = gql`
  query CardlessWithdrawals(
    $status: CardlessWithdrawalStatus
    $page: Int
    $pageSize: Int
  ) {
    cardlessWithdrawals(status: $status, page: $page, pageSize: $pageSize) {
```

With:

```ts
const CARDLESS_WITHDRAWALS_QUERY = gql`
  query CardlessWithdrawals(
    $status: CardlessWithdrawalStatus
    $page: Int
    $pageSize: Int
    $search: String
  ) {
    cardlessWithdrawals(status: $status, page: $page, pageSize: $pageSize, search: $search) {
```

- [ ] **Step 4: Update `useQuery` variables**

Find:

```ts
    const { data, loading, error, refetch } = useQuery(CARDLESS_WITHDRAWALS_QUERY, {
        variables: {
            page,
            pageSize: 20,
            status: statusFilter === "ALL" ? undefined : statusFilter,
        },
    });
```

Replace with:

```ts
    const { data, loading, error, refetch } = useQuery(CARDLESS_WITHDRAWALS_QUERY, {
        variables: {
            ...server.vars,
            status: statusFilter === "ALL" ? undefined : statusFilter,
        },
    });
```

- [ ] **Step 5: Update the status filter `Select` to reset the server page**

Find the `onValueChange` on the `<Select>`:

```tsx
onValueChange={(v) => { setStatusFilter(v as WithdrawalStatus | "ALL"); setPage(1); }}
```

Replace with (page reset is now owned by the hook via `onPageChange(1)`, but `statusFilter` changing should also reset):

```tsx
onValueChange={(v) => {
  setStatusFilter(v as WithdrawalStatus | "ALL");
  server.tableProps.onPageChange(1);
}}
```

- [ ] **Step 6: Update the `<DataTable>` usage**

Find:

```tsx
            <DataTable columns={columns} data={filteredWithdrawals} />
```

Replace with:

```tsx
            <DataTable
              columns={columns}
              data={filteredWithdrawals}
              {...server.tableProps}
              serverPage={pagination?.page ?? 1}
              serverTotalPages={pagination?.totalPages ?? 1}
              serverTotal={pagination?.total ?? 0}
              serverLoading={loading}
            />
```

- [ ] **Step 7: Remove the manual pagination block**

Find and delete:

```tsx
            {pagination.totalPages > 1 && (
                <div className="flex items-center justify-between pt-4">
                    <p className="text-sm text-muted-foreground">
                        Page {page} of {pagination.totalPages}
                    </p>
                    <div className="flex gap-2">
                        <Button variant="outline" size="sm" className="text-muted-foreground" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>
                            Previous
                        </Button>
                        <Button variant="outline" size="sm" className="text-muted-foreground" disabled={page >= pagination.totalPages} onClick={() => setPage(p => p + 1)}>
                            Next
                        </Button>
                    </div>
                </div>
            )}
```

- [ ] **Step 8: Commit**

```bash
git add app/\(dashboard\)/mobile-banking/cardless-withdrawals/page.tsx
git commit -m "feat(cardless-withdrawals): migrate to server-side pagination with useServerTable"
```

---

### Task 7: Migrate KYC page

**Files:**
- Modify: `app/(dashboard)/wallet/kyc/page.tsx`

> **Note:** The KYC resolver does not currently accept `dateFrom`/`dateTo`. The date-range filter on this page continues to filter client-side on the loaded page after this migration. Adding date filters to the KYC resolver is a separate follow-up task.

- [ ] **Step 1: Add the `useServerTable` import**

After the last import, add:

```ts
import { useServerTable } from "@/hooks/use-server-table";
```

- [ ] **Step 2: Replace `const [page, setPage]` with the hook**

Find:

```ts
  const [page, setPage] = useState(1);
```

Replace with:

```ts
  const server = useServerTable(20);
```

- [ ] **Step 3: Add `$search`, `$page`, `$pageSize` to the GraphQL query document**

Find `PENDING_KYC_QUERY`. Replace:

```ts
const PENDING_KYC_QUERY = gql`
  query PendingKycVerifications($page: Int, $pageSize: Int) {
    pendingKycVerifications(page: $page, pageSize: $pageSize) {
```

With:

```ts
const PENDING_KYC_QUERY = gql`
  query PendingKycVerifications($page: Int, $pageSize: Int, $search: String) {
    pendingKycVerifications(page: $page, pageSize: $pageSize, search: $search) {
```

- [ ] **Step 4: Update `useQuery` variables**

Find:

```ts
  const { data, loading, error, refetch } = useQuery(PENDING_KYC_QUERY, {
    variables: { page, pageSize: 20 },
  });
```

Replace with:

```ts
  const { data, loading, error, refetch } = useQuery(PENDING_KYC_QUERY, {
    variables: { ...server.vars },
  });
```

- [ ] **Step 5: Update the `<DataTable>` usage**

Find:

```tsx
          <DataTable
            data={filteredKycRecords}
            columns={columns}
            initialSortKey="created"
            pageSize={20}
            showRowNumbers
            rowNumberHeader={translate("common.table.columns.index")}
          />
```

Replace with:

```tsx
          <DataTable
            data={filteredKycRecords}
            columns={columns}
            showRowNumbers
            rowNumberHeader={translate("common.table.columns.index")}
            {...server.tableProps}
            serverPage={pagination?.page ?? 1}
            serverTotalPages={pagination?.totalPages ?? 1}
            serverTotal={pagination?.total ?? 0}
            serverLoading={loading}
          />
```

- [ ] **Step 6: Remove the manual pagination block**

Find and delete:

```tsx
          {pagination.totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 mt-6">
              <Button
                variant="outline"
                size="sm"
                disabled={page === 1}
                onClick={() => setPage(page - 1)}
              >
                {translate("common.table.previous")}
              </Button>
              <span className="text-sm text-muted-foreground">
                {translate("common.table.page")} {page} {translate("common.table.of")} {pagination.totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={page === pagination.totalPages}
                onClick={() => setPage(page + 1)}
              >
                {translate("common.table.next")}
              </Button>
            </div>
          )}
```

- [ ] **Step 7: Commit**

```bash
git add app/\(dashboard\)/wallet/kyc/page.tsx
git commit -m "feat(kyc): migrate to server-side pagination with useServerTable"
```

---

## Final Verification

- [ ] Run the full test suite:

```bash
npx vitest run
```

Expected: all existing tests pass + 8 new tests pass (4 hook + 4 DataTable server-mode)

- [ ] Start the dev server and manually verify each page:
  - Registration requests: type in search box → network request fires with `search` variable after 300ms
  - Registration requests: change rows-per-page → network request fires with new `pageSize`
  - Cardless withdrawals: same search and page-size checks
  - KYC: same checks
  - Any client-paginated page (e.g. roles, billers): confirm existing behaviour unchanged

# Server-Paginated Table Standardisation Design

## Goal

Standardise all server-paginated admin tables so they always load exactly one page of data from the server, and apply all filtering (search, status, date range) server-side using the page size the user has set in the table.

## Architecture

Three layers of change:

1. **`useServerTable` hook** — owns pagination and search state, debounces search, exposes query variables and DataTable props.
2. **DataTable server-mode** — new optional props that, when present, disable client-side filtering/sorting/pagination and drive the table from server values instead.
3. **Resolver additions** — `cardlessWithdrawals` and `pendingKycVerifications` resolvers gain `search: String` support. `registrationRequests` already has it.

## Scope

### New file
- `hooks/use-server-table.ts`

### Modified files
- `components/data-table.tsx`
- `lib/graphql/schema/resolvers/cardlessWithdrawal.ts`
- `lib/graphql/schema/typeDefs/cardlessWithdrawal.ts` (or wherever the typedef lives)
- `lib/graphql/schema/resolvers/mobileUserKyc.ts`
- `lib/graphql/schema/typeDefs/mobileUserKyc.ts`
- `app/(dashboard)/mobile-banking/registration-requests/page.tsx`
- `app/(dashboard)/mobile-banking/cardless-withdrawals/page.tsx`
- `app/(dashboard)/wallet/kyc/page.tsx`

### Excluded
- `checkbook-requests/page.tsx` — uses a REST API; search would require a separate REST endpoint change.
- `system/forms/page.tsx` and `system/app-screens/page.tsx` — page hardcoded to 1 but no search need right now.

---

## Layer 1: `useServerTable` Hook

**File:** `hooks/use-server-table.ts`

```ts
export function useServerTable(defaultPageSize = 20) {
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
    vars: { page, pageSize, search: debouncedSearch || undefined },
    tableProps: {
      onSearch: setSearch,
      onPageChange: setPage,
      onPageSizeChange: handlePageSizeChange,
    },
  };
}
```

**Behaviour:**
- Search debounced at 300ms; resets `page` to 1 on new search term.
- Changing `pageSize` resets `page` to 1.
- `vars.search` is `undefined` (not empty string) when blank — prevents sending `search: ""` to the resolver.
- Hook does not own the query. Pages call `useQuery` with `{ ...server.vars, ...localFilters }`.

**Page integration pattern:**

```tsx
const server = useServerTable(20);
const { data, loading } = useQuery(QUERY, {
  variables: { ...server.vars, status: statusFilter, dateFrom, dateTo },
});
const pagination = data?.someQuery?.pagination;

<DataTable
  data={data?.someQuery?.data ?? []}
  columns={columns}
  {...server.tableProps}
  serverPage={pagination?.page ?? 1}
  serverTotalPages={pagination?.totalPages ?? 1}
  serverTotal={pagination?.total ?? 0}
  serverLoading={loading}
/>
```

---

## Layer 2: DataTable Server-Mode Props

**File:** `components/data-table.tsx`

### New props added to `DataTableProps<T>`

```ts
onSearch?: (query: string) => void;
onPageChange?: (page: number) => void;
onPageSizeChange?: (size: number) => void;
serverPage?: number;
serverTotalPages?: number;
serverTotal?: number;
serverLoading?: boolean;
```

### Server mode detection

```ts
const isServerMode = !!onSearch || !!onPageChange;
```

No explicit flag required. All existing behaviour is unchanged when these props are absent — zero breaking changes to client-paginated pages.

### Behaviour when server mode is active

| Feature | Client mode (unchanged) | Server mode |
|---------|------------------------|-------------|
| Search input | sets local `search` state | calls `onSearch(value)` |
| `filteredAndSorted` memo | filters + sorts `data` | returns `data` as-is |
| Column sort arrows | shown | hidden |
| Page-size input | sets `pageSizeState` | calls `onPageSizeChange(size)` |
| Pagination bar | uses computed `total/totalPages` | uses `serverPage/serverTotalPages/serverTotal` |
| Previous/Next/Go-to | sets local `page` | calls `onPageChange(page)` |
| Loading indicator | none | subtle opacity on table body when `serverLoading` is true |

### Loading state

When `serverLoading` is true, the `<TableBody>` receives `className="... opacity-50 pointer-events-none"` to indicate data is refreshing without hiding it.

---

## Layer 3: Resolver Additions

### `cardlessWithdrawals`

**Typedef change:** Add `search: String` to the `cardlessWithdrawals` query args.

**Service change** (`CardlessWithdrawalService.getAll`): Add `search?: string` to the filters type and apply it:

```ts
if (filters.search) {
  where.OR = [
    { reference: { contains: filters.search, mode: "insensitive" } },
    { accountNumber: { contains: filters.search, mode: "insensitive" } },
    { mobileUser: { username: { contains: filters.search, mode: "insensitive" } } },
    { mobileUser: { phoneNumber: { contains: filters.search, mode: "insensitive" } } },
  ];
}
```

**Resolver change:** Pass `search: args.search` through to the service call.

### `pendingKycVerifications`

**Typedef change:** Add `search: String` to the `pendingKycVerifications` query args.

**Resolver change:** Add `search?: string` to args type and apply:

```ts
if (args.search) {
  (where as any).mobileUser = {
    context: "WALLET",
    OR: [
      { username: { contains: args.search, mode: "insensitive" } },
      { phoneNumber: { contains: args.search, mode: "insensitive" } },
    ],
  };
}
```

Note: KYC records themselves have no user-identifying text fields; search targets the related `mobileUser`.

### `registrationRequests`

No resolver change required. The resolver already accepts and applies `search: String` across 6 fields. Only the frontend query document needs `$search: String` added to its variables.

---

## Page Migrations

Each page gets the same treatment:

1. Replace `const [page, setPage] = useState(1)` with `const server = useServerTable(20)`.
2. Add `$search: String` to the GraphQL query document (and `$page: Int`, `$pageSize: Int` if missing).
3. Merge `server.vars` into `useQuery` variables alongside existing local filters.
4. Spread `server.tableProps` + server pagination values onto `<DataTable>`.
5. Remove `searchableKeys` prop from DataTable (server handles search now).
6. Remove the manual Previous/Next pagination block at the bottom of each page (DataTable server-mode renders it).
7. Keep all existing local filter state untouched: `statusFilter`, `dateFrom`, `dateTo`.

### registration-requests/page.tsx
- Remove `searchableKeys` and `searchPlaceholder` from DataTable.
- Add `$search: String` to query document.
- Remove manual pagination block.

### cardless-withdrawals/page.tsx
- Add `$search: String` to query document.
- Remove manual pagination block.

### wallet/kyc/page.tsx
- Add `$search: String`, `$page: Int`, `$pageSize: Int` to query document (currently omitted).
- Remove manual pagination block.

---

## Testing

- Unit tests for `useServerTable`: debounce resets page, pageSize change resets page, `vars.search` is undefined when blank.
- Unit tests for DataTable server-mode: renders data as-is, calls `onSearch` on input, calls `onPageChange` on Next, shows loading opacity.
- Each migrated page: smoke test that `$search` variable is passed to the query when search box is typed in.

---

## Non-Goals

- Checkbook requests (REST API — out of scope).
- Forms and app-screens pages (no search requirement right now).
- Server-side sorting (not requested; sort arrows hidden in server mode).
- Infinite scroll / cursor-based pagination (not applicable here).

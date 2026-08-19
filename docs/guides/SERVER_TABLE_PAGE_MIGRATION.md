# ServerTablePage Migration Guide

> **For agentic workers:** This guide is self-contained. Follow every section in order. Do not skip the classification step — migrating the wrong pattern will produce broken code.

## What This Migration Does

Replaces the ~350-line boilerplate pattern (`useServerTable` + manual date state + `TablePageCard` + `DataTable` wiring + inline filter bar) with:

- **`useServerTablePage()`** — hook that owns pagination, search, and primary date range state
- **`<ServerTablePage<T> />`** — generic component that owns the page frame: refresh button, export buttons, filter bar, DataTable server wiring

The reference implementation is `app/(dashboard)/mobile-banking/checkbook-requests/page.tsx`.

---

## Scope: Which Pages to Migrate

**In scope:** Pages that import `useServerTable` from `@/hooks/use-server-table`.

**Out of scope:** Pages that use only `TablePageCard` + a client-side `DataTable` with no `useServerTable`. These are client-paginated tables and the pattern does not apply.

Quick check to identify remaining targets:
```bash
grep -rl "useServerTable\b" app/ --include="*.tsx"
```

---

## New API Quick Reference

### `useServerTablePage(options?: { defaultPageSize?: number })`

```ts
// Returns:
{
  vars: {
    page: number;
    pageSize: number;
    search: string | undefined;
    dateFrom: string | undefined;  // ISO string, UTC midnight, ready for GQL DateTime
    dateTo: string | undefined;    // ISO string, 23:59:59.999Z, ready for GQL DateTime
  };
  tableProps: {
    page: number;
    pageSize: number;
    onPageChange: (page: number) => void;
    onPageSizeChange: (size: number) => void;
    onSearch: (query: string) => void;
    dateFrom: string;   // YYYY-MM-DD display value
    dateTo: string;     // YYYY-MM-DD display value
    onDateFromChange: (v: string) => void;
    onDateToChange: (v: string) => void;
    onResetDateRange: () => void;
  };
}
```

Key facts:
- Initialises date range to current month (same as all existing pages)
- `vars.dateFrom`/`vars.dateTo` are `undefined` when empty, ISO strings when set
- `tableProps.dateFrom`/`dateTo` are `YYYY-MM-DD` strings for display inputs
- Calling any date handler automatically resets page to 1

### `<ServerTablePage<T> />`

```tsx
<ServerTablePage
  table={table.tableProps}          // from useServerTablePage
  title={<ReactNode />}
  data={T[] | undefined}
  loading={boolean}
  error={string | undefined}
  onRefetch={() => void refetch()}
  pagination={{ page, totalPages, total }}  // narrow to these 3 fields only
  columns={DataTableColumn<T>[]}
  rowNumberHeader={string}                  // optional
  searchableKeys={string[]}                 // optional
  searchPlaceholder={string}                // optional
  filters={FilterConfig[]}                  // optional
  exportable                                // boolean, enables export buttons
  exportColumns={ExportColumn<T>[]}         // required when exportable
  exportFilename={string}                   // required when exportable
  exportPdfTitle={string}                   // optional
  controls={<ReactNode />}                  // optional extra controls (beside Refresh)
/>
```

### `FilterConfig` types

```ts
// Date range — uses hook state (primary pattern, no extra state needed)
{ type: "date-range" }

// Date range with label
{ type: "date-range", label: "Requested Date" }

// Date range with controlled state (secondary date ranges only)
{
  type: "date-range",
  dateFrom: string,
  dateTo: string,
  onDateFromChange: (v: string) => void,
  onDateToChange: (v: string) => void,
  onReset: () => void,
}

// Select dropdown
{
  type: "select",
  value: string,
  options: { value: string; label: string }[],
  onChange: (v: string) => void,   // must also call table.tableProps.onPageChange(1)
  placeholder?: string,
  width?: string,                  // e.g. "w-[160px]" (default), "w-[200px]"
}
```

---

## Page Inventory (Remaining Migrations)

Classify each page before migrating using the rules in the next section.

| Page | Pattern | Notes |
|------|---------|-------|
| `app/(dashboard)/admin-users/page.tsx` | No dates | No date filtering |
| `app/(dashboard)/mobile-banking/cardless-withdrawals/page.tsx` | Client-side dates | Dates in `useMemo`, not GQL |
| `app/(dashboard)/mobile-banking/registration-requests/page.tsx` | Standard | Dates → GQL as `dateFrom`/`dateTo` |
| `app/(dashboard)/mobile-users/page.tsx` | Standard | Dates → GQL as `dateFrom`/`dateTo` |
| `app/(dashboard)/system/audit-logs/page.tsx` | Renamed GQL vars | Dates → GQL as `startDate`/`endDate` |
| `app/(dashboard)/system/login-attempts/page.tsx` | Client-side dates | Dates in `useMemo`, not GQL |
| `app/(dashboard)/wallet/kyc/page.tsx` | Client-side dates | Dates in `useMemo`, not GQL |

---

## Step 1: Classify the Page

Read the target page and answer:

**Q1: Does the GQL query accept `$dateFrom`/`$dateTo` (or similar) variables?**

Look at the `gql` template for `$dateFrom`, `$dateTo`, `$startDate`, `$endDate`, or similar DateTime parameters.

**Q2: Are dates used in a `useMemo` to filter rows locally?**

Look for `useMemo` that reads `dateFrom`/`dateTo` state and filters the data array.

| Q1 | Q2 | Pattern |
|----|-----|---------|
| Yes, named `dateFrom`/`dateTo` | No | **Standard** |
| Yes, named differently | No | **Renamed GQL vars** |
| No | Yes | **Client-side dates** |
| No | No | **No dates** |

---

## Step 2: Migration by Pattern

### Pattern A — Standard (dates → GQL as `dateFrom`/`dateTo`)

Reference: `checkbook-requests/page.tsx`

**Remove these imports:**
```tsx
import { useServerTable } from "@/hooks/use-server-table";
import { useDisplayData } from "@/hooks/use-display-data";
import { TablePageCard } from "@/components/ui/table-page-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ExportButtons } from "@/components/ui/export-buttons";  // if present
import { getCurrentMonthRange } from "@/lib/utils";
import { RefreshCw } from "lucide-react";  // only if used only for refresh button
```

**Add these imports:**
```tsx
import { ServerTablePage, type FilterConfig } from "@/components/ui/server-table-page";
import { useServerTablePage } from "@/hooks/use-server-table-page";
```

**Remove this state:**
```tsx
// DELETE all of these:
const defaultRange = getCurrentMonthRange();
const [dateFrom, setDateFrom] = useState(defaultRange.from);
const [dateTo, setDateTo] = useState(defaultRange.to);
const server = useServerTable();
```

**Replace with:**
```tsx
const table = useServerTablePage();
```

**Update `useQuery` variables:**
```tsx
// BEFORE:
variables: {
  ...server.vars,
  dateFrom: dateFrom ? new Date(dateFrom).toISOString() : undefined,
  dateTo: dateTo ? new Date(dateTo + "T23:59:59.999Z").toISOString() : undefined,
  // ... other filters
}

// AFTER: table.vars already contains ISO-formatted dateFrom/dateTo
variables: {
  ...table.vars,
  // ... other filters
}
```

**Replace the return JSX:**

```tsx
// BEFORE:
return (
  <TablePageCard
    title={...}
    controls={
      <div>
        <Button onClick={() => void refetch()} ...>Refresh</Button>
        <ExportButtons ... />
      </div>
    }
    error={errorMessage}
  >
    <DataTable
      {...server.tableProps}
      columns={columns}
      data={displayData}
      showRowNumbers
      serverPage={cbPage?.page ?? 1}
      serverTotalPages={cbPage?.totalPages ?? 1}
      serverTotal={cbPage?.total ?? 0}
      serverLoading={loading && !hasData}
      filters={<div>...inline filter JSX...</div>}
    />
  </TablePageCard>
);

// AFTER:
const filters: FilterConfig[] = [
  { type: "date-range" },
  {
    type: "select",
    value: myFilter,
    options: [...],
    onChange: (v) => { setMyFilter(v); table.tableProps.onPageChange(1); },
  },
];

return (
  <ServerTablePage
    table={table.tableProps}
    title={...}
    data={data?.thing?.items}
    loading={loading}
    error={error?.message}
    onRefetch={() => void refetch()}
    pagination={cbPage ? { page: cbPage.page, totalPages: cbPage.totalPages, total: cbPage.total } : undefined}
    columns={columns}
    rowNumberHeader={translate("common.table.columns.index")}
    exportable
    exportColumns={[...]}
    exportFilename={`my-page-${new Date().toISOString().split("T")[0]}`}
    exportPdfTitle={translate("myPage.title")}
    filters={filters}
  />
);
```

---

### Pattern B — Renamed GQL vars

Same as Pattern A except the `useQuery` variables mapping:

```tsx
// The GQL query uses $startDate/$endDate instead of $dateFrom/$dateTo
variables: {
  limit: table.vars.pageSize,
  offset: (table.vars.page - 1) * table.vars.pageSize,
  search: table.vars.search,
  startDate: table.vars.dateFrom,   // table.vars.dateFrom is already ISO
  endDate: table.vars.dateTo,       // table.vars.dateTo is already ISO
  // ... other filters
}
```

**Do not** manually convert with `new Date(...).toISOString()` — `table.vars.dateFrom`/`dateTo` are already ISO strings (or `undefined`).

---

### Pattern C — Client-side dates (`useMemo` filter)

These pages load all data from GQL and filter locally. The dates are NOT query variables.

**Replace state:**
```tsx
// BEFORE:
const server = useServerTable();
const defaultRange = getCurrentMonthRange();
const [dateFrom, setDateFrom] = useState(defaultRange.from);
const [dateTo, setDateTo] = useState(defaultRange.to);

// AFTER:
const table = useServerTablePage();
// No separate date state needed — use table.tableProps.dateFrom / table.tableProps.dateTo
```

**Update `useQuery` — pagination only, no dates:**
```tsx
// BEFORE:
variables: { ...server.vars }

// AFTER: spread table.vars (the dateFrom/dateTo fields are extra but harmless for GQL
//        queries that don't declare those variables — Apollo ignores unknown variables)
variables: { ...table.vars }
// OR if you want to be explicit:
variables: { page: table.vars.page, pageSize: table.vars.pageSize, search: table.vars.search }
```

**Update the `useMemo` filter to use hook state:**
```tsx
// BEFORE:
const filteredRows = useMemo(() => {
  if (!dateFrom && !dateTo) return rows;
  const from = dateFrom ? new Date(dateFrom) : null;
  const to = dateTo ? new Date(dateTo) : null;
  return rows.filter((row) => {
    const d = new Date(row.createdAt);
    if (from && d < from) return false;
    if (to && d > to) return false;
    return true;
  });
}, [rows, dateFrom, dateTo]);

// AFTER: use table.tableProps.dateFrom / table.tableProps.dateTo
const filteredRows = useMemo(() => {
  const { dateFrom, dateTo } = table.tableProps;
  if (!dateFrom && !dateTo) return rows;
  const from = dateFrom ? new Date(dateFrom) : null;
  const to = dateTo ? new Date(dateTo + "T23:59:59.999Z") : null;
  return rows.filter((row) => {
    const d = new Date(row.createdAt);
    if (from && d < from) return false;
    if (to && d > to) return false;
    return true;
  });
}, [rows, table.tableProps.dateFrom, table.tableProps.dateTo]);
```

**Pass `data={filteredRows}` to `ServerTablePage`** (not the raw GQL data).

---

### Pattern D — No dates

Same as Pattern A but omit:
- Any date range filter in `filters`
- `exportable` / `exportColumns` / `exportFilename` if the page has no export

```tsx
const table = useServerTablePage();

// useQuery with only pagination/search:
variables: {
  page: table.vars.page,
  pageSize: table.vars.pageSize,
  search: table.vars.search,
  // ...other filters
}

// No filters array needed if there are no select filters either
return (
  <ServerTablePage
    table={table.tableProps}
    title={...}
    data={data?.thing?.items}
    loading={loading}
    error={error?.message}
    onRefetch={() => void refetch()}
    pagination={cbPage ? { page: cbPage.page, totalPages: cbPage.totalPages, total: cbPage.total } : undefined}
    columns={columns}
  />
);
```

---

## Step 3: Handle Select Filters

Every select filter `onChange` **must** reset to page 1:

```tsx
{
  type: "select",
  value: myFilter,
  options: [...],
  onChange: (v) => {
    setMyFilter(v as MyFilterType);
    table.tableProps.onPageChange(1);   // ← required
  },
}
```

If the original page called `server.tableProps.onPageChange(1)` in the filter handlers, replace `server` with `table`.

---

## Step 4: Pagination Prop

Always narrow the GQL response object to exactly 3 fields. Do not pass the whole connection object:

```tsx
// ✅ Correct
pagination={cbPage ? { page: cbPage.page, totalPages: cbPage.totalPages, total: cbPage.total } : undefined}

// ❌ Wrong — passes extra fields (pageSize, etc.) silently
pagination={cbPage}
```

---

## Step 5: ExportColumns

If the page had `ExportButtons`, move the `columns` array into the `exportColumns` prop and remove the separate `ExportButtons` import:

```tsx
// BEFORE:
<ExportButtons
  data={requests ?? []}
  filename="my-page-export"
  pdfTitle="My Page"
  columns={[
    { header: "Name", accessor: (r) => r.name },
  ]}
/>

// AFTER (on ServerTablePage):
exportable
exportColumns={[
  { header: "Name", accessor: (r) => r.name },
]}
exportFilename="my-page-export"
exportPdfTitle="My Page"
```

If the page has **no export**, omit `exportable` entirely (do not pass `exportable={false}`).

---

## Step 6: Suspense Wrapper

Pages that use `useSearchParams()` **must** keep the `Suspense` wrapper at the page level. Do not remove it.

If the page does NOT use `useSearchParams`, no `Suspense` is required — but it does not hurt to leave it.

---

## Step 7: Verify

After migrating each page, run:

```bash
# 1. TypeScript — should produce no output for the migrated file
npx tsc --noEmit 2>&1 | grep "path/to/page"

# 2. Full test suite — all tests must pass
npx vitest run

# 3. Confirm deleted imports are gone
grep -n "useServerTable\b\|TablePageCard\|useDisplayData\|getCurrentMonthRange" path/to/page.tsx
# Expected: no output
```

---

## Common Mistakes

| Mistake | Symptom | Fix |
|---------|---------|-----|
| Passing `cbPage` directly to `pagination` | Extra GQL fields leak through TypeScript structural subtyping | Always narrow: `{ page: cbPage.page, totalPages: cbPage.totalPages, total: cbPage.total }` |
| Manually converting dates with `new Date(dateFrom).toISOString()` | Double-conversion — `table.vars.dateFrom` is already ISO | Use `table.vars.dateFrom` directly |
| Forgetting `table.tableProps.onPageChange(1)` in select filter `onChange` | Page stays on wrong page after filter change | Add it to every `onChange` |
| Leaving `useDisplayData` call in the page | Page now owns display data that component manages | Remove; `ServerTablePage` calls `useDisplayData` internally |
| Passing `data={displayData}` instead of raw GQL data | `displayData` is stale-safe but now managed by the component | Pass raw `data?.thing?.items` — the component handles stable display |
| Keeping `useServerTable` alongside `useServerTablePage` | Both manage `page` state independently | Remove `useServerTable` entirely |
| Not updating `useMemo` deps in Pattern C | `filteredRows` doesn't recompute when dates change | Change deps from `[rows, dateFrom, dateTo]` to `[rows, table.tableProps.dateFrom, table.tableProps.dateTo]` |

---

## Checklist per Page

Copy and complete for each migration:

```
Page: _______________

- [ ] Pattern classified (A / B / C / D)
- [ ] Old imports removed: useServerTable, TablePageCard, useDisplayData, getCurrentMonthRange, Input (date), Select/…, ExportButtons, Button (refresh only), RefreshCw (if refresh-only)
- [ ] New imports added: ServerTablePage, FilterConfig, useServerTablePage
- [ ] Date state replaced with table = useServerTablePage()
- [ ] useQuery variables updated (table.vars spread or mapped)
- [ ] Pattern C only: useMemo updated to use table.tableProps.dateFrom/dateTo
- [ ] Return JSX replaced with <ServerTablePage />
- [ ] pagination narrowed to { page, totalPages, total }
- [ ] All select filter onChange handlers call table.tableProps.onPageChange(1)
- [ ] ExportColumns moved to exportColumns prop (or exportable omitted)
- [ ] TypeScript check passes (no errors in this file)
- [ ] npx vitest run — all tests pass
```

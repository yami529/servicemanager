# ServerTablePage — Reusable Server-Paginated Table Pattern

## Goal

Eliminate the ~350 lines of boilerplate repeated across every server-paginated dashboard page by providing a companion hook + generic component that owns all common infrastructure: pagination wiring, date range state, refresh button, export buttons, and `DataTable` server props.

## Scope

Server-paginated pages only (~30 pages that use `useServerTable` + GraphQL). Client-side tables (billers, endpoints, etc.) are out of scope.

## Architecture

Two new units:

1. **`hooks/use-server-table-page.ts`** — companion hook that manages page, pageSize, and primary date range state. Returns `vars` (spread into `useQuery` variables) and `tableProps` (passed to the component).

2. **`components/ui/server-table-page.tsx`** — generic component `ServerTablePage<T>` that renders the full page frame: `TablePageCard`, refresh button, export buttons, config-driven filter bar, and `DataTable` with server pagination wired.

The caller owns the GraphQL query, column definitions, extra filter state, and row action handlers. Everything else lives inside the abstraction.

---

## Hook: `useServerTablePage`

**File:** `hooks/use-server-table-page.ts`

**Signature:**
```ts
function useServerTablePage(options?: { defaultPageSize?: number }): {
  vars: TablePageVars;
  tableProps: TablePageState;
}
```

**`TablePageVars`** — spread directly into `useQuery` variables:
```ts
export interface TablePageVars {
  page: number;
  pageSize: number;
  dateFrom: string | undefined;  // ISO string, ready for GraphQL
  dateTo: string | undefined;    // ISO string with T23:59:59.999Z applied
}
```

**`TablePageState`** — passed as the `table` prop to `ServerTablePage`:
```ts
export interface TablePageState {
  page: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  dateFrom: string;          // YYYY-MM-DD for display inputs
  dateTo: string;            // YYYY-MM-DD for display inputs
  onDateFromChange: (v: string) => void;
  onDateToChange: (v: string) => void;
  onResetDateRange: () => void;
}
```

**Behaviour:**
- Wraps existing `useServerTable` internally — no duplicate pagination logic
- Initialises date range to current month (matches all existing pages)
- `vars.dateTo` automatically appends `T23:59:59.999Z` before returning so callers never need to do this manually
- `vars.dateFrom` / `vars.dateTo` are `undefined` when the input is empty

---

## Component: `ServerTablePage<T>`

**File:** `components/ui/server-table-page.tsx`

**Props:**
```ts
export interface ServerTablePageProps<T> {
  // From hook
  table: TablePageState;

  // Query results — caller owns the query
  data: T[] | undefined;
  loading: boolean;
  error?: string;
  onRefetch: () => void;
  pagination?: { page: number; totalPages: number; total: number };

  // Identity
  title: React.ReactNode;

  // Columns
  columns: DataTableColumn<T>[];
  rowNumberHeader?: string;

  // Config-driven filters (see FilterConfig below)
  filters?: FilterConfig[];

  // Export — exportColumns + exportFilename are required when exportable is true (enforced via discriminated union or runtime guard)
  exportable?: boolean;
  exportColumns?: ExportColumn<T>[];
  exportFilename?: string;
  exportPdfTitle?: string;

  // Escape hatch for one-off controls alongside Refresh + Export
  controls?: React.ReactNode;
}
```

**Internal behaviour:**
- Calls `useDisplayData(data)` internally — callers never import that hook
- `serverLoading = loading && !hasData` — skeleton only on first load
- Refresh button always rendered in controls (wired to `onRefetch`)
- `ExportButtons` rendered in controls when `exportable={true}`
- `DataTable` server pagination props (`serverPage`, `serverTotalPages`, `serverTotal`, `serverLoading`) wired from `table` + `pagination`

---

## Filter Config

**File:** `components/ui/server-table-page.tsx` (exported types)

```ts
export type DateRangeFilterConfig = {
  type: "date-range";
  label?: string;              // e.g. "Requested Date", "Approved Date"
  // Omit → uses hook's built-in state (primary date range)
  // Provide → fully controlled by caller (secondary date ranges)
  dateFrom?: string;
  dateTo?: string;
  onDateFromChange?: (v: string) => void;
  onDateToChange?: (v: string) => void;
  onReset?: () => void;
};

export type SelectFilterConfig = {
  type: "select";
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
  placeholder?: string;
  width?: string;              // defaults to "w-[160px]"
};

export type FilterConfig = DateRangeFilterConfig | SelectFilterConfig;
```

**Rendering rules:**
- Filters render in array order — callers control placement
- `type: "date-range"` with no controlled props → uses `table.dateFrom/dateTo/onDateFromChange/onDateToChange/onResetDateRange`
- `type: "date-range"` with controlled props → uses those values; hook state is ignored for this entry
- Multiple `date-range` entries are valid (one hook-managed, rest caller-managed)
- Pages without date filtering simply omit the `date-range` entry
- `onChange` for select filters is the caller's responsibility to also call `table.onPageChange(1)` to reset pagination

---

## Call Site Pattern

After migration, a typical server-paginated page looks like:

```tsx
function CheckbookRequestsTable() {
  const { translate } = useI18n();
  const { hasPermission } = usePermissions();
  const searchParams = useSearchParams();

  const [statusFilter, setStatusFilter] = useState<CheckbookRequestStatus | "ALL">("ALL");
  const [collectionPointFilter, setCollectionPointFilter] = useState("ALL");

  const table = useServerTablePage();

  const { data, loading, error, refetch } = useQuery(GET_CHECKBOOK_REQUESTS, {
    variables: {
      ...table.vars,
      filter: {
        ...(statusFilter !== "ALL" ? { status: statusFilter } : {}),
        ...(collectionPointFilter !== "ALL" ? { collectionPoint: collectionPointFilter } : {}),
      },
    },
  });

  const columns: DataTableColumn<CheckbookRequest>[] = [...];

  return (
    <ServerTablePage
      table={table.tableProps}
      title={<><BookOpen className="h-6 w-6" /><span>{translate("checkbook.title")}</span></>}
      data={data?.checkbookRequests?.requests}
      loading={loading}
      error={error?.message}
      onRefetch={() => void refetch()}
      pagination={data?.checkbookRequests}
      columns={columns}
      rowNumberHeader={translate("common.table.columns.index")}
      exportable
      exportColumns={[...]}
      exportFilename={`checkbook-requests-${new Date().toISOString().split("T")[0]}`}
      exportPdfTitle={translate("checkbook.title")}
      filters={[
        { type: "date-range", label: translate("checkbook.labels.requestedDate") },
        {
          type: "select",
          value: statusFilter,
          options: [{ value: "ALL", label: "All" }, ...statusOptions],
          onChange: (v) => { setStatusFilter(v as CheckbookRequestStatus | "ALL"); table.tableProps.onPageChange(1); },
          width: "w-[160px]",
        },
        {
          type: "select",
          value: collectionPointFilter,
          options: [{ value: "ALL", label: translate("common.table.allCollectionPoints") }, ...collectionPointOptions],
          onChange: (v) => { setCollectionPointFilter(v); table.tableProps.onPageChange(1); },
          width: "w-[180px]",
        },
      ]}
    />
  );
}

export default function CheckbookRequestsPage() {
  return (
    <Suspense fallback={<RefreshCw className="h-8 w-8 animate-spin" />}>
      <CheckbookRequestsTable />
    </Suspense>
  );
}
```

**Line reduction:** ~480 lines → ~120 lines per page.

---

## Files

| Action | Path | Responsibility |
|--------|------|----------------|
| Create | `hooks/use-server-table-page.ts` | Companion hook — pagination + date range state |
| Create | `components/ui/server-table-page.tsx` | Generic page frame component + FilterConfig types |
| Modify | `app/(dashboard)/mobile-banking/checkbook-requests/page.tsx` | Reference migration — validates pattern |

**Unchanged dependencies:**
- `hooks/use-server-table.ts` — used internally by hook
- `hooks/use-display-data.ts` — used internally by component
- `components/ui/table-page-card.tsx` — used internally by component
- `components/ui/export-buttons.tsx` — used internally by component

---

## Migration Strategy

No breaking changes. Existing pages continue working until each is touched. Migration folds into the existing audit remediation plan batches (Tasks 2–7 in `docs/superpowers/plans/2026-05-28-table-audit-remediation.md`) — pages get migrated to `ServerTablePage` at the same time they receive their CAT3/CAT5 fixes.

Order:
1. Build + test hook and component with checkbook-requests (reference implementation)
2. Migrate remaining pages batch by batch alongside audit remediation

---

## What Callers Keep

- GraphQL query definition and `useQuery` call
- Extra filter state (status, type, collection point, etc.)
- Column definitions with accessor functions
- Row action handlers and mutations
- `Suspense` wrapper at the page level (required when `useSearchParams` is used)
- URL param initialisation for filters

# ServerTablePage Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a companion hook + generic component that eliminate ~350 lines of repeated boilerplate across every server-paginated dashboard table page.

**Architecture:** `useServerTablePage()` wraps the existing `useServerTable` hook and adds date range state, returning `vars` (spread into GraphQL query variables) and `tableProps` (passed to the component). `ServerTablePage<T>` renders the full page frame — `TablePageCard`, refresh button, export buttons, config-driven filter bar, and `DataTable` with server pagination wired — calling `useDisplayData` internally. The caller owns only the query, column definitions, and extra filter state.

**Tech Stack:** React, TypeScript, Next.js App Router, Apollo Client, shadcn/ui, Tailwind CSS, Vitest + Testing Library

---

## File Map

| Action | Path | Responsibility |
|--------|------|----------------|
| Create | `hooks/use-server-table-page.ts` | Pagination + date range state; returns `vars` + `tableProps` |
| Create | `__tests__/hooks/use-server-table-page.test.ts` | Hook tests |
| Create | `components/ui/server-table-page.tsx` | Generic page frame; exports `FilterConfig` types |
| Create | `__tests__/components/ui/server-table-page.test.tsx` | Component tests |
| Modify | `app/(dashboard)/mobile-banking/checkbook-requests/page.tsx` | Reference migration |

**Unchanged dependencies (used internally):**
- `hooks/use-server-table.ts`
- `hooks/use-display-data.ts`
- `components/ui/table-page-card.tsx`
- `components/ui/export-buttons.tsx`

---

## Task 1: `useServerTablePage` hook

**Files:**
- Create: `hooks/use-server-table-page.ts`
- Test: `__tests__/hooks/use-server-table-page.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `__tests__/hooks/use-server-table-page.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useServerTablePage } from "@/hooks/use-server-table-page";
import { getCurrentMonthRange } from "@/lib/utils";

describe("useServerTablePage", () => {
  it("initialises with current month date range as YYYY-MM-DD", () => {
    const { result } = renderHook(() => useServerTablePage());
    const range = getCurrentMonthRange();
    expect(result.current.tableProps.dateFrom).toBe(range.from);
    expect(result.current.tableProps.dateTo).toBe(range.to);
  });

  it("vars.dateFrom is an ISO string", () => {
    const { result } = renderHook(() => useServerTablePage());
    expect(result.current.vars.dateFrom).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it("vars.dateTo ends with T23:59:59.999Z", () => {
    const { result } = renderHook(() => useServerTablePage());
    expect(result.current.vars.dateTo).toMatch(/T23:59:59\.999Z$/);
  });

  it("initialises page=1, pageSize=10, search=undefined", () => {
    const { result } = renderHook(() => useServerTablePage());
    expect(result.current.vars.page).toBe(1);
    expect(result.current.vars.pageSize).toBe(10);
    expect(result.current.vars.search).toBeUndefined();
  });

  it("respects defaultPageSize option", () => {
    const { result } = renderHook(() => useServerTablePage({ defaultPageSize: 25 }));
    expect(result.current.vars.pageSize).toBe(25);
  });

  it("onDateFromChange updates tableProps.dateFrom and resets page to 1", () => {
    const { result } = renderHook(() => useServerTablePage());
    act(() => { result.current.tableProps.onPageChange(3); });
    expect(result.current.vars.page).toBe(3);

    act(() => { result.current.tableProps.onDateFromChange("2026-01-01"); });
    expect(result.current.tableProps.dateFrom).toBe("2026-01-01");
    expect(result.current.vars.page).toBe(1);
    expect(result.current.vars.dateFrom).toBe(new Date("2026-01-01").toISOString());
  });

  it("onDateToChange updates tableProps.dateTo and resets page to 1", () => {
    const { result } = renderHook(() => useServerTablePage());
    act(() => { result.current.tableProps.onPageChange(2); });
    act(() => { result.current.tableProps.onDateToChange("2026-01-31"); });
    expect(result.current.tableProps.dateTo).toBe("2026-01-31");
    expect(result.current.vars.page).toBe(1);
    expect(result.current.vars.dateTo).toBe("2026-01-31T23:59:59.999Z");
  });

  it("vars.dateFrom is undefined when dateFrom is empty string", () => {
    const { result } = renderHook(() => useServerTablePage());
    act(() => { result.current.tableProps.onDateFromChange(""); });
    expect(result.current.vars.dateFrom).toBeUndefined();
  });

  it("vars.dateTo is undefined when dateTo is empty string", () => {
    const { result } = renderHook(() => useServerTablePage());
    act(() => { result.current.tableProps.onDateToChange(""); });
    expect(result.current.vars.dateTo).toBeUndefined();
  });

  it("onResetDateRange restores current month range and resets page to 1", () => {
    const { result } = renderHook(() => useServerTablePage());
    act(() => {
      result.current.tableProps.onDateFromChange("2025-01-01");
      result.current.tableProps.onPageChange(5);
    });
    act(() => { result.current.tableProps.onResetDateRange(); });
    const range = getCurrentMonthRange();
    expect(result.current.tableProps.dateFrom).toBe(range.from);
    expect(result.current.tableProps.dateTo).toBe(range.to);
    expect(result.current.vars.page).toBe(1);
  });

  it("tableProps exposes onPageChange that advances page", () => {
    const { result } = renderHook(() => useServerTablePage());
    act(() => { result.current.tableProps.onPageChange(4); });
    expect(result.current.vars.page).toBe(4);
  });

  it("tableProps exposes onPageSizeChange that resets page to 1", () => {
    const { result } = renderHook(() => useServerTablePage());
    act(() => { result.current.tableProps.onPageChange(3); });
    act(() => { result.current.tableProps.onPageSizeChange(50); });
    expect(result.current.vars.pageSize).toBe(50);
    expect(result.current.vars.page).toBe(1);
  });
});
```

- [ ] **Step 2: Run tests — verify they fail**

```bash
cd /subsystem/home/jimmykamanga/Documents/Play/service_manager
npx vitest run __tests__/hooks/use-server-table-page.test.ts
```

Expected: `Cannot find module '@/hooks/use-server-table-page'`

- [ ] **Step 3: Implement the hook**

Create `hooks/use-server-table-page.ts`:

```ts
import { useState } from "react";
import { useServerTable } from "@/hooks/use-server-table";
import { getCurrentMonthRange } from "@/lib/utils";

export interface TablePageVars {
  page: number;
  pageSize: number;
  search: string | undefined;
  dateFrom: string | undefined;
  dateTo: string | undefined;
}

export interface TablePageState {
  page: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  onSearch: (query: string) => void;
  dateFrom: string;
  dateTo: string;
  onDateFromChange: (v: string) => void;
  onDateToChange: (v: string) => void;
  onResetDateRange: () => void;
}

export function useServerTablePage(options?: { defaultPageSize?: number }): {
  vars: TablePageVars;
  tableProps: TablePageState;
} {
  const server = useServerTable(options?.defaultPageSize ?? 10);
  const defaultRange = getCurrentMonthRange();
  const [dateFrom, setDateFrom] = useState(defaultRange.from);
  const [dateTo, setDateTo] = useState(defaultRange.to);

  const onDateFromChange = (v: string) => {
    setDateFrom(v);
    server.tableProps.onPageChange(1);
  };

  const onDateToChange = (v: string) => {
    setDateTo(v);
    server.tableProps.onPageChange(1);
  };

  const onResetDateRange = () => {
    const range = getCurrentMonthRange();
    setDateFrom(range.from);
    setDateTo(range.to);
    server.tableProps.onPageChange(1);
  };

  return {
    vars: {
      ...server.vars,
      dateFrom: dateFrom ? new Date(dateFrom).toISOString() : undefined,
      dateTo: dateTo ? new Date(dateTo + "T23:59:59.999Z").toISOString() : undefined,
    },
    tableProps: {
      page: server.vars.page,
      pageSize: server.vars.pageSize,
      onPageChange: server.tableProps.onPageChange,
      onPageSizeChange: server.tableProps.onPageSizeChange,
      onSearch: server.tableProps.onSearch,
      dateFrom,
      dateTo,
      onDateFromChange,
      onDateToChange,
      onResetDateRange,
    },
  };
}
```

- [ ] **Step 4: Run tests — verify they pass**

```bash
npx vitest run __tests__/hooks/use-server-table-page.test.ts
```

Expected: all 11 tests PASS

- [ ] **Step 5: Commit**

```bash
git add hooks/use-server-table-page.ts __tests__/hooks/use-server-table-page.test.ts
git commit -m "feat: add useServerTablePage companion hook with date range state"
```

---

## Task 2: `ServerTablePage<T>` component

**Files:**
- Create: `components/ui/server-table-page.tsx`
- Test: `__tests__/components/ui/server-table-page.test.tsx`

- [ ] **Step 1: Write the failing tests**

Create `__tests__/components/ui/server-table-page.test.tsx`:

```tsx
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ServerTablePage, type FilterConfig } from "@/components/ui/server-table-page";
import type { TablePageState } from "@/hooks/use-server-table-page";
import type { DataTableColumn } from "@/components/data-table";

vi.mock("@/components/providers/i18n-provider", () => ({
  useI18n: () => ({ translate: (k: string) => k }),
}));

interface Row { id: number; name: string; }

const columns: DataTableColumn<Row>[] = [
  { id: "name", header: "Name", accessor: (r) => r.name },
];

const data: Row[] = [{ id: 1, name: "Alice" }, { id: 2, name: "Bob" }];

function makeTableState(overrides: Partial<TablePageState> = {}): TablePageState {
  return {
    page: 1,
    pageSize: 10,
    onPageChange: vi.fn(),
    onPageSizeChange: vi.fn(),
    onSearch: vi.fn(),
    dateFrom: "2026-05-01",
    dateTo: "2026-05-31",
    onDateFromChange: vi.fn(),
    onDateToChange: vi.fn(),
    onResetDateRange: vi.fn(),
    ...overrides,
  };
}

describe("ServerTablePage", () => {
  it("renders title", () => {
    render(
      <ServerTablePage
        table={makeTableState()}
        title="Checkbook Requests"
        data={data}
        loading={false}
        onRefetch={vi.fn()}
        columns={columns}
      />
    );
    expect(screen.getByText("Checkbook Requests")).toBeInTheDocument();
  });

  it("renders refresh button that calls onRefetch", () => {
    const onRefetch = vi.fn();
    render(
      <ServerTablePage
        table={makeTableState()}
        title="Test"
        data={data}
        loading={false}
        onRefetch={onRefetch}
        columns={columns}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: /common.actions.refresh/i }));
    expect(onRefetch).toHaveBeenCalledOnce();
  });

  it("renders ExportButtons when exportable + exportColumns + exportFilename provided", () => {
    render(
      <ServerTablePage
        table={makeTableState()}
        title="Test"
        data={data}
        loading={false}
        onRefetch={vi.fn()}
        columns={columns}
        exportable
        exportColumns={[{ header: "Name", accessor: (r: Row) => r.name }]}
        exportFilename="test-export"
      />
    );
    expect(screen.getByText("Excel")).toBeInTheDocument();
    expect(screen.getByText("PDF")).toBeInTheDocument();
  });

  it("does not render ExportButtons when exportable is false", () => {
    render(
      <ServerTablePage
        table={makeTableState()}
        title="Test"
        data={data}
        loading={false}
        onRefetch={vi.fn()}
        columns={columns}
        exportable={false}
        exportColumns={[{ header: "Name", accessor: (r: Row) => r.name }]}
        exportFilename="test-export"
      />
    );
    expect(screen.queryByText("Excel")).not.toBeInTheDocument();
  });

  it("does not render ExportButtons when exportable is true but exportColumns is missing", () => {
    render(
      <ServerTablePage
        table={makeTableState()}
        title="Test"
        data={data}
        loading={false}
        onRefetch={vi.fn()}
        columns={columns}
        exportable
        exportFilename="test-export"
      />
    );
    expect(screen.queryByText("Excel")).not.toBeInTheDocument();
  });

  it("renders date range inputs when date-range filter configured", () => {
    const filters: FilterConfig[] = [{ type: "date-range" }];
    render(
      <ServerTablePage
        table={makeTableState()}
        title="Test"
        data={data}
        loading={false}
        onRefetch={vi.fn()}
        columns={columns}
        filters={filters}
      />
    );
    expect(screen.getAllByRole("textbox").length).toBeGreaterThanOrEqual(2);
    // "This Month" button — translate returns key
    expect(screen.getByRole("button", { name: /common.date.thisMonth/i })).toBeInTheDocument();
  });

  it("renders date-range label when provided", () => {
    const filters: FilterConfig[] = [{ type: "date-range", label: "Request Date" }];
    render(
      <ServerTablePage
        table={makeTableState()}
        title="Test"
        data={data}
        loading={false}
        onRefetch={vi.fn()}
        columns={columns}
        filters={filters}
      />
    );
    expect(screen.getByText("Request Date")).toBeInTheDocument();
  });

  it("date-range filter uses hook state (table.dateFrom) when no controlled props", () => {
    const tableState = makeTableState({ dateFrom: "2026-03-01" });
    const filters: FilterConfig[] = [{ type: "date-range" }];
    render(
      <ServerTablePage
        table={tableState}
        title="Test"
        data={data}
        loading={false}
        onRefetch={vi.fn()}
        columns={columns}
        filters={filters}
      />
    );
    const inputs = screen.getAllByDisplayValue("2026-03-01");
    expect(inputs.length).toBeGreaterThan(0);
  });

  it("date-range filter uses controlled dateFrom when provided", () => {
    const filters: FilterConfig[] = [{
      type: "date-range",
      dateFrom: "2025-06-01",
      dateTo: "2025-06-30",
      onDateFromChange: vi.fn(),
      onDateToChange: vi.fn(),
      onReset: vi.fn(),
    }];
    render(
      <ServerTablePage
        table={makeTableState({ dateFrom: "2026-05-01" })}
        title="Test"
        data={data}
        loading={false}
        onRefetch={vi.fn()}
        columns={columns}
        filters={filters}
      />
    );
    expect(screen.getByDisplayValue("2025-06-01")).toBeInTheDocument();
  });

  it("renders select filter with options", () => {
    const filters: FilterConfig[] = [{
      type: "select",
      value: "ALL",
      options: [
        { value: "ALL", label: "All" },
        { value: "PENDING", label: "Pending" },
      ],
      onChange: vi.fn(),
    }];
    render(
      <ServerTablePage
        table={makeTableState()}
        title="Test"
        data={data}
        loading={false}
        onRefetch={vi.fn()}
        columns={columns}
        filters={filters}
      />
    );
    expect(screen.getByRole("combobox")).toBeInTheDocument();
  });

  it("shows error message", () => {
    render(
      <ServerTablePage
        table={makeTableState()}
        title="Test"
        data={undefined}
        loading={false}
        error="Something went wrong"
        onRefetch={vi.fn()}
        columns={columns}
      />
    );
    expect(screen.getByText("Something went wrong")).toBeInTheDocument();
  });

  it("renders extra controls slot", () => {
    render(
      <ServerTablePage
        table={makeTableState()}
        title="Test"
        data={data}
        loading={false}
        onRefetch={vi.fn()}
        columns={columns}
        controls={<button>Custom Action</button>}
      />
    );
    expect(screen.getByRole("button", { name: "Custom Action" })).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run tests — verify they fail**

```bash
npx vitest run __tests__/components/ui/server-table-page.test.tsx
```

Expected: `Cannot find module '@/components/ui/server-table-page'`

- [ ] **Step 3: Implement the component**

Create `components/ui/server-table-page.tsx`:

```tsx
"use client";

import React from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TablePageCard } from "@/components/ui/table-page-card";
import { DataTable, type DataTableColumn, COMMON_TABLE_HEADERS } from "@/components/data-table";
import { ExportButtons } from "@/components/ui/export-buttons";
import type { ExportColumn } from "@/lib/utils/export";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useDisplayData } from "@/hooks/use-display-data";
import { useI18n } from "@/components/providers/i18n-provider";
import type { TablePageState } from "@/hooks/use-server-table-page";

export type { ExportColumn };
export type { TablePageState };

export type DateRangeFilterConfig = {
  type: "date-range";
  label?: string;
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
  width?: string;
};

export type FilterConfig = DateRangeFilterConfig | SelectFilterConfig;

export interface ServerTablePageProps<T> {
  table: TablePageState;
  data: T[] | undefined;
  loading: boolean;
  error?: string;
  onRefetch: () => void;
  pagination?: { page: number; totalPages: number; total: number };
  title: React.ReactNode;
  columns: DataTableColumn<T>[];
  rowNumberHeader?: string;
  searchableKeys?: (keyof T & string)[];
  searchPlaceholder?: string;
  filters?: FilterConfig[];
  exportable?: boolean;
  exportColumns?: ExportColumn<T>[];
  exportFilename?: string;
  exportPdfTitle?: string;
  controls?: React.ReactNode;
}

export function ServerTablePage<T>({
  table,
  data,
  loading,
  error,
  onRefetch,
  pagination,
  title,
  columns,
  rowNumberHeader,
  searchableKeys,
  searchPlaceholder,
  filters,
  exportable,
  exportColumns,
  exportFilename,
  exportPdfTitle,
  controls,
}: ServerTablePageProps<T>) {
  const { translate } = useI18n();
  const { data: displayData, hasData } = useDisplayData(data);

  const renderFilter = (f: FilterConfig, i: number) => {
    if (f.type === "date-range") {
      const from = f.dateFrom ?? table.dateFrom;
      const to = f.dateTo ?? table.dateTo;
      const onFromChange = f.onDateFromChange ?? table.onDateFromChange;
      const onToChange = f.onDateToChange ?? table.onDateToChange;
      const onReset = f.onReset ?? table.onResetDateRange;
      return (
        <React.Fragment key={i}>
          {f.label && (
            <span className="text-xs font-medium text-muted-foreground">{f.label}</span>
          )}
          <div className="flex items-center gap-2">
            <label className="text-sm text-muted-foreground">{translate("common.date.from")}</label>
            <Input
              type="date"
              value={from}
              onChange={(e) => onFromChange(e.target.value)}
              className="h-8 w-auto text-sm"
            />
          </div>
          <div className="flex items-center gap-2">
            <label className="text-sm text-muted-foreground">{translate("common.date.to")}</label>
            <Input
              type="date"
              value={to}
              onChange={(e) => onToChange(e.target.value)}
              className="h-8 w-auto text-sm"
            />
          </div>
          <Button variant="outline" size="sm" className="h-8" onClick={onReset}>
            {translate("common.date.thisMonth")}
          </Button>
        </React.Fragment>
      );
    }

    if (f.type === "select") {
      return (
        <Select key={i} value={f.value} onValueChange={f.onChange}>
          <SelectTrigger className={`h-9 ${f.width ?? "w-[160px]"}`}>
            <SelectValue placeholder={f.placeholder} />
          </SelectTrigger>
          <SelectContent>
            {f.options.map((opt) => (
              <SelectItem key={opt.value} value={opt.value}>
                {opt.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      );
    }

    return null;
  };

  const filterBar = filters?.length ? (
    <div className="flex flex-wrap items-center gap-3">
      {filters.map(renderFilter)}
    </div>
  ) : undefined;

  return (
    <TablePageCard
      title={title}
      error={error}
      controls={
        <div className="flex items-center gap-2 flex-wrap">
          <Button
            onClick={onRefetch}
            variant="outline"
            size="sm"
            className="text-muted-foreground"
            disabled={loading}
          >
            <RefreshCw className={`h-4 w-4 mr-2 ${loading ? "animate-spin" : ""}`} />
            {translate("common.actions.refresh")}
          </Button>
          {controls}
          {exportable && exportColumns && exportFilename && (
            <ExportButtons
              data={displayData}
              columns={exportColumns}
              filename={exportFilename}
              pdfTitle={exportPdfTitle}
            />
          )}
        </div>
      }
    >
      <DataTable
        columns={columns}
        data={displayData}
        showRowNumbers
        rowNumberHeader={rowNumberHeader ?? COMMON_TABLE_HEADERS.index}
        serverPage={pagination?.page ?? 1}
        serverTotalPages={pagination?.totalPages ?? 1}
        serverTotal={pagination?.total ?? 0}
        serverLoading={loading && !hasData}
        onPageChange={table.onPageChange}
        onPageSizeChange={table.onPageSizeChange}
        onSearch={table.onSearch}
        searchableKeys={searchableKeys}
        searchPlaceholder={searchPlaceholder}
        filters={filterBar}
      />
    </TablePageCard>
  );
}
```

- [ ] **Step 4: Run tests — verify they pass**

```bash
npx vitest run __tests__/components/ui/server-table-page.test.tsx
```

Expected: all 13 tests PASS

- [ ] **Step 5: Run full test suite — no regressions**

```bash
npx vitest run
```

Expected: all tests pass

- [ ] **Step 6: Commit**

```bash
git add components/ui/server-table-page.tsx __tests__/components/ui/server-table-page.test.tsx
git commit -m "feat: add ServerTablePage generic component with config-driven filters"
```

---

## Task 3: Migrate checkbook-requests (reference implementation)

**Files:**
- Modify: `app/(dashboard)/mobile-banking/checkbook-requests/page.tsx`

This migration validates the pattern. The page goes from ~480 lines to ~180.

- [ ] **Step 1: Replace the file contents**

Open `app/(dashboard)/mobile-banking/checkbook-requests/page.tsx` and replace with:

```tsx
"use client";
import { AuditStatus } from '@/types/enums';

import { useState, useEffect, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { ServerTablePage, type FilterConfig } from "@/components/ui/server-table-page";
import { useServerTablePage } from "@/hooks/use-server-table-page";
import { COMMON_TABLE_HEADERS, type DataTableColumn } from "@/components/data-table";
import { useI18n } from "@/components/providers/i18n-provider";
import type { CheckbookRequestWithUser } from "@/types/checkbook";
import {
  BookOpen,
  RefreshCw,
  CheckCircle,
  XCircle,
  Calendar,
  Clock,
  Package,
  MapPin,
  Ban,
} from "lucide-react";
import { StatusBadge } from "@/components/ui/status-badge";
import { toast } from "sonner";
import { translateStatusOneWord } from "@/lib/utils";
import { RowActionsMenu } from "@/components/ui/row-actions-menu";
import { useQuery, useMutation, gql } from "@apollo/client";
import { usePermissions } from "@/lib/hooks/use-permissions";

const CheckbookRequestStatus = {
  PENDING: AuditStatus.PENDING,
  APPROVED: "APPROVED",
  READY_FOR_COLLECTION: "READY_FOR_COLLECTION",
  COLLECTED: "COLLECTED",
  CANCELLED: "CANCELLED",
  REJECTED: "REJECTED",
} as const;

type CheckbookRequestStatus =
  (typeof CheckbookRequestStatus)[keyof typeof CheckbookRequestStatus];

interface CheckbookRequest extends Omit<CheckbookRequestWithUser, 'createdAt' | 'updatedAt' | 'requestedAt' | 'approvedAt' | 'readyAt' | 'collectedAt' | 'cancelledAt' | 'rejectedAt'> {
  createdAt: string;
  updatedAt: string;
  requestedAt: string;
  approvedAt: string | null;
  readyAt: string | null;
  collectedAt: string | null;
  cancelledAt: string | null;
  rejectedAt: string | null;
}

const statusConfig = {
  [CheckbookRequestStatus.PENDING]: { icon: Clock, label: AuditStatus.PENDING },
  [CheckbookRequestStatus.APPROVED]: { icon: CheckCircle, label: "APPROVED" },
  [CheckbookRequestStatus.READY_FOR_COLLECTION]: { icon: Package, label: "READY" },
  [CheckbookRequestStatus.COLLECTED]: { icon: CheckCircle, label: "COLLECTED" },
  [CheckbookRequestStatus.CANCELLED]: { icon: Ban, label: "CANCELLED" },
  [CheckbookRequestStatus.REJECTED]: { icon: XCircle, label: "REJECTED" },
};

const GET_CHECKBOOK_REQUESTS = gql`
  query GetCheckbookRequests($page: Int, $pageSize: Int, $filter: CheckbookRequestFilterInput, $search: String, $dateFrom: DateTime, $dateTo: DateTime) {
    checkbookRequests(page: $page, pageSize: $pageSize, filter: $filter, search: $search, dateFrom: $dateFrom, dateTo: $dateTo) {
      requests {
        id
        mobileUserId
        accountNumber
        numberOfCheckbooks
        collectionPoint
        status
        requestedAt
        approvedAt
        readyAt
        collectedAt
        cancelledAt
        rejectedAt
        createdAt
        updatedAt
        mobileUser {
          id
          username
          phoneNumber
          customerNumber
        }
      }
      page
      pageSize
      total
      totalPages
    }
  }
`;

const GET_COLLECTION_POINTS = gql`
  query GetCheckbookRequestCollectionPoints {
    checkbookRequestCollectionPoints
  }
`;

const UPDATE_CHECKBOOK_STATUS = gql`
  mutation UpdateCheckbookRequest($id: ID!, $input: UpdateCheckbookRequestInput!) {
    updateCheckbookRequest(id: $id, input: $input) {
      id
      status
    }
  }
`;

function CheckbookRequestsTable() {
  const searchParams = useSearchParams();
  const { translate } = useI18n();
  const { hasPermission } = usePermissions();
  const [statusFilter, setStatusFilter] = useState<CheckbookRequestStatus | "ALL">("ALL");
  const [collectionPointFilter, setCollectionPointFilter] = useState<string>("ALL");

  const table = useServerTablePage();

  useEffect(() => {
    const statusParam = searchParams.get('status');
    if (statusParam && Object.values(CheckbookRequestStatus).includes(statusParam as CheckbookRequestStatus)) {
      setStatusFilter(statusParam as CheckbookRequestStatus);
    }
    const cpParam = searchParams.get('collectionPoint');
    if (cpParam) setCollectionPointFilter(cpParam);
  }, [searchParams]);

  const { data, loading, error, refetch } = useQuery(GET_CHECKBOOK_REQUESTS, {
    variables: {
      ...table.vars,
      filter: {
        ...(statusFilter !== "ALL" ? { status: statusFilter } : {}),
        ...(collectionPointFilter !== "ALL" ? { collectionPoint: collectionPointFilter } : {}),
      },
    },
  });

  const { data: collectionPointsData } = useQuery(GET_COLLECTION_POINTS);

  const [updateStatus] = useMutation(UPDATE_CHECKBOOK_STATUS, {
    onCompleted: () => { void refetch(); },
    onError: (err) => { toast.error(err.message || translate("checkbook.messages.updateFailed")); },
  });

  const cbPage = data?.checkbookRequests;

  const handleStatusChange = async (id: number, newStatus: CheckbookRequestStatus) => {
    try {
      const result = await updateStatus({
        variables: { id: String(id), input: { status: newStatus } },
      });
      if (result.data) {
        const label = translateStatusOneWord(newStatus, translate, statusConfig[newStatus].label);
        toast.success(translate("checkbook.messages.updateSuccess").replace("{status}", label));
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : translate("checkbook.messages.updateFailed"));
    }
  };

  const columns: DataTableColumn<CheckbookRequest>[] = [
    {
      id: "mobileUser",
      header: COMMON_TABLE_HEADERS.user,
      accessor: (request) => (
        <div className="space-y-1">
          <div className="font-medium">
            {request.mobileUser.username || request.mobileUser.phoneNumber}
          </div>
          {request.mobileUser.customerNumber && (
            <div className="text-sm text-muted-foreground">
              {translate("checkbook.labels.customer").replace("{number}", request.mobileUser.customerNumber)}
            </div>
          )}
        </div>
      ),
    },
    {
      id: "accountNumber",
      header: COMMON_TABLE_HEADERS.account,
      accessor: (request) => (
        <span className="font-mono text-sm">{request.accountNumber}</span>
      ),
    },
    {
      id: "numberOfCheckbooks",
      header: COMMON_TABLE_HEADERS.quantity,
      accessor: (request) => (
        <span className="font-semibold">{request.numberOfCheckbooks}</span>
      ),
    },
    {
      id: "collectionPoint",
      header: COMMON_TABLE_HEADERS.collectionPoint,
      accessor: (request) => (
        <div className="flex items-center gap-2">
          <MapPin className="h-4 w-4 text-muted-foreground" />
          <span>{request.collectionPoint}</span>
        </div>
      ),
    },
    {
      id: "status",
      header: COMMON_TABLE_HEADERS.status,
      accessor: (request) => (
        <StatusBadge
          status={request.status}
          label={translateStatusOneWord(request.status, translate, statusConfig[request.status]?.label || request.status)}
        />
      ),
      alignCenter: true,
    },
    {
      id: "requestedAt",
      header: COMMON_TABLE_HEADERS.requested,
      accessor: (request) => (
        <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
          <Calendar size={16} />
          {new Date(request.requestedAt).toLocaleString(undefined, {
            year: "numeric", month: "short", day: "2-digit",
            hour: "2-digit", minute: "2-digit", second: "2-digit",
          })}
        </div>
      ),
      alignCenter: true,
    },
    {
      id: "actions",
      header: COMMON_TABLE_HEADERS.actions,
      accessor: (request) => {
        const actions = [];
        if (request.status === CheckbookRequestStatus.PENDING) {
          actions.push({ label: translate("common.actions.approve"), variant: "approve" as const, icon: <CheckCircle className="h-4 w-4" />, onClick: () => handleStatusChange(request.id, CheckbookRequestStatus.APPROVED) });
          if (hasPermission("checkbook_requests", "reject")) {
            actions.push({ label: translate("common.actions.reject"), variant: "reject" as const, icon: <XCircle className="h-4 w-4" />, onClick: () => handleStatusChange(request.id, CheckbookRequestStatus.REJECTED) });
          }
        }
        if (request.status === CheckbookRequestStatus.APPROVED) {
          actions.push({ label: translate("checkbook.labels.markReady"), variant: "warning" as const, icon: <Package className="h-4 w-4" />, onClick: () => handleStatusChange(request.id, CheckbookRequestStatus.READY_FOR_COLLECTION) });
        }
        if (request.status === CheckbookRequestStatus.READY_FOR_COLLECTION) {
          actions.push({ label: translate("checkbook.labels.markCollected"), variant: "view" as const, icon: <CheckCircle className="h-4 w-4" />, onClick: () => handleStatusChange(request.id, CheckbookRequestStatus.COLLECTED) });
        }
        return <RowActionsMenu actions={actions} />;
      },
    },
  ];

  const filters: FilterConfig[] = [
    {
      type: "date-range",
    },
    {
      type: "select",
      value: statusFilter,
      options: [
        { value: "ALL", label: translate("checkbook.labels.all").replace("{total}", (cbPage?.total ?? 0).toString()) },
        ...Object.entries(statusConfig).map(([status, config]) => ({
          value: status,
          label: translateStatusOneWord(status, translate, config.label),
        })),
      ],
      onChange: (v) => {
        setStatusFilter(v as CheckbookRequestStatus | "ALL");
        table.tableProps.onPageChange(1);
      },
      width: "w-[160px]",
    },
    {
      type: "select",
      value: collectionPointFilter,
      options: [
        { value: "ALL", label: translate("common.table.allCollectionPoints") },
        ...(collectionPointsData?.checkbookRequestCollectionPoints ?? []).map((cp: string) => ({
          value: cp,
          label: cp,
        })),
      ],
      onChange: (v) => {
        setCollectionPointFilter(v);
        table.tableProps.onPageChange(1);
      },
      width: "w-[180px]",
    },
  ];

  return (
    <ServerTablePage
      table={table.tableProps}
      title={
        <div className="flex items-center gap-3">
          <BookOpen className="h-6 w-6" />
          <span>{translate("checkbook.title")}</span>
        </div>
      }
      data={data?.checkbookRequests?.requests}
      loading={loading}
      error={error?.message}
      onRefetch={() => void refetch()}
      pagination={cbPage}
      columns={columns}
      rowNumberHeader={translate("common.table.columns.index")}
      exportable
      exportColumns={[
        { header: "User", accessor: (r) => r.mobileUser?.username || r.mobileUser?.phoneNumber || "" },
        { header: "Customer Number", accessor: (r) => r.mobileUser?.customerNumber || "" },
        { header: "Account Number", accessor: (r) => r.accountNumber },
        { header: "Checkbooks", accessor: (r) => r.numberOfCheckbooks },
        { header: "Collection Point", accessor: (r) => r.collectionPoint },
        { header: "Status", accessor: (r) => r.status },
        { header: "Requested At", accessor: (r) => new Date(r.requestedAt).toLocaleString() },
      ]}
      exportFilename={`checkbook-requests-${new Date().toISOString().split("T")[0]}`}
      exportPdfTitle={translate("checkbook.title")}
      filters={filters}
    />
  );
}

export default function CheckbookRequestsPage() {
  return (
    <Suspense fallback={
      <div className="flex items-center justify-center h-screen">
        <RefreshCw className="h-8 w-8 animate-spin" />
      </div>
    }>
      <CheckbookRequestsTable />
    </Suspense>
  );
}
```

- [ ] **Step 2: Run TypeScript check**

```bash
npx tsc --noEmit 2>&1 | grep "checkbook-requests\|server-table-page\|use-server-table-page"
```

Expected: no output (no errors)

- [ ] **Step 3: Run full test suite**

```bash
npx vitest run
```

Expected: all tests pass

- [ ] **Step 4: Commit**

```bash
git add app/\(dashboard\)/mobile-banking/checkbook-requests/page.tsx
git commit -m "refactor: migrate checkbook-requests to ServerTablePage pattern"
```

---

## Verification

After all three tasks, confirm:

```bash
npx vitest run
npx tsc --noEmit
```

Both commands must exit cleanly. The checkbook-requests page is the reference implementation — all future server-paginated page migrations follow the same pattern shown in Task 3.

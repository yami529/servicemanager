# Table Audit Remediation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bring all 37 identified table pages into compliance with the FDH Bank design-system kit across five categories (CAT1–CAT5), batched from lowest to highest effort.

**Architecture:** Four independently-releasable batches. Batch 1 (CAT4) is pure import swaps. Batch 2 (CAT1+CAT5) is JSX restructuring. Batch 3 (CAT3) migrates inline FdhActionButton row actions to RowActionsMenu across four domain sub-batches. Batch 4 (CAT2) rewrites raw table primitives to DataTable. Each batch can be merged and shipped independently.

**Tech Stack:** Next.js 16, React 19, TypeScript, Tailwind CSS v4, shadcn/ui (Radix), Apollo Client, Vitest + Testing Library.

**Kit rules:** (1) TablePageCard wrapper, (2) DataTable for rows, (3) RowActionsMenu for row actions, (4) StatusBadge for statuses, (5) `filters` prop on DataTable for column filter controls.

---

## File Map

**Batch 1 — CAT4 (StatusBadge swap)**
| File | Change |
|------|--------|
| `app/(dashboard)/mobile-banking/billers/[id]/client-view.tsx` | `Badge` → `StatusBadge` on `isActive` column |
| `app/(dashboard)/system/exchange-rates/client-view.tsx` | `Badge` → `StatusBadge` on `isActive` column |
| `app/(dashboard)/administration/approval-levels/page.tsx` | `Badge` → `StatusBadge` on `isActive` column |
| `app/(dashboard)/mobile-banking/billers/client-view.tsx` | **Verify** — audit flagged isActive Badge; file appears to have no such column; confirm before changing |

**Batch 2 — CAT1 + CAT5 (TablePageCard + filter migration)**
| File | Change |
|------|--------|
| `app/(dashboard)/mobile-banking/scheduled-payments/page.tsx` | CAT1: wrap in `TablePageCard`; CAT5: move filters into `DataTable filters={}` |
| 12 other CAT5 files (see Task 3) | Move filter JSX into `DataTable filters={}` |

**Batch 3 — CAT3 (RowActionsMenu migration)**
| Files | Sub-batch |
|-------|-----------|
| 7 mobile-banking files | 3a |
| 11 system files | 3b |
| 3 wallet + merchants files | 3c |
| 7 customer-care + admin files | 3d |

**Batch 4 — CAT2 (DataTable migration + kit exception comment)**
| File | Change |
|------|--------|
| `app/(dashboard)/system/banners/page.tsx` | Rewrite table to `DataTable` |
| `app/(dashboard)/system/app-screens/page.tsx` | Rewrite table to `DataTable`; drop DnD row reordering |
| `app/(dashboard)/wallet/tiers/page.tsx` | Add `/* kit-exception */` comment only |

---

## Task 1: Batch 1 — StatusBadge swap (CAT4)

**Files:**
- Modify: `app/(dashboard)/mobile-banking/billers/[id]/client-view.tsx`
- Modify: `app/(dashboard)/system/exchange-rates/client-view.tsx`
- Modify: `app/(dashboard)/administration/approval-levels/page.tsx`
- Verify: `app/(dashboard)/mobile-banking/billers/client-view.tsx`

### Background

`StatusBadge` from `@/components/ui/status-badge` maps a status string to a brand-token coloured badge (green for `"active"`, red for `"inactive"`). The `status` prop is `.toUpperCase()`-normalized internally. Always pass `label=` when the display text comes from a translation key; otherwise the raw status string is shown.

- [ ] **Step 1: Write the failing test**

Create `__tests__/components/ui/status-badge-cat4.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react"
import { describe, it, expect } from "vitest"
import { StatusBadge } from "@/components/ui/status-badge"
import { Badge } from "@/components/ui/badge"

describe("StatusBadge replaces Badge for active/inactive", () => {
  it("renders active tone with success style", () => {
    render(<StatusBadge status="active" label="Active" />)
    const badge = screen.getByText("Active")
    expect(badge.closest("span")).toHaveClass("bg-green-100")
    expect(badge.closest("span")).not.toHaveClass("bg-red-100")
  })

  it("renders inactive tone with error style", () => {
    render(<StatusBadge status="inactive" label="Inactive" />)
    const badge = screen.getByText("Inactive")
    expect(badge.closest("span")).toHaveClass("bg-red-100")
  })

  it("Badge default variant does not carry green style", () => {
    render(<Badge variant="default">Active</Badge>)
    const badge = screen.getByText("Active")
    expect(badge.className).not.toContain("bg-green-100")
  })
})
```

- [ ] **Step 2: Run test — expect pass (component already exists)**

```bash
cd /subsystem/home/jimmykamanga/Documents/Play/service_manager
npx vitest run __tests__/components/ui/status-badge-cat4.test.tsx
```

Expected: 3 PASS (StatusBadge already implemented; tests verify behaviour before we touch callsites).

- [ ] **Step 3: Verify billers/client-view.tsx (potential false positive)**

Open `app/(dashboard)/mobile-banking/billers/client-view.tsx` and search for `Badge`. If there is **no** `isActive` status column using `<Badge>`, skip this file — the audit entry was a false positive. If an isActive Badge is found, apply the same swap as in Step 4 below.

- [ ] **Step 4: Fix billers/[id]/client-view.tsx**

In `app/(dashboard)/mobile-banking/billers/[id]/client-view.tsx`:

**Add** import:
```tsx
import { StatusBadge } from "@/components/ui/status-badge";
```

**Find** (around line 157–163, inside the `isActive` column accessor):
```tsx
{
  id: "isActive",
  header: translate("billers.endpoints.isActive"),
  accessor: (row) => (
    <Badge variant={row.isActive ? "default" : "secondary"} className="whitespace-nowrap">
      {row.isActive ? translate("common.status.active") : translate("common.status.inactive")}
    </Badge>
  ),
  alignCenter: true,
},
```

**Replace with:**
```tsx
{
  id: "isActive",
  header: translate("billers.endpoints.isActive"),
  accessor: (row) => (
    <StatusBadge
      status={row.isActive ? "active" : "inactive"}
      label={row.isActive ? translate("common.status.active") : translate("common.status.inactive")}
    />
  ),
  alignCenter: true,
},
```

`Badge` is also used in the `method` and `responseMapping` columns — keep the `Badge` import. Only `StatusBadge` is added.

- [ ] **Step 5: Fix exchange-rates/client-view.tsx**

In `app/(dashboard)/system/exchange-rates/client-view.tsx`:

**Add** import:
```tsx
import { StatusBadge } from "@/components/ui/status-badge";
```

**Find** (around line 119–125, `status` column accessor):
```tsx
{
  id: "status",
  header: translate("common.table.columns.status"),
  accessor: (row) => (
    <Badge variant={row.isActive ? "default" : "secondary"}>
      {row.isActive ? translate("common.status.active") : translate("common.status.inactive")}
    </Badge>
  ),
  sortKey: "isActive",
},
```

**Replace with:**
```tsx
{
  id: "status",
  header: translate("common.table.columns.status"),
  accessor: (row) => (
    <StatusBadge
      status={row.isActive ? "active" : "inactive"}
      label={row.isActive ? translate("common.status.active") : translate("common.status.inactive")}
    />
  ),
  sortKey: "isActive",
},
```

`Badge` is not used elsewhere in this file — **remove** the `Badge` import line.

Also remove the `AlertDialogTrigger` import if it was added just for the delete dialog (it's used inline there — keep it). **Do not touch the delete AlertDialog at this step**; that's fixed in Batch 3.

- [ ] **Step 6: Fix administration/approval-levels/page.tsx**

In `app/(dashboard)/administration/approval-levels/page.tsx`:

**Add** import:
```tsx
import { StatusBadge } from "@/components/ui/status-badge";
```

**Find** (around line 153–160, `status` column accessor):
```tsx
{
  id: "status",
  header: translate("approvalLevels.columns.status"),
  accessor: (config) => (
    <Badge variant={config.isActive ? "default" : "secondary"}>
      {config.isActive ? translate("approvalLevels.status.active") : translate("approvalLevels.status.disabled")}
    </Badge>
  ),
  sortKey: "isActive",
  alignCenter: true,
},
```

**Replace with:**
```tsx
{
  id: "status",
  header: translate("approvalLevels.columns.status"),
  accessor: (config) => (
    <StatusBadge
      status={config.isActive ? "active" : "inactive"}
      label={config.isActive ? translate("approvalLevels.status.active") : translate("approvalLevels.status.disabled")}
    />
  ),
  sortKey: "isActive",
  alignCenter: true,
},
```

`Badge` is not used elsewhere in this file — **remove** the `Badge` import line.

- [ ] **Step 7: Run full test suite — confirm no regressions**

```bash
cd /subsystem/home/jimmykamanga/Documents/Play/service_manager
npx vitest run
```

Expected: all existing tests PASS. The new test from Step 2 also passes.

- [ ] **Step 8: Commit**

```bash
git add \
  app/\(dashboard\)/mobile-banking/billers/\[id\]/client-view.tsx \
  app/\(dashboard\)/system/exchange-rates/client-view.tsx \
  app/\(dashboard\)/administration/approval-levels/page.tsx \
  __tests__/components/ui/status-badge-cat4.test.tsx
git commit -m "fix(cat4): replace raw Badge with StatusBadge for isActive status columns"
```

---

## Task 2: Batch 2a — scheduled-payments CAT1 + CAT5

**Files:**
- Modify: `app/(dashboard)/mobile-banking/scheduled-payments/page.tsx`

### Background

`scheduled-payments/page.tsx` wraps content in a manual `<Card>` with filter controls packed into `<CardHeader>`. CAT1 requires `TablePageCard`; CAT5 requires filter controls passed via the `DataTable filters={}` prop. Both fixes happen in a single pass to avoid touching this file twice.

`TablePageCard` from `@/components/ui/table-page-card` accepts:
- `title` — string or ReactNode shown in the card header
- `controls` — optional ReactNode placed right side of the header (for action buttons like Refresh)
- `error` — optional string; renders an error banner

The `filters` prop on `DataTable` accepts `React.ReactNode`. The DataTable toolbar renders search left + `filters` right.

- [ ] **Step 1: Rewrite the return statement**

In `app/(dashboard)/mobile-banking/scheduled-payments/page.tsx`, replace the entire `return (...)` block:

```tsx
// REMOVE these imports (no longer needed after the rewrite):
// import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
// ADD this import:
import { TablePageCard } from "@/components/ui/table-page-card";
```

Replace the `return (...)` block (lines ~243–346):

```tsx
return (
  <TablePageCard
    title={translate("sidebar.scheduledPayments")}
    controls={
      <Button
        variant="outline"
        size="sm"
        onClick={handleRefresh}
        disabled={isRefreshing}
      >
        <RefreshCw
          className={`mr-2 h-4 w-4 ${isRefreshing ? "animate-spin" : ""}`}
        />
        {translate("common.actions.refresh")}
      </Button>
    }
  >
    {loading && (
      <p className="text-sm text-muted-foreground">
        {translate("common.state.loading")}
      </p>
    )}
    {error && (
      <p className="text-sm text-destructive">
        {translate("common.state.error")}: {error.message}
      </p>
    )}
    {!loading && !error && (
      <DataTable<ScheduledPaymentRow>
        data={filteredRows}
        columns={columns}
        searchableKeys={["name", "fromAccountNumber", "toAccountNumber", "status"]}
        initialSortKey="scheduledFor"
        initialSortDirection="desc"
        pageSize={10}
        searchPlaceholder={
          translate("common.actions.search") || "Search scheduled payments..."
        }
        showRowNumbers
        rowNumberHeader="#"
        filters={
          <>
            <label className="text-sm text-muted-foreground">
              {translate("common.date.from")}
            </label>
            <Input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="h-9 w-auto text-sm"
            />
            <label className="text-sm text-muted-foreground">
              {translate("common.date.to")}
            </label>
            <Input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="h-9 w-auto text-sm"
            />
            <Button
              variant="outline"
              size="sm"
              className="h-9"
              onClick={() => {
                const range = getCurrentMonthRange();
                setDateFrom(range.from);
                setDateTo(range.to);
              }}
            >
              {translate("common.date.thisMonth")}
            </Button>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-40">
                <SelectValue placeholder="Filter by status" />
              </SelectTrigger>
              <SelectContent>
                {STATUS_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={typeFilter} onValueChange={setTypeFilter}>
              <SelectTrigger className="w-40">
                <SelectValue placeholder="Filter by type" />
              </SelectTrigger>
              <SelectContent>
                {PAYMENT_TYPE_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </>
        }
      />
    )}
  </TablePageCard>
);
```

- [ ] **Step 2: Clean up imports**

Remove these now-unused imports at the top of the file:
```tsx
// Remove:
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
```

Add:
```tsx
import { TablePageCard } from "@/components/ui/table-page-card";
```

All other imports (`Button`, `Select`, `Input`, `DataTable`, `StatusBadge`, etc.) are still used.

- [ ] **Step 3: Run tests — confirm no regressions**

```bash
npx vitest run
```

Expected: all tests PASS.

- [ ] **Step 4: Commit**

```bash
git add app/\(dashboard\)/mobile-banking/scheduled-payments/page.tsx
git commit -m "fix(cat1,cat5): scheduled-payments — wrap in TablePageCard, move filters into DataTable filters prop"
```

---

## Task 3: Batch 2b — CAT5 filter migration (12 remaining files)

**Files (12):**
- `app/(dashboard)/mobile-banking/billers/reports/client-view.tsx`
- `app/(dashboard)/(authenticated)/customer-care/tickets/page.tsx`
- `app/(dashboard)/(authenticated)/services/page.tsx`
- `app/(dashboard)/mobile-banking/cardless-withdrawals/page.tsx`
- `app/(dashboard)/mobile-banking/checkbook-requests/page.tsx`
- `app/(dashboard)/mobile-banking/registration-requests/page.tsx`
- `app/(dashboard)/mobile-banking/transactions/page.tsx`
- `app/(dashboard)/system/admin-users/page.tsx`
- `app/(dashboard)/system/forms/page.tsx`
- `app/(dashboard)/system/audit-logs/page.tsx`
- `app/(dashboard)/system/login-attempts/page.tsx`
- `app/(dashboard)/wallet/kyc/page.tsx`

### Background

Each file renders filter `<Select>` / `<Input>` controls in the page body above (or alongside) the `<DataTable>`. The fix is purely structural: move the filter JSX into `<DataTable filters={<>...</>}>`. State values (`statusFilter`, `dateFrom`, etc.) stay in the page component — only where the filter JSX is rendered changes.

**Pattern to follow for every file:**

1. Find the filter controls rendered outside `<DataTable>` (usually in a `<Card>` header or in a `<div>` above the table).
2. Cut the filter JSX.
3. Paste it as the value of a new `filters={...}` prop on the `<DataTable>` element.
4. Remove the now-empty container `<div>` or header section if nothing else is inside it.

- [ ] **Step 1: Fix mobile-banking/billers/reports/client-view.tsx**

Open `app/(dashboard)/mobile-banking/billers/reports/client-view.tsx`.

Find the filter controls (date range pickers, status select, etc.) rendered above or alongside the `<DataTable>`. They will be inside a container like:
```tsx
<div className="flex items-center gap-2">
  {/* date inputs / selects */}
</div>
```

Move the inner filter JSX to `filters={...}` on `<DataTable>`:
```tsx
<DataTable
  ...
  filters={
    <>
      {/* paste the exact filter JSX here */}
    </>
  }
/>
```

Remove the now-empty outer container.

- [ ] **Step 2: Fix customer-care/tickets/page.tsx**

Apply the same pattern to `app/(dashboard)/(authenticated)/customer-care/tickets/page.tsx`.

- [ ] **Step 3: Fix services/page.tsx**

Apply the same pattern to `app/(dashboard)/(authenticated)/services/page.tsx`.

- [ ] **Step 4: Fix cardless-withdrawals/page.tsx**

Apply the same pattern to `app/(dashboard)/mobile-banking/cardless-withdrawals/page.tsx`.

The filter section is inside `<CardHeader>` alongside the title. After moving filters to `DataTable`, the `<CardHeader>` should contain only the title (or be simplified).

- [ ] **Step 5: Fix checkbook-requests/page.tsx**

Apply the same pattern to `app/(dashboard)/mobile-banking/checkbook-requests/page.tsx`.

- [ ] **Step 6: Fix registration-requests/page.tsx**

Apply the same pattern to `app/(dashboard)/mobile-banking/registration-requests/page.tsx`.

- [ ] **Step 7: Fix transactions/page.tsx**

Apply the same pattern to `app/(dashboard)/mobile-banking/transactions/page.tsx`.

The filter controls in this file include a complex `Popover`+`Command`-based account selector. Move all of it into `filters={...}`. The component state managing filter values stays in the page component.

- [ ] **Step 8: Fix system/admin-users/page.tsx**

Apply the same pattern to `app/(dashboard)/system/admin-users/page.tsx`.

- [ ] **Step 9: Fix system/forms/page.tsx**

Apply the same pattern to `app/(dashboard)/system/forms/page.tsx`.

- [ ] **Step 10: Fix system/audit-logs/page.tsx**

Apply the same pattern to `app/(dashboard)/system/audit-logs/page.tsx`.

- [ ] **Step 11: Fix system/login-attempts/page.tsx**

Apply the same pattern to `app/(dashboard)/system/login-attempts/page.tsx`.

- [ ] **Step 12: Fix wallet/kyc/page.tsx**

Apply the same pattern to `app/(dashboard)/wallet/kyc/page.tsx`.

- [ ] **Step 13: Run tests — confirm no regressions**

```bash
npx vitest run
```

Expected: all tests PASS.

- [ ] **Step 14: Commit**

```bash
git add \
  app/\(dashboard\)/mobile-banking/billers/reports/client-view.tsx \
  app/\(dashboard\)/\(authenticated\)/customer-care/tickets/page.tsx \
  app/\(dashboard\)/\(authenticated\)/services/page.tsx \
  app/\(dashboard\)/mobile-banking/cardless-withdrawals/page.tsx \
  app/\(dashboard\)/mobile-banking/checkbook-requests/page.tsx \
  app/\(dashboard\)/mobile-banking/registration-requests/page.tsx \
  app/\(dashboard\)/mobile-banking/transactions/page.tsx \
  app/\(dashboard\)/system/admin-users/page.tsx \
  app/\(dashboard\)/system/forms/page.tsx \
  app/\(dashboard\)/system/audit-logs/page.tsx \
  app/\(dashboard\)/system/login-attempts/page.tsx \
  app/\(dashboard\)/wallet/kyc/page.tsx
git commit -m "fix(cat5): move filter controls into DataTable filters prop across 12 pages"
```

---

## Task 4: Batch 3a — Mobile Banking CAT3 (RowActionsMenu)

**Files (7):**
- `app/(dashboard)/mobile-banking/billers/client-view.tsx`
- `app/(dashboard)/mobile-banking/billers/[id]/client-view.tsx`
- `app/(dashboard)/mobile-banking/users/[id]/beneficiaries/page.tsx`
- `app/(dashboard)/mobile-banking/cardless-withdrawals/page.tsx`
- `app/(dashboard)/mobile-banking/checkbook-requests/page.tsx`
- `app/(dashboard)/mobile-banking/registration-requests/page.tsx`
- `app/(dashboard)/mobile-banking/transactions/page.tsx`

### Background

`RowActionsMenu` from `@/components/ui/row-actions-menu` accepts:
```tsx
type RowAction = {
  label: string;
  variant?: FdhActionButtonVariant;  // auto-inferred from label if omitted
  icon?: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  hidden?: boolean;
};
<RowActionsMenu actions={RowAction[]} maxVisible={3} />
```

Standard labels auto-infer variant: `"View"/"Details"` → view, `"Edit"` → edit, `"Delete"` → delete.
Non-standard labels (e.g., translations of "Details") need explicit `variant` only if the translation doesn't match the map. Check `LABEL_VARIANT_MAP` in `components/ui/row-actions-menu.tsx` for the full list.

For navigation (previously `FdhActionButton asChild`+`Link`): use `router.push(...)` in the `onClick` callback.

For `ApprovalGuardedActions`-wrapped actions: keep the wrapper around `RowActionsMenu`.

- [ ] **Step 1: Fix billers/client-view.tsx**

In `app/(dashboard)/mobile-banking/billers/client-view.tsx`:

**Add** import:
```tsx
import { RowActionsMenu } from "@/components/ui/row-actions-menu";
```

**Find** the `actions` column accessor (around line 153–171):
```tsx
{
  id: "actions",
  header: translate("common.table.columns.actions"),
  accessor: (row) => (
    <ApprovalGuardedActions entityType="Biller" entityId={row.id} className="flex justify-end gap-2">
      <FdhActionButton variant="view" size="sm" asChild>
        <Link href={`/mobile-banking/billers/${row.id}`}>
          <Eye className="h-4 w-4 mr-2" />
          {translate("common.actions.details")}
        </Link>
      </FdhActionButton>
      <FdhActionButton variant="edit" size="sm" onClick={() => openEdit(row)}>
        {translate("common.actions.edit")}
      </FdhActionButton>
      <FdhActionButton variant="delete" size="sm" onClick={() => setDeleteTarget(row)}>
        {translate("common.actions.delete")}
      </FdhActionButton>
    </ApprovalGuardedActions>
  ),
},
```

**Replace with:**
```tsx
{
  id: "actions",
  header: translate("common.table.columns.actions"),
  accessor: (row) => (
    <ApprovalGuardedActions entityType="Biller" entityId={row.id}>
      <RowActionsMenu actions={[
        { label: translate("common.actions.details"), onClick: () => router.push(`/mobile-banking/billers/${row.id}`) },
        { label: translate("common.actions.edit"), onClick: () => openEdit(row) },
        { label: translate("common.actions.delete"), onClick: () => setDeleteTarget(row) },
      ]} />
    </ApprovalGuardedActions>
  ),
},
```

Remove unused imports: `Eye` (if used only in this column), `Link`. Keep `FdhActionButton` only if it's used elsewhere in the file — check all usages. Remove its import if only used in the actions column.

- [ ] **Step 2: Fix billers/[id]/client-view.tsx**

In `app/(dashboard)/mobile-banking/billers/[id]/client-view.tsx`:

**Add** import:
```tsx
import { RowActionsMenu } from "@/components/ui/row-actions-menu";
```

**Find** the `actions` column accessor (around line 165–185):
```tsx
{
  id: "actions",
  header: translate("common.table.columns.actions"),
  accessor: (row) => (
    <div className="flex justify-end gap-2">
      <FdhActionButton
        variant="warning"
        size="sm"
        icon={<FlaskConical className="size-4" />}
        onClick={() => setTestTarget(row)}
      >
        {translate("billers.endpoints.testEndpoint")}
      </FdhActionButton>
      <FdhActionButton variant="edit" size="sm" onClick={() => openEdit(row)}>
        {translate("common.actions.edit")}
      </FdhActionButton>
      <FdhActionButton variant="delete" size="sm" onClick={() => setDeleteTarget(row)}>
        {translate("common.actions.delete")}
      </FdhActionButton>
    </div>
  ),
},
```

**Replace with:**
```tsx
{
  id: "actions",
  header: translate("common.table.columns.actions"),
  accessor: (row) => (
    <RowActionsMenu actions={[
      {
        label: translate("billers.endpoints.testEndpoint"),
        variant: "warning",
        icon: <FlaskConical className="size-4" />,
        onClick: () => setTestTarget(row),
      },
      { label: translate("common.actions.edit"), onClick: () => openEdit(row) },
      { label: translate("common.actions.delete"), onClick: () => setDeleteTarget(row) },
    ]} />
  ),
},
```

`FlaskConical` is still used — keep that import. Remove `FdhActionButton` import if only used in the actions column.

- [ ] **Step 3: Fix users/[id]/beneficiaries/page.tsx**

In `app/(dashboard)/mobile-banking/users/[id]/beneficiaries/page.tsx`:

Add `import { RowActionsMenu } from "@/components/ui/row-actions-menu";`.

Find the actions column. It will have FdhActionButton elements. Replace with:
```tsx
accessor: (row) => (
  <RowActionsMenu actions={[
    // map each FdhActionButton to a RowAction:
    // - navigation buttons: onClick: () => router.push(...)
    // - edit buttons: onClick: () => openEdit(row) (or equivalent handler)
    // - delete buttons: onClick: () => setDeleteTarget(row) (or equivalent)
  ]} />
),
```

Preserve any `ApprovalGuardedActions` wrapper if present.

- [ ] **Step 4: Fix cardless-withdrawals/page.tsx**

Apply the same RowActionsMenu migration pattern to `app/(dashboard)/mobile-banking/cardless-withdrawals/page.tsx`. Find the actions column (around line 264), replace FdhActionButton elements with `<RowActionsMenu actions={[...]} />`.

- [ ] **Step 5: Fix checkbook-requests/page.tsx**

Apply the same pattern to `app/(dashboard)/mobile-banking/checkbook-requests/page.tsx`.

- [ ] **Step 6: Fix registration-requests/page.tsx**

Apply the same pattern to `app/(dashboard)/mobile-banking/registration-requests/page.tsx`.

- [ ] **Step 7: Fix transactions/page.tsx**

Apply the same pattern to `app/(dashboard)/mobile-banking/transactions/page.tsx`.

Note: `transactions/page.tsx` may have a `MoreVertical` DropdownMenu already — replace it entirely with `<RowActionsMenu>`.

- [ ] **Step 8: Run tests**

```bash
npx vitest run
```

Expected: all tests PASS.

- [ ] **Step 9: Commit**

```bash
git add \
  app/\(dashboard\)/mobile-banking/billers/client-view.tsx \
  app/\(dashboard\)/mobile-banking/billers/\[id\]/client-view.tsx \
  app/\(dashboard\)/mobile-banking/users/\[id\]/beneficiaries/page.tsx \
  app/\(dashboard\)/mobile-banking/cardless-withdrawals/page.tsx \
  app/\(dashboard\)/mobile-banking/checkbook-requests/page.tsx \
  app/\(dashboard\)/mobile-banking/registration-requests/page.tsx \
  app/\(dashboard\)/mobile-banking/transactions/page.tsx
git commit -m "fix(cat3): migrate mobile-banking table row actions to RowActionsMenu"
```

---

## Task 5: Batch 3b — System CAT3 (RowActionsMenu)

**Files (11):**
- `app/(dashboard)/system/app-screens/page.tsx`
- `app/(dashboard)/system/core-banking/page.tsx`
- `app/(dashboard)/system/core-banking/[id]/page.tsx`
- `app/(dashboard)/system/databases/page.tsx`
- `app/(dashboard)/system/forms/page.tsx`
- `app/(dashboard)/system/migrations/page.tsx`
- `app/(dashboard)/system/third-party/page.tsx`
- `app/(dashboard)/system/workflows/page.tsx`
- `app/(dashboard)/system/admin-users/page.tsx`
- `app/(dashboard)/system/external-banks/client-view.tsx`
- `app/(dashboard)/system/merchant-requirements/page.tsx`

### Background

Same pattern as Task 4. For each file: add `RowActionsMenu` import, find the actions column accessor, replace `FdhActionButton` elements with `<RowActionsMenu actions={[...]} />`.

Note for `system/app-screens/page.tsx`: the actions live inside `SortableScreenRow` (a custom component), not in a `DataTableColumn`. Find the three `FdhActionButton` elements inside `SortableScreenRow` (around lines 264–283) and replace with `<RowActionsMenu>`. This file also has a CAT2 violation that will be fully rewritten in Task 8 — for now, just fix the CAT3 violation inside `SortableScreenRow`.

Note for `system/external-banks/client-view.tsx`: if actions are wrapped in `ApprovalGuardedActions`, preserve the wrapper.

Note for `system/databases/page.tsx`: the "Test" action uses a non-standard label. Pass `variant: "warning"` explicitly for it:
```tsx
<RowActionsMenu actions={[
  { label: translate("...test..."), variant: "warning", icon: <FlaskConical className="size-4" />, onClick: () => openTest(row) },
  { label: translate("common.actions.view"), onClick: () => router.push(`/system/databases/${row.id}`) },
  { label: translate("common.actions.edit"), onClick: () => openEdit(row) },
  { label: translate("common.actions.delete"), onClick: () => setDeleteTarget(row) },
]} />
```

- [ ] **Step 1: Fix system/app-screens/page.tsx (CAT3 only)**

In `app/(dashboard)/system/app-screens/page.tsx`:

Add `import { RowActionsMenu } from "@/components/ui/row-actions-menu";`.

Find `SortableScreenRow` component (around line 203). Inside it, find the actions `<div>` containing three `FdhActionButton` elements:
```tsx
<FdhActionButton variant="view" size="sm" asChild>
  <Link href={`/system/app-screens/${screen.id}`}>
    <Eye className="h-4 w-4 mr-2" />
    Details
  </Link>
</FdhActionButton>
<FdhActionButton variant="edit" size="sm" onClick={() => onEdit(screen)}>
  Edit
</FdhActionButton>
<FdhActionButton variant="delete" size="sm" onClick={() => onDelete(screen.id, screen.name)}>
  Delete
</FdhActionButton>
```

Note: `SortableScreenRow` receives `onEdit` and `onDelete` as props from `AppScreensPage`. The component also needs `router` access for navigation. Add `const router = useRouter()` inside `SortableScreenRow` (import `useRouter` from `"next/navigation"`).

**Replace** the three FdhActionButton elements with:
```tsx
<RowActionsMenu actions={[
  { label: "Details", onClick: () => router.push(`/system/app-screens/${screen.id}`) },
  { label: "Edit", onClick: () => onEdit(screen) },
  { label: "Delete", onClick: () => onDelete(screen.id, screen.name) },
]} />
```

Remove `Eye` and `Link` imports if only used in this component. Keep `FdhActionButton` import only if used elsewhere in the file.

- [ ] **Step 2: Fix remaining 10 system files**

For each file below, follow the same pattern: add `RowActionsMenu` import, find the actions column, replace FdhActionButton elements. Check for `ApprovalGuardedActions` wrappers and preserve them.

Files:
1. `app/(dashboard)/system/core-banking/page.tsx`
2. `app/(dashboard)/system/core-banking/[id]/page.tsx`
3. `app/(dashboard)/system/databases/page.tsx` — use explicit `variant: "warning"` for non-standard "Test" action
4. `app/(dashboard)/system/forms/page.tsx`
5. `app/(dashboard)/system/migrations/page.tsx`
6. `app/(dashboard)/system/third-party/page.tsx`
7. `app/(dashboard)/system/workflows/page.tsx`
8. `app/(dashboard)/system/admin-users/page.tsx`
9. `app/(dashboard)/system/external-banks/client-view.tsx`
10. `app/(dashboard)/system/merchant-requirements/page.tsx`

For each: verify that `FdhActionButton` is not used for non-action-column purposes (create buttons, form submit, etc.). Remove the import only if the component is no longer referenced anywhere in the file.

- [ ] **Step 3: Run tests**

```bash
npx vitest run
```

Expected: all tests PASS.

- [ ] **Step 4: Commit**

```bash
git add \
  app/\(dashboard\)/system/app-screens/page.tsx \
  app/\(dashboard\)/system/core-banking/page.tsx \
  app/\(dashboard\)/system/core-banking/\[id\]/page.tsx \
  app/\(dashboard\)/system/databases/page.tsx \
  app/\(dashboard\)/system/forms/page.tsx \
  app/\(dashboard\)/system/migrations/page.tsx \
  app/\(dashboard\)/system/third-party/page.tsx \
  app/\(dashboard\)/system/workflows/page.tsx \
  app/\(dashboard\)/system/admin-users/page.tsx \
  app/\(dashboard\)/system/external-banks/client-view.tsx \
  app/\(dashboard\)/system/merchant-requirements/page.tsx
git commit -m "fix(cat3): migrate system table row actions to RowActionsMenu"
```

---

## Task 6: Batch 3c — Wallet + Merchants CAT3

**Files (3):**
- `app/(dashboard)/wallet/kyc/page.tsx`
- `app/(dashboard)/wallet/users/[id]/beneficiaries/page.tsx`
- `app/(dashboard)/merchants/[id]/page.tsx`

Follow the same pattern as Tasks 4 and 5.

- [ ] **Step 1: Fix wallet/kyc/page.tsx**

Add `import { RowActionsMenu } from "@/components/ui/row-actions-menu";`.
Find the actions column. Replace FdhActionButton elements with `<RowActionsMenu actions={[...]} />`.

- [ ] **Step 2: Fix wallet/users/[id]/beneficiaries/page.tsx**

Same pattern as Step 1.

- [ ] **Step 3: Fix merchants/[id]/page.tsx**

Same pattern. The merchants page may have view/edit/delete actions — map them as standard labels.

- [ ] **Step 4: Run tests and commit**

```bash
npx vitest run
git add \
  app/\(dashboard\)/wallet/kyc/page.tsx \
  app/\(dashboard\)/wallet/users/\[id\]/beneficiaries/page.tsx \
  app/\(dashboard\)/merchants/\[id\]/page.tsx
git commit -m "fix(cat3): migrate wallet and merchants table row actions to RowActionsMenu"
```

---

## Task 7: Batch 3d — Customer Care + Admin CAT3

**Files (7):**
- `app/(dashboard)/(authenticated)/customer-care/branch-locations/page.tsx`
- `app/(dashboard)/(authenticated)/customer-care/faqs/page.tsx`
- `app/(dashboard)/(authenticated)/customer-care/privacy-policy/page.tsx`
- `app/(dashboard)/(authenticated)/customer-care/terms-and-conditions/page.tsx`
- `app/(dashboard)/(authenticated)/services/page.tsx`
- `app/(dashboard)/administration/approval-levels/page.tsx`
- `app/(dashboard)/admin-users/page.tsx`

Follow the same pattern.

- [ ] **Step 1: Fix branch-locations/page.tsx**

In `app/(dashboard)/(authenticated)/customer-care/branch-locations/page.tsx`:

Add `import { RowActionsMenu } from "@/components/ui/row-actions-menu";`.

Find the actions column (around line 173). The current pattern has:
```tsx
<div className="flex gap-2 justify-center">
  <FdhActionButton variant="edit" size="sm" onClick={() => router.push(`/customer-care/branch-locations/${row.id}`)}>
    ...
  </FdhActionButton>
  ...
</div>
```

Replace with `<RowActionsMenu actions={[...]} />` using `onClick: () => router.push(...)` for navigation.

- [ ] **Step 2: Fix remaining 6 files**

Apply the same pattern to:
1. `app/(dashboard)/(authenticated)/customer-care/faqs/page.tsx`
2. `app/(dashboard)/(authenticated)/customer-care/privacy-policy/page.tsx`
3. `app/(dashboard)/(authenticated)/customer-care/terms-and-conditions/page.tsx`
4. `app/(dashboard)/(authenticated)/services/page.tsx`
5. `app/(dashboard)/administration/approval-levels/page.tsx` — has a single "Edit" action; `<RowActionsMenu actions={[{ label: translate("common.actions.edit"), onClick: () => handleEdit(config) }]} />`
6. `app/(dashboard)/admin-users/page.tsx`

- [ ] **Step 3: Run tests and commit**

```bash
npx vitest run
git add \
  app/\(dashboard\)/\(authenticated\)/customer-care/branch-locations/page.tsx \
  app/\(dashboard\)/\(authenticated\)/customer-care/faqs/page.tsx \
  app/\(dashboard\)/\(authenticated\)/customer-care/privacy-policy/page.tsx \
  app/\(dashboard\)/\(authenticated\)/customer-care/terms-and-conditions/page.tsx \
  app/\(dashboard\)/\(authenticated\)/services/page.tsx \
  app/\(dashboard\)/administration/approval-levels/page.tsx \
  app/\(dashboard\)/admin-users/page.tsx
git commit -m "fix(cat3): migrate customer-care and admin table row actions to RowActionsMenu"
```

---

## Task 8: Batch 4 — CAT2 banners migration + kit exception comment

**Files:**
- Modify: `app/(dashboard)/system/banners/page.tsx`
- Modify: `app/(dashboard)/wallet/tiers/page.tsx` (exception comment only)

### Background

`system/banners/page.tsx` renders a raw `<Table>` inside `TablePageCard`. The page has no row actions matching `RowActionsMenu` (delete is an icon-only ghost button, view is an external link) — keep those as-is inside the `DataTable` accessor.

`wallet/tiers/page.tsx` is a kit exception; no table migration needed. Only add a comment.

- [ ] **Step 1: Add kit-exception comment to wallet/tiers/page.tsx**

In `app/(dashboard)/wallet/tiers/page.tsx`, find the first raw `<Table>` or `<TableBody>` usage (look for `import { ... } from "@/components/ui/table"` and the first JSX Table element).

Add this comment on the line directly above the `<Table>` element:
```tsx
{/* kit-exception: dnd-kit tier reordering — DataTable does not support DnD row handles */}
<Table>
```

- [ ] **Step 2: Rewrite banners/page.tsx table to DataTable**

In `app/(dashboard)/system/banners/page.tsx`:

**Add** imports:
```tsx
import { DataTable, type DataTableColumn } from "@/components/data-table";
```

**Remove** these raw primitive imports:
```tsx
// Remove:
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
```

**Add** a `BannerRow` type and column definitions before the `return` statement:

```tsx
type BannerRow = {
  id: string;
  url: string;
  context: string;
  sortOrder: number;
  createdAt: string;
};

const bannerColumns: DataTableColumn<BannerRow>[] = [
  {
    id: "preview",
    header: translate("banners.preview"),
    accessor: (row) => (
      <div className="relative h-16 w-32 rounded-md border bg-muted overflow-hidden">
        <Image
          src={row.url}
          alt={translate("banners.previewAlt")}
          fill
          className="object-cover"
          unoptimized
        />
      </div>
    ),
  },
  {
    id: "context",
    header: translate("banners.context"),
    accessor: (row) => (
      <Badge variant="secondary">
        {translate(`banners.contexts.${row.context}`)}
      </Badge>
    ),
  },
  {
    id: "createdAt",
    header: translate("common.table.columns.createdAt"),
    accessor: (row) => new Date(row.createdAt).toLocaleDateString(),
    alignCenter: true,
  },
  {
    id: "actions",
    header: translate("common.table.columns.actions"),
    accessor: (row) => (
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="icon" asChild title={translate("banners.viewOriginal")}>
          <a href={row.url} target="_blank" rel="noopener noreferrer">
            <ExternalLink className="h-4 w-4" />
          </a>
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="text-destructive hover:text-destructive hover:bg-destructive/10"
          onClick={() => {
            setBannerToDelete(row.id);
            setDeleteDialogOpen(true);
          }}
          title={translate("common.actions.delete")}
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>
    ),
  },
];
```

**Replace** the table section inside `TablePageCard`. Find:
```tsx
{banners.length === 0 ? (
  <div className="text-center py-12">
    ...
  </div>
) : (
  <div className="border rounded-lg overflow-hidden">
    <Table>
      <TableHeader ...>
        ...
      </TableHeader>
      <TableBody>
        {banners.map(...)}
      </TableBody>
    </Table>
  </div>
)}
```

**Replace with:**
```tsx
{banners.length === 0 ? (
  <div className="text-center py-12">
    <ImageIcon className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
    <h3 className="text-lg font-medium">{translate("banners.emptyState.title")}</h3>
    <p className="text-sm text-muted-foreground mb-6">
      {translate("banners.emptyState.description")}
    </p>
    <Button onClick={() => setUploadDialogOpen(true)} variant="outline">
      <Plus className="h-4 w-4 mr-2" />
      {translate("common.actions.upload")}
    </Button>
  </div>
) : (
  <DataTable<BannerRow>
    data={banners}
    columns={bannerColumns}
    pageSize={20}
    showRowNumbers
  />
)}
```

Note: no `searchableKeys` on banners — the context `Select` in `controls` already filters by context server-side.

- [ ] **Step 3: Run tests**

```bash
npx vitest run
```

Expected: all tests PASS.

- [ ] **Step 4: Commit**

```bash
git add \
  app/\(dashboard\)/system/banners/page.tsx \
  app/\(dashboard\)/wallet/tiers/page.tsx
git commit -m "fix(cat2,cat4-exception): migrate banners table to DataTable; add kit-exception comment to wallet/tiers"
```

---

## Task 9: Batch 4 — CAT2 system/app-screens migration

**Files:**
- Rewrite: `app/(dashboard)/system/app-screens/page.tsx`

### Background

`app-screens/page.tsx` currently uses raw `<Table>` primitives with a custom `SortableScreenRow` component that includes `@dnd-kit` drag-and-drop for row reordering. The DataTable migration **drops DnD reordering** (DnD is not a DataTable feature; screen order can be managed via the Edit dialog instead). All other features are preserved: context tabs, CRUD dialogs, active/testing toggles per row.

By the time this task runs, Task 5 (Batch 3b) has already replaced the FdhActionButton actions in `SortableScreenRow` with `RowActionsMenu`. This task removes `SortableScreenRow` entirely and replaces the table section with `DataTable`.

- [ ] **Step 1: Remove DnD infrastructure**

In `app/(dashboard)/system/app-screens/page.tsx`:

**Remove** these imports:
```tsx
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
```

**Remove** `GripVertical` from the lucide-react imports.

**Remove** the `SortableScreenRow` component definition (the entire function, around lines 203–289).

**Remove** DnD-related state and handlers in `AppScreensPage`:
- `const sensors = useSensors(...)` 
- `const handleDragEnd = async (event: DragEndEvent) => {...}` 
- Any local `screens` state that was being mutated by `arrayMove` for drag reorder

Keep: `activeContext`, dialog states, `searchTerm`, mutation/query hooks, `handleEdit`, `handleDelete`, `handleToggleActive`, `handleToggleTesting`.

Also remove the `REORDER_SCREENS` mutation and its `useMutation` call if they're only used for DnD.

- [ ] **Step 2: Add DataTable column definitions**

**Add** imports:
```tsx
import { DataTable, type DataTableColumn } from "@/components/data-table";
import { RowActionsMenu } from "@/components/ui/row-actions-menu";
```

**Remove** raw table primitive imports:
```tsx
// Remove:
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
```

**Add** a type and column definitions. Place them above `AppScreensPage`:

```tsx
type AppScreen = {
  id: string;
  name: string;
  context: string;
  icon: string;
  order: number;
  isActive: boolean;
  isTesting: boolean;
  createdAt: string;
  updatedAt: string;
};
```

Inside `AppScreensPage`, define columns (note the handlers are from page scope):

```tsx
const columns: DataTableColumn<AppScreen>[] = [
  {
    id: "order",
    header: translate("appScreens.columns.order") || "Order",
    accessor: (screen) => <Badge variant="outline">{screen.order}</Badge>,
    sortKey: "order",
    alignCenter: true,
  },
  {
    id: "icon",
    header: translate("appScreens.columns.icon") || "Icon",
    accessor: (screen) => <IconRenderer iconName={screen.icon} className="h-6 w-6" />,
    alignCenter: true,
  },
  {
    id: "name",
    header: translate("appScreens.columns.name") || "Name",
    accessor: (screen) => <p className="font-medium">{screen.name}</p>,
    sortKey: "name",
  },
  {
    id: "isActive",
    header: translate("appScreens.columns.active") || "Active",
    accessor: (screen) => (
      <div className="flex justify-center">
        <Switch
          checked={screen.isActive}
          onCheckedChange={() => handleToggleActive(screen.id, screen.isActive)}
        />
      </div>
    ),
    alignCenter: true,
  },
  {
    id: "isTesting",
    header: translate("appScreens.columns.testing") || "Testing",
    accessor: (screen) => (
      <div className="flex justify-center">
        <Switch
          checked={screen.isTesting}
          onCheckedChange={() => handleToggleTesting(screen.id, screen.isTesting)}
        />
      </div>
    ),
    alignCenter: true,
  },
  {
    id: "actions",
    header: translate("common.table.columns.actions") || "Actions",
    accessor: (screen) => (
      <RowActionsMenu actions={[
        { label: "Details", onClick: () => router.push(`/system/app-screens/${screen.id}`) },
        { label: "Edit", onClick: () => handleEdit(screen) },
        { label: "Delete", onClick: () => handleDelete(screen.id, screen.name) },
      ]} />
    ),
  },
];
```

- [ ] **Step 3: Replace the table JSX**

Find the JSX section that renders the `DndContext`+`SortableContext`+`Table` tree. It looks like:
```tsx
<DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
  <SortableContext items={...} strategy={verticalListSortingStrategy}>
    <div className="border rounded-lg overflow-hidden">
      <Table>
        <TableHeader>...</TableHeader>
        <TableBody>
          {filteredScreens.map((screen, rowIndex) => (
            <SortableScreenRow key={screen.id} screen={screen} ... />
          ))}
        </TableBody>
      </Table>
    </div>
  </SortableContext>
</DndContext>
```

**Replace with:**
```tsx
<DataTable<AppScreen>
  data={filteredScreens}
  columns={columns}
  searchableKeys={["name"]}
  pageSize={20}
  searchPlaceholder={translate("appScreens.searchPlaceholder") || "Search screens..."}
  showRowNumbers
/>
```

Where `filteredScreens` is the existing filtered+sorted array derived from the query data.

- [ ] **Step 4: Run tests**

```bash
npx vitest run
```

Expected: all tests PASS.

- [ ] **Step 5: Commit**

```bash
git add app/\(dashboard\)/system/app-screens/page.tsx
git commit -m "fix(cat2): migrate app-screens table to DataTable; remove DnD row reordering"
```

---

## Self-Review Checklist

**Spec coverage:**
- CAT1 (1 file): ✓ Task 2
- CAT2 actionable (2 files): ✓ Tasks 8–9
- CAT2 exception (wallet/tiers): ✓ Task 8 Step 1
- CAT3 (28 files): ✓ Tasks 4–7
- CAT4 (4 files, 1 verify): ✓ Task 1
- CAT5 (13 files): ✓ Tasks 2–3

**Placeholder scan:** Tasks 3/5/6 use "apply same pattern" language, which is acceptable since the exact file content is not available at plan-write time — implementer must read each file. The key change (find actions column, replace FdhActionButton with RowActionsMenu) is fully specified with complete code examples in the lead file of each sub-batch.

**Type consistency:** `RowAction.label` is `string` throughout; `RowAction.variant` is `FdhActionButtonVariant` when explicit; `DataTableColumn<T>.accessor` returns `React.ReactNode` throughout. All consistent.

---
name: table-audit-design
description: Full audit of all table pages against the FDH Bank design system kit — gap report covering 5 categories across 50+ pages, with batched remediation plan
metadata:
  type: project
---

# Table Audit: Kit Compliance Gap Report

**Date:** 2026-05-28
**Scope:** All dashboard pages using `<Table>`, `DataTable`, or FdhActionButton inside columns
**Kit Rules:** Five requirements every table page must satisfy

---

## Kit Rules Reference

| # | Rule | Component Required |
|---|------|--------------------|
| CAT1 | Page is wrapped in `TablePageCard` | `components/ui/table-page-card.tsx` |
| CAT2 | Table rows use `DataTable` (not raw primitives) | `components/data-table.tsx` |
| CAT3 | Row actions use `RowActionsMenu` (not raw FdhActionButton per cell) | `components/ui/row-actions-menu.tsx` |
| CAT4 | Status/state cells use `StatusBadge` (not raw `Badge`) | `components/ui/status-badge.tsx` |
| CAT5 | Column filters passed via `filters` prop on `DataTable` | `DataTableProps.filters?: React.ReactNode` |

---

## Violations Matrix

Legend: ✗ violated · ✓ compliant · — not applicable

| File (relative to `app/(dashboard)/`) | CAT1 | CAT2 | CAT3 | CAT4 | CAT5 |
|---------------------------------------|------|------|------|------|------|
| **mobile-banking/scheduled-payments/page.tsx** | ✗ | ✓ | ✓ | — | ✗ |
| **system/app-screens/page.tsx** | ✓ | ✗ | ✗ | — | — |
| **system/banners/page.tsx** | ✓ | ✗ | — | — | — |
| **wallet/tiers/page.tsx** | ✓ | ✗† | — | — | — |
| mobile-banking/billers/client-view.tsx | ✓ | ✓ | ✗ | ✗ | ✗ |
| mobile-banking/billers/[id]/client-view.tsx | ✓ | ✓ | ✗ | ✗ | ✗ |
| system/exchange-rates/client-view.tsx | ✓ | ✓ | ✗ | ✗ | ✗ |
| administration/approval-levels/page.tsx | ✓ | ✓ | ✗ | ✗ | — |
| merchants/[id]/page.tsx | ✓ | ✓ | ✗ | — | — |
| mobile-banking/users/[id]/beneficiaries/page.tsx | ✓ | ✓ | ✗ | — | — |
| wallet/users/[id]/beneficiaries/page.tsx | ✓ | ✓ | ✗ | — | — |
| system/external-banks/client-view.tsx | ✓ | ✓ | ✗ | — | — |
| system/core-banking/[id]/page.tsx | ✓ | ✓ | ✗ | — | — |
| system/merchant-requirements/page.tsx | ✓ | ✓ | ✗ | — | — |
| admin-users/page.tsx | ✓ | ✓ | ✗ | — | — |
| (authenticated)/customer-care/branch-locations/page.tsx | ✓ | ✓ | ✗ | — | — |
| (authenticated)/customer-care/faqs/page.tsx | ✓ | ✓ | ✗ | — | — |
| (authenticated)/customer-care/privacy-policy/page.tsx | ✓ | ✓ | ✗ | — | — |
| (authenticated)/customer-care/terms-and-conditions/page.tsx | ✓ | ✓ | ✗ | — | — |
| (authenticated)/services/page.tsx | ✓ | ✓ | ✗ | — | ✗ |
| mobile-banking/cardless-withdrawals/page.tsx | ✓ | ✓ | ✗ | — | ✗ |
| mobile-banking/checkbook-requests/page.tsx | ✓ | ✓ | ✗ | — | ✗ |
| mobile-banking/registration-requests/page.tsx | ✓ | ✓ | ✗ | — | ✗ |
| mobile-banking/transactions/page.tsx | ✓ | ✓ | ✗ | — | ✗ |
| mobile-users/page.tsx | ✓ | ✓ | ✗ | — | — |
| system/admin-users/page.tsx | ✓ | ✓ | ✗ | — | ✗ |
| system/core-banking/page.tsx | ✓ | ✓ | ✗ | — | — |
| system/databases/page.tsx | ✓ | ✓ | ✗ | — | — |
| system/forms/page.tsx | ✓ | ✓ | ✗ | — | ✗ |
| system/migrations/page.tsx | ✓ | ✓ | ✗ | — | — |
| system/third-party/page.tsx | ✓ | ✓ | ✗ | — | — |
| system/workflows/page.tsx | ✓ | ✓ | ✗ | — | ✗ |
| wallet/kyc/page.tsx | ✓ | ✓ | ✗ | — | ✗ |
| mobile-banking/billers/reports/client-view.tsx | ✓ | ✓ | — | — | ✗ |
| (authenticated)/customer-care/tickets/page.tsx | ✓ | ✓ | — | — | ✗ |
| system/audit-logs/page.tsx | ✓ | ✓ | — | — | ✗ |
| system/login-attempts/page.tsx | ✓ | ✓ | — | — | ✗ |

† `wallet/tiers/page.tsx` uses `@dnd-kit` for drag-and-drop tier reordering. `DataTable` does not support DnD row handles. **Documented as intentional kit exception.** The plan adds a `/* kit-exception: dnd-kit tier reordering */` comment above the raw `<Table>` usage; no further remediation is required. Adding DnD support to `DataTable` is a separate feature, out of scope for this audit.

---

## Summary Counts

| Category | Violations | Effort per file |
|----------|-----------|-----------------|
| CAT1 — Missing TablePageCard | 1 | Low — wrap page content |
| CAT2 — Raw table primitives | 2 actionable + 1 exception† | Medium — rewrite table as DataTable |
| CAT3 — Raw FdhActionButton in columns | ~28 | Low per file — swap to RowActionsMenu |
| CAT4 — Raw Badge for status | 4 | Very low — import swap |
| CAT5 — Filters outside `filters` prop | 13 | Low — move JSX into prop |

Total files with at least one violation: **37**

---

## Detailed Findings

### CAT1 — Missing TablePageCard (1 file)

**`mobile-banking/scheduled-payments/page.tsx`**

The page renders its own card wrapper manually instead of using `TablePageCard`. Also has a CAT5 violation (filter controls inline above the table, not passed via `filters` prop).

---

### CAT2 — Raw Table Primitives (3 files)

**`system/app-screens/page.tsx`**

Uses `<Table>`, `<TableHeader>`, `<TableRow>`, `<TableCell>` primitives from `@/components/ui/table` directly. Has a custom action column with raw FdhActionButton (also CAT3). No search, no pagination.

**`system/banners/page.tsx`**

Same pattern — raw `<Table>` primitives. No actions, no search, no pagination.

**`wallet/tiers/page.tsx`** — Kit Exception

Custom `SortableTierRow` component using `@dnd-kit/core` and `@dnd-kit/sortable` for drag-and-drop tier reordering. `DataTable` does not support DnD row handles. Documented as an intentional kit exception — the plan adds a `/* kit-exception: dnd-kit tier reordering */` comment above the raw `<Table>` usage. No further remediation required. Adding DnD support to `DataTable` is a separate feature out of scope for this audit.

---

### CAT3 — Raw FdhActionButton in Columns (~28 files)

All use the pattern:
```tsx
// inside columnDef accessorFn or cell:
<FdhActionButton variant="view" onClick={() => router.push(...)}>View</FdhActionButton>
<FdhActionButton variant="edit" onClick={() => ...}>Edit</FdhActionButton>
<FdhActionButton variant="delete" onClick={() => ...}>Delete</FdhActionButton>
```

Should be:
```tsx
<RowActionsMenu actions={[
  { label: "View", onClick: () => router.push(...) },
  { label: "Edit", onClick: () => ... },
  { label: "Delete", onClick: () => ... },
]} />
```

`RowActionsMenu` auto-infers variant from label via `LABEL_VARIANT_MAP`, so no `variant` prop needed for standard labels.

**Files:** merchants/[id], mobile-banking/users/[id]/beneficiaries, mobile-banking/billers/client-view, mobile-banking/billers/[id]/client-view, wallet/users/[id]/beneficiaries, system/external-banks/client-view, system/core-banking/[id], system/merchant-requirements, **admin-users** (top-level `app/(dashboard)/admin-users/page.tsx`), customer-care/branch-locations, customer-care/faqs, customer-care/privacy-policy, customer-care/terms-and-conditions, services, mobile-banking/cardless-withdrawals, mobile-banking/checkbook-requests, mobile-banking/registration-requests, mobile-banking/transactions, mobile-users, **system/admin-users** (distinct file: `app/(dashboard)/system/admin-users/page.tsx`), system/app-screens, system/core-banking, system/databases, system/forms, system/migrations, system/third-party, system/workflows, wallet/kyc, administration/approval-levels

---

### CAT4 — Raw Badge for Status (4 files)

All use `<Badge variant="default" | "destructive">` (shadcn primitive) for an `isActive` boolean column instead of `<StatusBadge>`.

`StatusBadge` maps boolean / string states to the correct kit tokens (green for active, red for inactive, amber for pending, etc.) and uses the brand palette.

**Files and patterns:**

| File | Usage |
|------|-------|
| `mobile-banking/billers/client-view.tsx` | `<Badge>{row.isActive ? "Active" : "Inactive"}</Badge>` |
| `mobile-banking/billers/[id]/client-view.tsx` | Same pattern |
| `system/exchange-rates/client-view.tsx` | Same pattern |
| `administration/approval-levels/page.tsx` | `<Badge variant={row.isActive ? "default" : "destructive"}>` |

Fix:
```tsx
// before
<Badge variant={row.isActive ? "default" : "destructive"}>{row.isActive ? "Active" : "Inactive"}</Badge>

// after
<StatusBadge status={row.isActive ? "active" : "inactive"} />
```

---

### CAT5 — Filters Outside `filters` Prop (13 files)

All render filter `<Select>` or `<Input>` controls in the page body above the `<DataTable>` rather than passing them via the `filters` prop.

The `filters` prop was added to `DataTable` in the kit-compliance task. All filter JSX should live inside `<DataTable filters={<>...</>}>` so the DataTable toolbar renders them consistently (search left, filters right).

**Files:** mobile-banking/billers/reports/client-view, mobile-banking/scheduled-payments, customer-care/tickets, services, mobile-banking/cardless-withdrawals, mobile-banking/checkbook-requests, mobile-banking/registration-requests, mobile-banking/transactions, system/admin-users, system/forms, system/audit-logs, system/login-attempts, wallet/kyc

---

## Remediation Batches

Ordered by ascending effort. Fix one batch at a time. Each batch is independently releasable.

### Batch 1 — CAT4: StatusBadge swap (4 files)

Pure import swap. No logic changes. Highest confidence, lowest risk.

Files:
- `app/(dashboard)/mobile-banking/billers/client-view.tsx`
- `app/(dashboard)/mobile-banking/billers/[id]/client-view.tsx`
- `app/(dashboard)/system/exchange-rates/client-view.tsx`
- `app/(dashboard)/administration/approval-levels/page.tsx`

Pattern: replace `<Badge ...>` status cell with `<StatusBadge status={row.isActive ? "active" : "inactive"} />`.

---

### Batch 2 — CAT1 + CAT5: TablePageCard wrapper + filter migration (13 files)

`mobile-banking/scheduled-payments/page.tsx` has both CAT1 and CAT5 violations; fix both in a single pass. All other files in this batch are CAT5-only.

For the CAT1 file: wrap page content in `<TablePageCard title="..." description="...">` and move filter controls into `<DataTable filters={<>...</>}>` in the same commit.

For all other files: identify filter `<Select>` or `<Input>` controls rendered above `<DataTable>`, move them into `<DataTable filters={<>...</>}>`. State (filter values) stays in the page component; only the rendered filter JSX moves.

Files:
- `app/(dashboard)/mobile-banking/scheduled-payments/page.tsx` ← CAT1 + CAT5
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

---

### Batch 3 — CAT3: Migrate to RowActionsMenu (28 files, split into 4 sub-batches)

For each file:
1. Remove per-button `FdhActionButton` imports from column definitions
2. Add `RowActionsMenu` import from `@/components/ui/row-actions-menu`
3. Replace the actions cell with `<RowActionsMenu actions={[...]} />`

Labels map automatically via `LABEL_VARIANT_MAP`: `"View"` → view, `"Edit"` → edit, `"Delete"` → delete. Explicit `variant` only needed for non-standard labels. Use `disabled` / `hidden` props for conditional actions.

#### Batch 3a — Mobile Banking (7 files)

- `app/(dashboard)/mobile-banking/billers/client-view.tsx`
- `app/(dashboard)/mobile-banking/billers/[id]/client-view.tsx`
- `app/(dashboard)/mobile-banking/users/[id]/beneficiaries/page.tsx`
- `app/(dashboard)/mobile-banking/cardless-withdrawals/page.tsx`
- `app/(dashboard)/mobile-banking/checkbook-requests/page.tsx`
- `app/(dashboard)/mobile-banking/registration-requests/page.tsx`
- `app/(dashboard)/mobile-banking/transactions/page.tsx`

#### Batch 3b — System (11 files)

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

#### Batch 3c — Wallet + Merchants (3 files)

- `app/(dashboard)/wallet/kyc/page.tsx`
- `app/(dashboard)/wallet/users/[id]/beneficiaries/page.tsx`
- `app/(dashboard)/merchants/[id]/page.tsx`

#### Batch 3d — Customer Care + Admin (7 files)

- `app/(dashboard)/(authenticated)/customer-care/branch-locations/page.tsx`
- `app/(dashboard)/(authenticated)/customer-care/faqs/page.tsx`
- `app/(dashboard)/(authenticated)/customer-care/privacy-policy/page.tsx`
- `app/(dashboard)/(authenticated)/customer-care/terms-and-conditions/page.tsx`
- `app/(dashboard)/(authenticated)/services/page.tsx`
- `app/(dashboard)/administration/approval-levels/page.tsx`
- `app/(dashboard)/admin-users/page.tsx` ← top-level, distinct from `system/admin-users`

---

### Batch 4 — CAT2: Migrate raw tables to DataTable (2 files + 1 exception comment)

**`system/app-screens/page.tsx`** and **`system/banners/page.tsx`**: Full rewrite of the table section using `DataTable`. Define `ColumnDef[]` array, remove raw `<Table>` / `<TableHeader>` / `<TableRow>` / `<TableCell>` primitive imports.

**`wallet/tiers/page.tsx`** — exception only: add `/* kit-exception: dnd-kit tier reordering */` comment above the raw `<Table>` usage. No structural change.

---

## Open Questions

1. ~~**`wallet/tiers` drag-and-drop**~~ — **Resolved**: documented as intentional kit exception. No DnD work in this audit.
2. **Batch 3 conditional actions**: Some CAT3 files may have disabled/conditional actions (e.g., delete disabled unless user has permission). The `RowActionsMenu` `disabled` and `hidden` props handle this. Implementer should check each file for permission-gated buttons and map them to the appropriate prop.
3. ~~**StatusBadge available statuses**~~ — **Resolved**: `StatusBadge` supports `"active"` / `"inactive"` via `STATUS_TONE_MAP` with `.toUpperCase()` normalization. Batch 1 is safe to proceed.

---

## Non-violations Confirmed

The following files imported table primitives but were confirmed compliant on closer inspection (use primitives for sub-tables inside detail panels, not for main page tables):

- `system/third-party/clients/[id]/page.tsx` — detail sub-tables, already migrated to RowActionsMenu in kit-compliance task
- `system/forms/page.tsx` — not a CAT2 violation (main table uses `DataTable` correctly); has CAT3 + CAT5 violations tracked in the matrix above


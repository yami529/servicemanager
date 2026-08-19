# Table & Button Consistency Design

**Date:** 2026-05-16
**Goal:** Migrate all pages to use the existing shared table and button components consistently — eliminating ad-hoc color overrides, raw HTML table elements, and raw `Button` usage where `FdhActionButton` applies.

**Scope:** Buttons and tables only. No changes to CSS tokens, page layout wrappers, or component internals.

---

## Problem Statement

Two classes of inconsistency exist:

1. **Ad-hoc button color overrides** — Several pages apply inline `className` color hacks on `Button variant="outline"` (e.g. `text-amber-700 bg-amber-50`, `text-destructive bg-red-50`) bypassing the token system. The shared `FdhActionButton` already handles semantic coloring for `view / edit / delete / create / approve / reject`.

2. **Raw HTML `<table>` usage** — Several files use lowercase `<table>/<thead>/<tbody>/<th>/<td>` instead of shadcn's `<Table>` primitives or the shared `DataTable` wrapper, producing inconsistent header weights, cell padding, and row hover states.

---

## What Is Out of Scope (and Why)

| Item | Reason excluded |
|------|----------------|
| `system/app-screens/page.tsx` | DnD reorder table — `text-center` on all columns is intentional for compact drag-handle UI |
| `system/app-screens/[id]/page.tsx` | Same |
| `system/workflows/[id]/page.tsx` | Same |
| `components/workflows/page-workflows-manager.tsx` | Same |
| `system/backups/page.tsx` — main table | Already uses `DataTable` |
| `system/backups/page.tsx` — dialog tables (lines 608, 662) | Schema summary tables inside dialogs; conditional row coloring (red for mismatches) is semantic, not ad-hoc; migrating adds complexity for no visual gain |
| `system/backups/page.tsx` — action buttons | Buttons in the DataTable actions column use ad-hoc color overrides (`text-blue-700 bg-blue-50`, `text-amber-700 bg-amber-50`, `bg-fdh-orange`). Left for a future pass; the domain-specific actions (download, verify, restore, schedule) have no direct `FdhActionButton` variant and the right mapping needs a separate decision. |

---

## Section 1 — Button Migration

**Rule:** Actions matching `edit / delete / create` → `FdhActionButton` with the corresponding variant. Domain-specific actions (toggle status, back navigation) → plain `Button variant="outline"` with no className color overrides.

### `app/(dashboard)/mobile-banking/users/[id]/beneficiaries/page.tsx`

| Current | Target |
|---------|--------|
| `Button outline` + amber className override + asChild → Edit link | `FdhActionButton variant="edit"` asChild |
| `Button outline` + blue className override → Toggle status | `Button variant="outline"` (no className override) |
| `Button outline` + red className override via AlertDialogTrigger asChild → Delete | `FdhActionButton variant="delete"` asChild |
| `Button` (default) + asChild → Add link | `FdhActionButton variant="create"` asChild |
| `Button outline` + asChild → Add First (empty state) | `FdhActionButton variant="create"` asChild |

### `app/(dashboard)/wallet/users/[id]/beneficiaries/page.tsx`

Same pattern as mobile beneficiaries above.

---

## Section 2 — Table Migration

### 2a. DataTable (full search / sort / pagination)

These are plain data tables with no sticky headers or DnD. Migrate from raw HTML `<table>` to `DataTable` using typed `DataTableColumn<T>[]` definitions.

| File | Columns |
|------|---------|
| `app/(dashboard)/mobile-banking/users/[id]/beneficiaries/page.tsx` | name, type (badge), identifier, bank, status (StatusBadge), actions |
| `app/(dashboard)/wallet/users/[id]/beneficiaries/page.tsx` | Same shape |

No new `DataTable` props or API changes.

### 2b. Shadcn `<Table>` primitives (visual alignment only)

These are schema preview tables with monospaced data. `DataTable` does not support sticky headers and search/sort would be inappropriate for raw schema data. Migrate from lowercase HTML `<table>/<thead>/<th>/<td>` to shadcn `<Table>/<TableHeader>/<TableHead>/<TableCell>` for visual consistency (correct font weight on headers, consistent row hover, border behaviour).

**Font size:** The shadcn `<Table>` defaults to `text-sm`. `new/page.tsx` and `[id]/edit/page.tsx` use `text-xs` on the `<table>` element — preserve this by adding `className="text-xs"` to `<Table>`. `new-with-mapper/page.tsx` uses `text-sm` on `<table>` with `text-xs` only on `<td>`s — preserve `text-xs` per-cell via `<TableCell className="text-xs ...">`.

**Sticky headers:** `new/page.tsx` and `[id]/edit/page.tsx` already have `sticky top-0 bg-muted` on their `<thead>` — preserve this on `<TableHeader>`. `new-with-mapper/page.tsx` does not currently have sticky headers; add `className="sticky top-0 bg-muted"` to `<TableHeader>` as an improvement.

| File | Tables |
|------|--------|
| `app/(dashboard)/system/migrations/new/page.tsx` | 2 preview tables |
| `app/(dashboard)/system/migrations/new-with-mapper/page.tsx` | 1 preview table |
| `app/(dashboard)/system/migrations/[id]/edit/page.tsx` | 2 preview tables |

---

## Implementation Order

1. **Section 1** — Button fixes (lowest risk, no structural changes)
2. **Section 2a** — DataTable migrations for beneficiaries (both files share the same column shape; do together)
3. **Section 2b** — Shadcn Table primitive swap for migrations pages (mechanical find-replace)

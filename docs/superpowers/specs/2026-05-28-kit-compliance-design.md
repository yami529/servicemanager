# Kit Compliance — Design Spec

**Date:** 2026-05-28
**Source:** FDH Bank Design System (`public/ui_kits/admin/`)
**Scope:** Three production components that diverge from the kit's interaction rules.

---

## Background

The design kit (extracted from Claude Design, audited against the live codebase) defines five component rules that every admin table page must follow:

1. All filters + search in one toolbar row
2. Export buttons in the card header (opt-in)
3. Action button tones: blue / red / yellow, full-color hover glow
4. Max 3 inline action buttons, overflow → More dropdown
5. Action buttons fill solid + white text on hover

The production codebase diverges on rules 3, 4, and 5. This spec covers the three fixes required to bring it into compliance, to be implemented one at a time.

---

## Fix 1 — `FdhActionButton` hover states

**File:** `components/ui/fdh-action-button.tsx`

### What changes

`VARIANT_STYLE_MAP` hover classes — replace faint ghost hover with full solid fill + white text.

| Variant | Current | New |
|---|---|---|
| `view`, `edit`, `approve`, `default` | `hover:bg-primary/5 hover:text-primary` | `hover:bg-primary hover:text-white` |
| `delete`, `reject` | `hover:bg-destructive/5 hover:text-destructive` | `hover:bg-destructive hover:text-white` |
| `warning` | `hover:bg-fdh-orange/5 hover:text-fdh-orange` | `hover:bg-fdh-orange hover:text-white` |
| `success` | `hover:bg-emerald-50 hover:text-emerald-600` | `hover:bg-emerald-600 hover:text-white` |
| `cancel`, `back` | `hover:bg-slate-50 hover:text-slate-600` | `hover:bg-slate-600 hover:text-white` |

### What doesn't change

- Variant names, prop interface, icon mapping — untouched
- Resting state styles (border, text color) — untouched
- `create` and `submit` variants already fill solid — untouched
- No callsite changes needed

---

## Fix 2 — `RowActionsMenu` inline button pattern

**File:** `components/ui/row-actions-menu.tsx`

### What changes

Replace the all-in-dropdown pattern with the kit's inline-buttons-plus-overflow pattern. Same import path — no callsite import changes.

**New `RowAction` interface:**

```ts
type RowAction = {
  label: string
  variant?: FdhActionButtonVariant   // inferred from label if omitted
  icon?: React.ReactNode
  onClick: () => void
  disabled?: boolean
  hidden?: boolean
}
```

Removing the old `variant?: "default" | "destructive"` field (Radix `DropdownMenuItem` variant) — replaced by `FdhActionButtonVariant`.

**New rendering logic:**

- Filter `hidden` actions
- `maxVisible` prop (default `3`)
- If `visible.length <= maxVisible`: render all inline as `FdhActionButton`
- If `visible.length > maxVisible`: render first `maxVisible - 1` inline + a **More** `DropdownMenu` for the rest
- **Label inference** — if `variant` is not provided, map from lowercase label:
  - `"view"`, `"details"` → `view`
  - `"edit"`, `"update"` → `edit`
  - `"delete"`, `"remove"` → `delete`
  - `"approve"`, `"verify"`, `"enable"` → `approve`
  - `"reject"`, `"cancel"`, `"revoke"`, `"block"`, `"deny"` → `reject`
  - `"freeze"`, `"warn"`, `"flag"`, `"hold"` → `warning`
  - `"unfreeze"`, `"release"`, `"resend"`, `"unlock"` → `success`
  - anything else → `default`
- **More dropdown** items: rendered as `DropdownMenuItem` with text color matching the variant tone (primary blue for view/edit/approve, destructive red for delete/reject, `fdh-orange` for warning, emerald for success, slate for cancel/back). Hover background is a faint tint of that tone (~8–10% opacity) — consistent with standard dropdown behavior, not a full solid fill.
- **Disabled actions in the overflow dropdown**: render as a `DropdownMenuItem` with the `disabled` prop set. Radix applies reduced opacity and removes pointer events. Items are never omitted — callers control visibility via `hidden`, not `disabled`.

### Callsite migration

Pages currently passing `variant: "destructive"` on a `RowAction` need the field renamed to `variant: "delete"` (or `"reject"`). Affects ~8 files. This is a mechanical find-and-replace — no logic changes.

Pages that don't pass `variant` at all (relying on the old default) will get tone inferred from their label strings — no changes needed if labels match the inference map.

---

## Fix 3 — `DataTable` filters slot

**File:** `components/data-table.tsx`

### What changes

Add a `filters?: React.ReactNode` prop. Render it right-aligned in the same toolbar row as the search input.

**New toolbar layout:**

```
[Search input — flex-1 max-w-xs]    [filters slot — flex items-center gap-2]
```

**Rows-per-page input** moves out of the toolbar row into the pagination footer — it is a pagination control, not a filter. It sits left of the page counter in the footer.

**Props addition:**

```ts
type DataTableProps<T> = {
  // ... existing props
  filters?: React.ReactNode   // optional; renders right-aligned in search toolbar row
}
```

### Global layout change

Moving rows-per-page to the footer affects every `DataTable` instance, not just pages using `filters`. The toolbar will shrink by one element for all tables — this is intentional. Rows-per-page is a pagination control and belongs with the pagination footer, not in the filter toolbar. This is a deliberate global improvement, not a side effect.

### What doesn't change

- All existing props and server-mode behaviour — untouched
- Filter state management stays in the page — `DataTable` is a dumb slot, not a filter manager

### Callsite migration (optional, incremental)

Pages that currently render their own filter controls above `<DataTable>` can migrate them into the `filters` prop at their own pace. No forced migration — the slot is additive.

---

## Sequence

1. Fix 1 (hover states) — no callsite changes, safe to ship alone. Update existing hover-state test in `components/ui/button.test.tsx` to cover `FdhActionButton` solid-fill hover classes.
2. Fix 2 (RowActionsMenu) — update component + mechanical callsite migration. Update any existing `RowActionsMenu` tests; add tests for: inline rendering when ≤ maxVisible, overflow dropdown when > maxVisible, label inference, disabled item rendering.
3. Fix 3 (DataTable filters) — additive prop + rows-per-page footer move. Verify existing `DataTable` tests still pass; add a test confirming the `filters` slot renders right-aligned when provided.

Each fix is independently shippable and reviewable.

---

## Out of scope

- Export buttons (PDF/XLSX) in `TablePageCard` — kit marks this opt-in; pages can add to `controls` prop as needed
- Dark mode hover colours — covered by existing Tailwind dark: modifiers once light-mode is correct
- New `freeze`/`unfreeze` named variants on `FdhActionButton` — label inference in `RowActionsMenu` covers these; adding named variants is a future enhancement

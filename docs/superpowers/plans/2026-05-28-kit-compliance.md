# Kit Compliance Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bring three production components into compliance with the FDH Bank design kit's interaction rules — full-color action button hover states, inline row-actions with overflow dropdown, and a filters slot on DataTable.

**Architecture:** Three independent, sequentially-shippable fixes. Fix 1 (hover states) is a pure style change with no callsite impact. Fix 2 (RowActionsMenu) replaces the all-in-dropdown pattern with inline buttons + overflow and migrates one callsite. Fix 3 (DataTable) adds a `filters` prop and moves rows-per-page to the footer as a global layout improvement.

**Tech Stack:** Next.js 16, React 19, TypeScript, Tailwind CSS v4, shadcn/ui (Radix primitives), lucide-react, Vitest + Testing Library.

---

## File Map

| File | Action | Reason |
|---|---|---|
| `components/ui/fdh-action-button.tsx` | Modify | Update hover classes in `VARIANT_STYLE_MAP` |
| `components/ui/button.test.tsx` | Modify | Add `FdhActionButton` hover-state coverage |
| `components/ui/row-actions-menu.tsx` | Rewrite | Replace all-dropdown with inline-buttons + overflow pattern |
| `__tests__/components/ui/row-actions-menu.test.tsx` | Rewrite | Replace old dropdown tests; add inline, overflow, inference, disabled tests |
| `app/(dashboard)/system/third-party/clients/[id]/page.tsx` | Modify | Migrate `variant: "destructive"` → `variant: "delete"` |
| `components/data-table.tsx` | Modify | Add `filters` prop; move rows-per-page to footer |
| `__tests__/components/data-table-server-mode.test.tsx` | Modify | Add filters slot test; verify rows-per-page in footer |

---

## Task 1: FdhActionButton — solid hover states

**Files:**
- Modify: `components/ui/fdh-action-button.tsx`
- Modify: `components/ui/button.test.tsx`

### Background

`FdhActionButton` wraps shadcn `Button` with named variants (view, edit, delete, etc.). The `VARIANT_STYLE_MAP` object provides per-variant Tailwind class strings that override the base button. Currently hover classes are faint ghost fills (`hover:bg-primary/5`) — the kit requires full solid fill + white text.

The component renders a `<Button variant="outline">` base for most action variants. The override classes in `VARIANT_STYLE_MAP` are applied via `cn()`. Changing the hover classes here is sufficient — no structural change needed.

---

- [ ] **Step 1: Write the failing tests**

Add to `components/ui/button.test.tsx` — place after the existing `describe('Button Component')` block:

```tsx
import { FdhActionButton } from "./fdh-action-button"

describe("FdhActionButton hover states", () => {
  it("view variant has solid-fill hover class", () => {
    render(<FdhActionButton variant="view">View</FdhActionButton>)
    const btn = screen.getByRole("button")
    expect(btn.className).toContain("hover:bg-primary")
    expect(btn.className).toContain("hover:text-white")
    expect(btn.className).not.toContain("hover:bg-primary/5")
  })

  it("delete variant has solid destructive hover class", () => {
    render(<FdhActionButton variant="delete">Delete</FdhActionButton>)
    const btn = screen.getByRole("button")
    expect(btn.className).toContain("hover:bg-destructive")
    expect(btn.className).toContain("hover:text-white")
    expect(btn.className).not.toContain("hover:bg-destructive/5")
  })

  it("warning variant has solid orange hover class", () => {
    render(<FdhActionButton variant="warning">Warn</FdhActionButton>)
    const btn = screen.getByRole("button")
    expect(btn.className).toContain("hover:bg-fdh-orange")
    expect(btn.className).toContain("hover:text-white")
  })

  it("success variant has solid emerald hover class", () => {
    render(<FdhActionButton variant="success">OK</FdhActionButton>)
    const btn = screen.getByRole("button")
    expect(btn.className).toContain("hover:bg-emerald-600")
    expect(btn.className).toContain("hover:text-white")
  })

  it("cancel variant has solid slate hover class", () => {
    render(<FdhActionButton variant="cancel">Cancel</FdhActionButton>)
    const btn = screen.getByRole("button")
    expect(btn.className).toContain("hover:bg-slate-600")
    expect(btn.className).toContain("hover:text-white")
  })
})
```

- [ ] **Step 2: Run tests — expect failures**

```bash
cd /subsystem/home/jimmykamanga/Documents/Play/service_manager
npx vitest run components/ui/button.test.tsx
```

Expected: 5 new tests FAIL (classes contain `/5` not solid fill).

- [ ] **Step 3: Update VARIANT_STYLE_MAP hover classes**

In `components/ui/fdh-action-button.tsx`, replace the `VARIANT_STYLE_MAP` constant:

```ts
const VARIANT_STYLE_MAP: Record<FdhActionButtonVariant, string> = {
  view:    "border-primary text-primary hover:bg-primary hover:text-white",
  edit:    "border-primary text-primary hover:bg-primary hover:text-white",
  approve: "border-primary text-primary hover:bg-primary hover:text-white",
  default: "border-primary text-primary hover:bg-primary hover:text-white",
  delete:  "border-destructive text-destructive hover:bg-destructive hover:text-white",
  reject:  "border-destructive text-destructive hover:bg-destructive hover:text-white",
  warning: "border-fdh-orange text-fdh-orange hover:bg-fdh-orange hover:text-white",
  success: "border-emerald-600 text-emerald-600 hover:bg-emerald-600 hover:text-white dark:border-emerald-400 dark:text-emerald-400 dark:hover:bg-emerald-500 dark:hover:text-white",
  submit:  "bg-fdh-orange hover:bg-fdh-orange/90 text-white",
  cancel:  "border-slate-400 text-slate-600 hover:bg-slate-600 hover:text-white dark:border-slate-500 dark:text-slate-400 dark:hover:bg-slate-600 dark:hover:text-white",
  back:    "border-slate-400 text-slate-600 hover:bg-slate-600 hover:text-white dark:border-slate-500 dark:text-slate-400 dark:hover:bg-slate-600 dark:hover:text-white",
  create:  "bg-primary text-primary-foreground hover:bg-primary/90",
}
```

- [ ] **Step 4: Run tests — expect all pass**

```bash
npx vitest run components/ui/button.test.tsx
```

Expected: All tests PASS (9 total — 4 original + 5 new).

- [ ] **Step 5: Commit**

```bash
git add components/ui/fdh-action-button.tsx components/ui/button.test.tsx
git commit -m "feat(ui): solid-fill hover states on FdhActionButton"
```

---

## Task 2: RowActionsMenu — inline buttons + overflow

**Files:**
- Rewrite: `components/ui/row-actions-menu.tsx`
- Rewrite: `__tests__/components/ui/row-actions-menu.test.tsx`
- Modify: `app/(dashboard)/system/third-party/clients/[id]/page.tsx`

### Background

The current `RowActionsMenu` puts every action in a single `MoreHorizontal` dropdown. The kit requires: up to `maxVisible` actions rendered as inline `FdhActionButton` elements, with overflow actions in a `DropdownMenu`. Variant is inferred from the action's `label` string when not explicitly provided.

The component keeps the same import path and `RowActionsMenu` export name — no other import changes needed. The `RowAction` type's `variant` field changes from Radix's `"default" | "destructive"` to `FdhActionButtonVariant` — one callsite uses `variant: "destructive"` and needs updating.

The inference map converts lowercase label to `FdhActionButtonVariant`:
- `view`, `details` → `view`
- `edit`, `update` → `edit`
- `delete`, `remove` → `delete`
- `approve`, `verify`, `enable` → `approve`
- `reject`, `cancel`, `revoke`, `block`, `deny` → `reject`
- `freeze`, `warn`, `flag`, `hold` → `warning`
- `unfreeze`, `release`, `resend`, `unlock` → `success`
- anything else → `default`

Dropdown overflow items use `DropdownMenuItem` with text-color + faint-tint hover matching the variant tone. Disabled actions render as disabled `DropdownMenuItem` — Radix handles reduced opacity and removes pointer events.

---

- [ ] **Step 1: Write the failing tests**

Replace the entire contents of `__tests__/components/ui/row-actions-menu.test.tsx`:

```tsx
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RowActionsMenu } from "@/components/ui/row-actions-menu";

describe("RowActionsMenu", () => {
  // ── Inline rendering ────────────────────────────────────────────────────

  it("renders all actions inline when count <= maxVisible (3)", () => {
    render(
      <RowActionsMenu
        actions={[
          { label: "View", onClick: vi.fn() },
          { label: "Edit", onClick: vi.fn() },
          { label: "Delete", onClick: vi.fn() },
        ]}
      />
    );
    // All three buttons visible without opening a dropdown
    expect(screen.getByRole("button", { name: /view/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /edit/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /delete/i })).toBeInTheDocument();
    // No "More" trigger
    expect(screen.queryByRole("button", { name: /more/i })).not.toBeInTheDocument();
  });

  it("calls onClick when an inline button is clicked", async () => {
    const user = userEvent.setup();
    const handleClick = vi.fn();
    render(<RowActionsMenu actions={[{ label: "View", onClick: handleClick }]} />);
    await user.click(screen.getByRole("button", { name: /view/i }));
    expect(handleClick).toHaveBeenCalledOnce();
  });

  // ── Overflow dropdown ────────────────────────────────────────────────────

  it("shows maxVisible-1 inline + More button when count > maxVisible", () => {
    render(
      <RowActionsMenu
        actions={[
          { label: "View", onClick: vi.fn() },
          { label: "Edit", onClick: vi.fn() },
          { label: "Delete", onClick: vi.fn() },
          { label: "Approve", onClick: vi.fn() },
        ]}
      />
    );
    // 2 inline (maxVisible-1 = 2)
    expect(screen.getByRole("button", { name: /view/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /edit/i })).toBeInTheDocument();
    // 3rd action is in More, not inline
    expect(screen.queryByRole("button", { name: /delete/i })).not.toBeInTheDocument();
    // More button present
    expect(screen.getByRole("button", { name: /more/i })).toBeInTheDocument();
  });

  it("shows overflow actions in the More dropdown", async () => {
    const user = userEvent.setup();
    render(
      <RowActionsMenu
        actions={[
          { label: "View", onClick: vi.fn() },
          { label: "Edit", onClick: vi.fn() },
          { label: "Delete", onClick: vi.fn() },
          { label: "Approve", onClick: vi.fn() },
        ]}
      />
    );
    await user.click(screen.getByRole("button", { name: /more/i }));
    expect(screen.getByRole("menuitem", { name: /delete/i })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /approve/i })).toBeInTheDocument();
  });

  it("calls onClick for an overflow action", async () => {
    const user = userEvent.setup();
    const handleDelete = vi.fn();
    render(
      <RowActionsMenu
        actions={[
          { label: "View", onClick: vi.fn() },
          { label: "Edit", onClick: vi.fn() },
          { label: "Delete", onClick: handleDelete },
          { label: "Approve", onClick: vi.fn() },
        ]}
      />
    );
    await user.click(screen.getByRole("button", { name: /more/i }));
    await user.click(screen.getByRole("menuitem", { name: /delete/i }));
    expect(handleDelete).toHaveBeenCalledOnce();
  });

  // ── Label inference ──────────────────────────────────────────────────────

  it("infers delete variant from 'Delete' label", () => {
    render(<RowActionsMenu actions={[{ label: "Delete", onClick: vi.fn() }]} />);
    const btn = screen.getByRole("button", { name: /delete/i });
    // FdhActionButton delete variant uses border-destructive
    expect(btn.className).toContain("border-destructive");
  });

  it("infers view variant from 'View' label", () => {
    render(<RowActionsMenu actions={[{ label: "View", onClick: vi.fn() }]} />);
    const btn = screen.getByRole("button", { name: /view/i });
    expect(btn.className).toContain("border-primary");
  });

  it("infers warning variant from 'Freeze' label", () => {
    render(<RowActionsMenu actions={[{ label: "Freeze", onClick: vi.fn() }]} />);
    const btn = screen.getByRole("button", { name: /freeze/i });
    expect(btn.className).toContain("border-fdh-orange");
  });

  it("uses explicit variant over label inference", () => {
    render(
      <RowActionsMenu
        actions={[{ label: "Do something", variant: "delete", onClick: vi.fn() }]}
      />
    );
    const btn = screen.getByRole("button", { name: /do something/i });
    expect(btn.className).toContain("border-destructive");
  });

  // ── hidden / disabled ────────────────────────────────────────────────────

  it("omits hidden actions from inline and dropdown", async () => {
    const user = userEvent.setup();
    render(
      <RowActionsMenu
        actions={[
          { label: "View", onClick: vi.fn() },
          { label: "Hidden", onClick: vi.fn(), hidden: true },
        ]}
      />
    );
    expect(screen.getByRole("button", { name: /view/i })).toBeInTheDocument();
    expect(screen.queryByText("Hidden")).not.toBeInTheDocument();
  });

  it("renders disabled overflow items as disabled DropdownMenuItem", async () => {
    const user = userEvent.setup();
    render(
      <RowActionsMenu
        actions={[
          { label: "View", onClick: vi.fn() },
          { label: "Edit", onClick: vi.fn() },
          { label: "Delete", onClick: vi.fn(), disabled: true },
          { label: "Approve", onClick: vi.fn() },
        ]}
      />
    );
    await user.click(screen.getByRole("button", { name: /more/i }));
    const item = screen.getByRole("menuitem", { name: /delete/i });
    expect(item).toBeInTheDocument();
    expect(item).toHaveAttribute("data-disabled");
  });
});
```

- [ ] **Step 2: Run tests — expect failures**

```bash
npx vitest run __tests__/components/ui/row-actions-menu.test.tsx
```

Expected: Most tests FAIL (current component renders a single trigger button, not inline buttons).

- [ ] **Step 3: Rewrite row-actions-menu.tsx**

Replace the entire contents of `components/ui/row-actions-menu.tsx`:

```tsx
"use client";

import React from "react";
import { MoreHorizontal } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import {
  FdhActionButton,
  type FdhActionButtonVariant,
} from "@/components/ui/fdh-action-button";
import { cn } from "@/lib/utils";

export type RowAction = {
  label: string;
  /** Auto-inferred from label when omitted. */
  variant?: FdhActionButtonVariant;
  icon?: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  hidden?: boolean;
};

type RowActionsMenuProps = {
  actions: RowAction[];
  /** Max inline buttons before overflow into More. Default 3. */
  maxVisible?: number;
};

const LABEL_VARIANT_MAP: Record<string, FdhActionButtonVariant> = {
  view: "view",
  details: "view",
  edit: "edit",
  update: "edit",
  delete: "delete",
  remove: "delete",
  approve: "approve",
  verify: "approve",
  enable: "approve",
  reject: "reject",
  cancel: "reject",
  revoke: "reject",
  block: "reject",
  deny: "reject",
  freeze: "warning",
  warn: "warning",
  flag: "warning",
  hold: "warning",
  unfreeze: "success",
  release: "success",
  resend: "success",
  unlock: "success",
};

function inferVariant(action: RowAction): FdhActionButtonVariant {
  if (action.variant) return action.variant;
  return LABEL_VARIANT_MAP[action.label.toLowerCase()] ?? "default";
}

/** Text + hover-bg color for a given variant, used inside the More dropdown. */
function dropdownItemClass(variant: FdhActionButtonVariant): string {
  switch (variant) {
    case "delete":
    case "reject":
      return "text-destructive focus:bg-destructive/10 focus:text-destructive";
    case "warning":
      return "text-fdh-orange focus:bg-fdh-orange/10 focus:text-fdh-orange";
    case "success":
      return "text-emerald-600 focus:bg-emerald-600/10 focus:text-emerald-600";
    default:
      return "text-primary focus:bg-primary/10 focus:text-primary";
  }
}

export function RowActionsMenu({ actions, maxVisible = 3 }: RowActionsMenuProps) {
  const visible = actions.filter((a) => !a.hidden);
  if (visible.length === 0) return null;

  const inlineCount = visible.length <= maxVisible ? visible.length : maxVisible - 1;
  const inlineActions = visible.slice(0, inlineCount);
  const overflowActions = visible.slice(inlineCount);

  return (
    <div className="flex items-center gap-1.5">
      {inlineActions.map((action, i) => {
        const variant = inferVariant(action);
        return (
          <FdhActionButton
            key={i}
            variant={variant}
            size="sm"
            icon={action.icon}
            onClick={action.onClick}
            disabled={action.disabled}
          >
            {action.label}
          </FdhActionButton>
        );
      })}

      {overflowActions.length > 0 && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" className="h-8 gap-1 px-2">
              <MoreHorizontal className="size-4" />
              <span>More</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {overflowActions.map((action, i) => {
              const variant = inferVariant(action);
              return (
                <DropdownMenuItem
                  key={i}
                  onClick={action.onClick}
                  disabled={action.disabled}
                  className={cn("flex items-center gap-2", dropdownItemClass(variant))}
                >
                  {action.icon}
                  {action.label}
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}
```

- [ ] **Step 4: Run tests — expect all pass**

```bash
npx vitest run __tests__/components/ui/row-actions-menu.test.tsx
```

Expected: All tests PASS.

- [ ] **Step 5: Migrate the one callsite using `variant: "destructive"`**

In `app/(dashboard)/system/third-party/clients/[id]/page.tsx` at line ~269, find the `RowAction` object:

```ts
// Before
{
  icon: <Trash2 className="h-4 w-4" />,
  onClick: () => updateTokenStatus(row.id, "revoke"),
  hidden: row.status === "REVOKED",
  variant: "destructive",
},
```

Change to:

```ts
// After
{
  icon: <Trash2 className="h-4 w-4" />,
  label: "Revoke",
  onClick: () => updateTokenStatus(row.id, "revoke"),
  hidden: row.status === "REVOKED",
  variant: "reject",
},
```

> Note: check the surrounding `RowAction` object for a `label` field — if it already has one, only change `variant`. The label `"Revoke"` triggers the inference map too (`revoke` → `reject`) so `variant` is technically redundant, but explicit is fine.

- [ ] **Step 6: Run full test suite — confirm no regressions**

```bash
npx vitest run
```

Expected: All tests PASS.

- [ ] **Step 7: Commit**

```bash
git add components/ui/row-actions-menu.tsx \
        __tests__/components/ui/row-actions-menu.test.tsx \
        "app/(dashboard)/system/third-party/clients/[id]/page.tsx"
git commit -m "feat(ui): inline action buttons with overflow in RowActionsMenu"
```

---

## Task 3: DataTable — filters slot + rows-per-page to footer

**Files:**
- Modify: `components/data-table.tsx`
- Modify: `__tests__/components/data-table-server-mode.test.tsx`

### Background

`DataTable` currently renders a two-element toolbar row: search input (left) + rows-per-page input (right). The kit requires the toolbar to be: search (left) + `filters` slot (right). Rows-per-page is a pagination control and belongs in the footer alongside the page counter and prev/next buttons.

The `filters` prop is `React.ReactNode` — `DataTable` renders it right-aligned in the toolbar and manages nothing about it. Filter state stays in the caller.

This is a **global layout change**: every `DataTable` instance loses the rows-per-page from the toolbar and gains it in the footer. This is intentional.

---

- [ ] **Step 1: Write the failing tests**

Add to `__tests__/components/data-table-server-mode.test.tsx` after the existing tests:

```tsx
describe("DataTable toolbar and filters slot", () => {
  it("renders filters content right-aligned in the toolbar when provided", () => {
    render(
      <DataTable
        data={data}
        columns={columns}
        filters={<select data-testid="status-filter"><option>All</option></select>}
      />
    );
    expect(screen.getByTestId("status-filter")).toBeInTheDocument();
  });

  it("renders nothing in the filters slot when filters prop is absent", () => {
    const { container } = render(<DataTable data={data} columns={columns} />);
    // Toolbar row should only contain the search input
    const toolbar = container.querySelector("[data-testid='toolbar']");
    // The rows-per-page input now lives in the footer, not the toolbar
    // Confirm: only one input in the toolbar (the search box)
    const toolbarInputs = toolbar?.querySelectorAll("input") ?? [];
    expect(toolbarInputs.length).toBe(1);
  });

  it("rows-per-page input appears in the pagination footer, not the toolbar", () => {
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
    const footer = screen.getByTestId("pagination-footer");
    expect(footer.querySelector("input[type='number']")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run tests — expect failures**

```bash
npx vitest run __tests__/components/data-table-server-mode.test.tsx
```

Expected: 3 new tests FAIL (no `data-testid="toolbar"`, no `filters` prop, rows-per-page still in toolbar).

- [ ] **Step 3: Update DataTable**

In `components/data-table.tsx`:

**a) Add `filters` to the props type** (around line 111):

```ts
export type DataTableProps<T> = {
  // ... all existing props unchanged ...
  filters?: React.ReactNode;
};
```

**b) Add `filters` to the function signature** (around line 155):

```ts
export function DataTable<T extends Record<string, any>>({
  // ... all existing destructured props ...
  filters,
}: DataTableProps<T>) {
```

**c) Replace the toolbar `<div>` block** (currently lines ~324–362 — the `<div className="space-y-4">` starts here; replace only the first inner div that contains search + rows-per-page):

Replace:
```tsx
<div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
  {!hideSearch && (
    <Input
      placeholder={searchPlaceholder || searchPlaceholderDefault}
      value={search}
      onChange={(event) => {
        const value = event.target.value;
        if (!isControlledSearch) {
          setSearchState(value);
        }
        setPage(1);
        if (isServerMode && onSearch) {
          onSearch(value);
        }
      }}
      className="h-8 w-full max-w-xs text-sm"
    />
  )}
  <div className="flex items-center gap-2 text-xs sm:text-sm">
    <span className="text-muted-foreground">{translate("common.table.rowsPerPage")}</span>
    <Input
      type="number"
      min={1}
      max={500}
      value={pageSizeState}
      onChange={(event) => {
        const next = Number(event.target.value) || 1;
        const clamped = Math.min(Math.max(next, 1), 500);
        setPageSizeState(clamped);
        if (!isServerMode) setPage(1);
        if (isServerMode && onPageSizeChange) {
          onPageSizeChange(clamped);
        }
      }}
      className="h-8 w-20 text-sm"
    />
  </div>
</div>
```

With:
```tsx
{(!hideSearch || filters) && (
  <div
    data-testid="toolbar"
    className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
  >
    {!hideSearch && (
      <Input
        placeholder={searchPlaceholder || searchPlaceholderDefault}
        value={search}
        onChange={(event) => {
          const value = event.target.value;
          if (!isControlledSearch) {
            setSearchState(value);
          }
          setPage(1);
          if (isServerMode && onSearch) {
            onSearch(value);
          }
        }}
        className="h-8 w-full max-w-xs text-sm"
      />
    )}
    {filters && (
      <div className="flex items-center gap-2 flex-wrap">{filters}</div>
    )}
  </div>
)}
```

**d) Update the pagination footer** to include rows-per-page (currently starts around line 468 with `{total > 0 && (`). Replace the inner div structure:

Replace:
```tsx
{total > 0 && (
  <div className="flex flex-col gap-2 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
    <div>
      {translate("common.table.page")} {currentPage} {translate("common.table.of")} {totalPages} - {total} {translate("common.table.totalRecords")}
    </div>
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-xs sm:text-sm">{translate("common.table.goToPage")}</span>
      <Input
        type="number"
        min={1}
        max={totalPages}
        value={currentPage}
        onChange={(event) => {
          const next = Number(event.target.value) || 1;
          const clamped = Math.min(Math.max(next, 1), totalPages);
          if (isServerMode && onPageChange) {
            onPageChange(clamped);
          } else {
            setPage(clamped);
          }
        }}
        className="h-8 w-20 text-sm"
      />
      <div className="flex gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={currentPage === 1}
          onClick={() => {
            if (isServerMode && onPageChange) {
              onPageChange(Math.max(1, currentPage - 1));
            } else {
              setPage((previous) => Math.max(1, previous - 1));
            }
          }}
        >
          {translate("common.table.previous")}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={currentPage === totalPages}
          onClick={() => {
            if (isServerMode && onPageChange) {
              onPageChange(Math.min(totalPages, currentPage + 1));
            } else {
              setPage((previous) => Math.min(totalPages, previous + 1));
            }
          }}
        >
          {translate("common.table.next")}
        </Button>
      </div>
    </div>
  </div>
)}
```

With:
```tsx
{total > 0 && (
  <div
    data-testid="pagination-footer"
    className="flex flex-col gap-2 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between"
  >
    <div className="flex items-center gap-2">
      <span>{translate("common.table.rowsPerPage")}</span>
      <Input
        type="number"
        min={1}
        max={500}
        value={pageSizeState}
        onChange={(event) => {
          const next = Number(event.target.value) || 1;
          const clamped = Math.min(Math.max(next, 1), 500);
          setPageSizeState(clamped);
          if (!isServerMode) setPage(1);
          if (isServerMode && onPageSizeChange) {
            onPageSizeChange(clamped);
          }
        }}
        className="h-8 w-20 text-sm"
      />
      <span>
        {translate("common.table.page")} {currentPage} {translate("common.table.of")} {totalPages} — {total} {translate("common.table.totalRecords")}
      </span>
    </div>
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-xs sm:text-sm">{translate("common.table.goToPage")}</span>
      <Input
        type="number"
        min={1}
        max={totalPages}
        value={currentPage}
        onChange={(event) => {
          const next = Number(event.target.value) || 1;
          const clamped = Math.min(Math.max(next, 1), totalPages);
          if (isServerMode && onPageChange) {
            onPageChange(clamped);
          } else {
            setPage(clamped);
          }
        }}
        className="h-8 w-20 text-sm"
      />
      <div className="flex gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={currentPage === 1}
          onClick={() => {
            if (isServerMode && onPageChange) {
              onPageChange(Math.max(1, currentPage - 1));
            } else {
              setPage((previous) => Math.max(1, previous - 1));
            }
          }}
        >
          {translate("common.table.previous")}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={currentPage === totalPages}
          onClick={() => {
            if (isServerMode && onPageChange) {
              onPageChange(Math.min(totalPages, currentPage + 1));
            } else {
              setPage((previous) => Math.min(totalPages, previous + 1));
            }
          }}
        >
          {translate("common.table.next")}
        </Button>
      </div>
    </div>
  </div>
)}
```

- [ ] **Step 4: Run tests — expect all pass**

```bash
npx vitest run __tests__/components/data-table-server-mode.test.tsx
```

Expected: All tests PASS (existing server-mode tests + 3 new).

- [ ] **Step 5: Run full test suite — confirm no regressions**

```bash
npx vitest run
```

Expected: All tests PASS.

- [ ] **Step 6: Commit**

```bash
git add components/data-table.tsx __tests__/components/data-table-server-mode.test.tsx
git commit -m "feat(ui): add filters slot and move rows-per-page to footer in DataTable"
```

---

## Self-Review Notes

- **Spec coverage:** Fix 1 (hover states) ✓ Task 1. Fix 2 (inline + overflow, label inference, disabled items, dropdown styling) ✓ Task 2. Fix 3 (filters slot, global rows-per-page move) ✓ Task 3.
- **Type consistency:** `FdhActionButtonVariant` imported in `row-actions-menu.tsx` from `fdh-action-button.tsx` — same type used in tests. `RowAction.variant` is `FdhActionButtonVariant | undefined` throughout.
- **No placeholders:** All steps contain complete code.
- **Callsite migration:** Only one confirmed callsite (`third-party/clients/[id]/page.tsx`) uses `variant: "destructive"` on a `RowAction`. Other `variant: "destructive"` usages in the codebase are on `Badge`, `Button`, and `toast` — unaffected.
- **`data-testid` leak:** Test IDs added to `DataTable` toolbar and footer are harmless in production — `data-*` attributes are stripped by no tool in this stack. Acceptable.

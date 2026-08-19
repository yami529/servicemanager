# Row Actions Consistency Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace all raw `<Button>` row action buttons across 17 dashboard pages with `<FdhActionButton>` (inline, ≤ 3 actions) or `<RowActionsMenu>` (dropdown, ≥ 4 actions). Fix two pages that use dropdowns for only 2 actions (convert to inline).

**Architecture:** One new component `RowActionsMenu` wraps shadcn `DropdownMenu` with a `MoreHorizontal` icon trigger. Pages with ≥ 4 row actions use it; pages with ≤ 3 use inline `FdhActionButton`. Dialogs that were previously inline in action cells (e.g. Restore in backups) move to state-driven dialogs rendered outside the table.

**Tech Stack:** React, shadcn/ui DropdownMenu, FdhActionButton, Vitest + @testing-library/react

---

## Key rules for all migrations

- **FdhActionButton variants**: `view` (Eye), `edit` (Pencil), `delete` (Trash2), `approve` (Check), `reject` (X), `cancel` (outline), `warning` (orange outline), `default` (outline, no icon)
- **FdhActionButton size**: always pass `size="sm"` to keep row buttons compact
- **RowActionsMenu**: used when a row has 4 or more possible actions (including conditional ones)
- **AlertDialogs in cells**: lift to state — add a `pendingAction` state variable, render the dialog outside the table, set state on DropdownMenuItem click
- **Import**: `import { FdhActionButton } from "@/components/ui/fdh-action-button";`
- **Import**: `import { RowActionsMenu } from "@/components/ui/row-actions-menu";`

---

## File Map

| Action | Path |
|--------|------|
| **Create** | `components/ui/row-actions-menu.tsx` |
| **Create** | `__tests__/components/ui/row-actions-menu.test.tsx` |
| **Modify** | `app/(dashboard)/mobile-banking/account-categories/page.tsx` |
| **Modify** | `app/(dashboard)/system/admin-users/page.tsx` |
| **Modify** | `app/(dashboard)/(authenticated)/customer-care/faqs/page.tsx` |
| **Modify** | `app/(dashboard)/administration/approval-levels/page.tsx` |
| **Modify** | `app/(dashboard)/administration/approvals/page.tsx` |
| **Modify** | `app/(dashboard)/(authenticated)/customer-care/branch-locations/page.tsx` |
| **Modify** | `app/(dashboard)/system/roles/page.tsx` |
| **Modify** | `app/(dashboard)/(authenticated)/customer-care/tickets/page.tsx` |
| **Modify** | `app/(dashboard)/wallet/kyc/page.tsx` |
| **Modify** | `app/(dashboard)/mobile-banking/cardless-withdrawals/page.tsx` |
| **Modify** | `app/(dashboard)/(authenticated)/customer-care/privacy-policy/page.tsx` |
| **Modify** | `app/(dashboard)/(authenticated)/customer-care/terms-and-conditions/page.tsx` |
| **Modify** | `app/(dashboard)/mobile-users/page.tsx` |
| **Modify** | `app/(dashboard)/system/backups/page.tsx` |
| **Modify** | `app/(dashboard)/system/third-party/page.tsx` |
| **Modify** | `app/(dashboard)/system/third-party/clients/[id]/page.tsx` |
| **Modify** | `app/(dashboard)/system/databases/[id]/page.tsx` |

---

## Task 1: Create RowActionsMenu component and test

**Files:**
- Create: `components/ui/row-actions-menu.tsx`
- Create: `__tests__/components/ui/row-actions-menu.test.tsx`

- [ ] **Step 1: Create the component**

Create `components/ui/row-actions-menu.tsx`:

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
import { cn } from "@/lib/utils";

export type RowAction = {
  label: string;
  icon?: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  hidden?: boolean;
  variant?: "default" | "destructive";
};

type RowActionsMenuProps = {
  actions: RowAction[];
};

export function RowActionsMenu({ actions }: RowActionsMenuProps) {
  const visible = actions.filter((a) => !a.hidden);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" className="h-8 w-8 p-0">
          <MoreHorizontal className="size-4" />
          <span className="sr-only">Open actions</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {visible.map((action) => (
          <DropdownMenuItem
            key={action.label}
            onClick={action.onClick}
            disabled={action.disabled}
            className={cn(
              "flex items-center gap-2",
              action.variant === "destructive" &&
                "text-destructive focus:text-destructive"
            )}
          >
            {action.icon}
            {action.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
```

- [ ] **Step 2: Create the test**

Create `__tests__/components/ui/row-actions-menu.test.tsx`:

```tsx
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RowActionsMenu } from "@/components/ui/row-actions-menu";

describe("RowActionsMenu", () => {
  it("renders a trigger button", () => {
    render(<RowActionsMenu actions={[{ label: "View", onClick: vi.fn() }]} />);
    expect(screen.getByRole("button")).toBeInTheDocument();
  });

  it("shows action items when opened", async () => {
    const user = userEvent.setup();
    render(
      <RowActionsMenu
        actions={[
          { label: "Edit", onClick: vi.fn() },
          { label: "Delete", onClick: vi.fn() },
        ]}
      />
    );
    await user.click(screen.getByRole("button"));
    expect(screen.getByText("Edit")).toBeInTheDocument();
    expect(screen.getByText("Delete")).toBeInTheDocument();
  });

  it("calls onClick when item is clicked", async () => {
    const user = userEvent.setup();
    const handleClick = vi.fn();
    render(
      <RowActionsMenu actions={[{ label: "Edit", onClick: handleClick }]} />
    );
    await user.click(screen.getByRole("button"));
    await user.click(screen.getByText("Edit"));
    expect(handleClick).toHaveBeenCalledOnce();
  });

  it("hides actions with hidden: true", async () => {
    const user = userEvent.setup();
    render(
      <RowActionsMenu
        actions={[
          { label: "Visible", onClick: vi.fn() },
          { label: "Hidden", onClick: vi.fn(), hidden: true },
        ]}
      />
    );
    await user.click(screen.getByRole("button"));
    expect(screen.getByText("Visible")).toBeInTheDocument();
    expect(screen.queryByText("Hidden")).not.toBeInTheDocument();
  });

  it("applies destructive class to destructive actions", async () => {
    const user = userEvent.setup();
    render(
      <RowActionsMenu
        actions={[
          { label: "Delete", onClick: vi.fn(), variant: "destructive" },
        ]}
      />
    );
    await user.click(screen.getByRole("button"));
    const item = screen.getByText("Delete");
    expect(item.closest("[role='menuitem']")).toHaveClass("text-destructive");
  });
});
```

- [ ] **Step 3: Check if @testing-library/user-event is installed**

```bash
cd /subsystem/home/jimmykamanga/Documents/Play/service_manager/admin
grep "@testing-library/user-event" package.json
```

If not present, install it:
```bash
npm install --save-dev @testing-library/user-event
```

- [ ] **Step 4: Run tests**

```bash
npx vitest run __tests__/components/ui/row-actions-menu.test.tsx
```

Expected: all 5 tests pass.

- [ ] **Step 5: Commit**

```bash
git add components/ui/row-actions-menu.tsx __tests__/components/ui/row-actions-menu.test.tsx
git commit -m "feat(ui): add RowActionsMenu dropdown component with tests"
```

---

## Task 2: Migrate simple inline pages (1–2 actions each)

Pages: account-categories, system/admin-users, faqs, approval-levels, branch-locations, roles, tickets, kyc, cardless-withdrawals, privacy-policy, terms-and-conditions

For each page:
1. Read the file
2. In the `actions` column accessor, replace each `<Button ...>Label</Button>` with the correct `<FdhActionButton variant="..." size="sm">Label</FdhActionButton>`
3. Add `import { FdhActionButton } from "@/components/ui/fdh-action-button";` if not present
4. Remove raw `Button` from imports if no longer used anywhere else in the file

**Variant mapping per page:**

| Page | Actions | Variants |
|------|---------|---------|
| account-categories | Edit, Delete | `edit`, `delete` |
| system/admin-users | Assign Role | `default` |
| faqs | Edit, Delete (currently in DropdownMenu — convert to inline) | `edit`, `delete` — remove DropdownMenu wrapper |
| approval-levels | Edit | `edit` |
| branch-locations | Edit, Delete (currently in DropdownMenu — convert to inline) | `edit`, `delete` — remove DropdownMenu wrapper |
| roles | Edit, Delete | `edit`, `delete` |
| tickets | View | `view` |
| kyc | View (link button) | `view` with `asChild` — wrap a `<Link href={...}>` inside |
| cardless-withdrawals | Cancel | `cancel` |
| privacy-policy | View, Publish/Set Active | `view`, `warning` or `default` |
| terms-and-conditions | View, Publish/Set Active | `view`, `warning` or `default` |

**For faqs and branch-locations specifically:** These currently use a `<DropdownMenu>` for 2 actions. Remove the entire DropdownMenu/DropdownMenuTrigger/DropdownMenuContent/DropdownMenuItem wrapper and replace with two `<FdhActionButton>` side by side in a `<div className="flex gap-2 justify-center">`.

- [ ] **Step 1: Apply migrations to all 11 pages**

Read each file, apply the variant mapping, save.

- [ ] **Step 2: TypeScript check**

```bash
cd /subsystem/home/jimmykamanga/Documents/Play/service_manager/admin
npx tsc --noEmit 2>&1 | grep -E "account-categories|system/admin-users|customer-care/faqs|approval-levels|branch-locations|system/roles|tickets|wallet/kyc|cardless|privacy|terms"
```

Expected: no output.

- [ ] **Step 3: Run tests**

```bash
npx vitest run
```

Expected: all pass.

- [ ] **Step 4: Commit**

```bash
git add \
  "app/(dashboard)/mobile-banking/account-categories/page.tsx" \
  "app/(dashboard)/system/admin-users/page.tsx" \
  "app/(dashboard)/(authenticated)/customer-care/faqs/page.tsx" \
  "app/(dashboard)/administration/approval-levels/page.tsx" \
  "app/(dashboard)/(authenticated)/customer-care/branch-locations/page.tsx" \
  "app/(dashboard)/system/roles/page.tsx" \
  "app/(dashboard)/(authenticated)/customer-care/tickets/page.tsx" \
  "app/(dashboard)/wallet/kyc/page.tsx" \
  "app/(dashboard)/mobile-banking/cardless-withdrawals/page.tsx" \
  "app/(dashboard)/(authenticated)/customer-care/privacy-policy/page.tsx" \
  "app/(dashboard)/(authenticated)/customer-care/terms-and-conditions/page.tsx"
git commit -m "feat(ui): migrate simple row action buttons to FdhActionButton"
```

---

## Task 3: Migrate conditional/3-action pages (mobile-users, approvals)

Pages: mobile-users (3 conditional actions), approvals (View + conditional Approve/Reject/Cancel)

- [ ] **Step 1: Migrate mobile-users/page.tsx**

Read the file. The actions column has:
- "Create Profile" — `create` variant (only shown when no profile)
- "Block" — `warning` variant (only shown when user is active)
- "Unblock" — `success` variant (only shown when user is blocked)

Replace each raw `<Button>` with `<FdhActionButton variant="..." size="sm">`. Keep the conditional rendering logic (`row.status === ...`) unchanged.

- [ ] **Step 2: Migrate approvals/page.tsx**

Read the file. The actions column has:
- "View" — always visible → `view` variant
- "Approve" — conditional → `approve` variant
- "Reject" — conditional → `reject` variant
- "Cancel" — conditional → `cancel` variant

Replace each raw `<Button>` with `<FdhActionButton variant="..." size="sm">`. Keep all conditional rendering unchanged.

- [ ] **Step 3: TypeScript check**

```bash
npx tsc --noEmit 2>&1 | grep -E "mobile-users|approvals"
```

Expected: no output.

- [ ] **Step 4: Run tests**

```bash
npx vitest run
```

Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add \
  "app/(dashboard)/mobile-users/page.tsx" \
  "app/(dashboard)/administration/approvals/page.tsx"
git commit -m "feat(ui): migrate conditional row action buttons to FdhActionButton"
```

---

## Task 4: Migrate backups/page.tsx to RowActionsMenu (5 actions)

This page has 5 row actions: Download, Verify, Restore (needs AlertDialog confirmation), Delete, and a Test button. The Restore action currently has an inline `<AlertDialog>` inside the cell — this must be lifted to state.

- [ ] **Step 1: Add state for pending restore**

In the component, add:
```tsx
const [pendingRestoreFile, setPendingRestoreFile] = useState<string | null>(null);
```

- [ ] **Step 2: Replace the actions column with RowActionsMenu**

Replace the entire `accessor` for the `actions` column with:

```tsx
accessor: (row) => (
  <RowActionsMenu
    actions={[
      {
        label: translate("common.actions.download"),
        icon: <Download className="size-4" />,
        onClick: () => window.open(`/api/backups/${row.filename}/download`, "_blank"),
      },
      {
        label: translate("backups.actions.verify"),
        icon: <Shield className="size-4" />,
        onClick: () => handleVerifyBackup(row.filename),
        disabled: loadingKey !== null,
      },
      {
        label: translate("common.actions.restore"),
        icon: <RotateCcw className="size-4" />,
        onClick: () => setPendingRestoreFile(row.filename),
        disabled: loadingKey !== null || isRestoring,
      },
      {
        label: translate("common.actions.delete"),
        icon: <Trash2 className="size-4" />,
        onClick: () => handleDeleteBackup(row.filename),
        disabled: loadingKey !== null,
        variant: "destructive",
      },
    ]}
  />
),
```

- [ ] **Step 3: Add restore AlertDialog outside the table**

After the `</TablePageCard>` closing tag (inside the Fragment), add:

```tsx
<AlertDialog
  open={pendingRestoreFile !== null}
  onOpenChange={(open) => { if (!open) setPendingRestoreFile(null); }}
>
  <AlertDialogContent>
    <AlertDialogHeader>
      <AlertDialogTitle>{translate("backups.dialogs.restore.confirmTitle")}</AlertDialogTitle>
      <AlertDialogDescription>
        {translate("backups.dialogs.restore.confirmDescription")}
        <br /><strong>{pendingRestoreFile}</strong>
      </AlertDialogDescription>
    </AlertDialogHeader>
    <AlertDialogFooter>
      <AlertDialogCancel onClick={() => setPendingRestoreFile(null)}>
        {translate("common.actions.cancel")}
      </AlertDialogCancel>
      <AlertDialogAction
        onClick={() => {
          if (pendingRestoreFile) handleRestoreBackup(pendingRestoreFile);
          setPendingRestoreFile(null);
        }}
        className="bg-red-600"
      >
        {translate("common.actions.restore")}
      </AlertDialogAction>
    </AlertDialogFooter>
  </AlertDialogContent>
</AlertDialog>
```

- [ ] **Step 4: Add imports**

Add to imports:
```tsx
import { RowActionsMenu } from "@/components/ui/row-actions-menu";
```

Remove `Button` from imports if no longer used.

- [ ] **Step 5: TypeScript check**

```bash
npx tsc --noEmit 2>&1 | grep "backups"
```

Expected: no output.

- [ ] **Step 6: Run tests**

```bash
npx vitest run
```

Expected: all pass.

- [ ] **Step 7: Commit**

```bash
git add "app/(dashboard)/system/backups/page.tsx"
git commit -m "feat(ui): migrate backups row actions to RowActionsMenu dropdown"
```

---

## Task 5: Migrate third-party pages to RowActionsMenu + FdhActionButton

Two pages: `system/third-party/page.tsx` (1 action — inline) and `system/third-party/clients/[id]/page.tsx` (4–5 conditional actions — dropdown).

- [ ] **Step 1: Migrate third-party/page.tsx (inline)**

Read the file. It has 1 action per row ("Details" or similar). Replace with:
```tsx
<FdhActionButton variant="view" size="sm">Details</FdhActionButton>
```

- [ ] **Step 2: Migrate third-party/clients/[id]/page.tsx (RowActionsMenu)**

Read the file. The actions column has up to 5 conditional actions:
- Suspend (when ACTIVE) → `variant: "default"`, icon `<Ban className="size-4" />`
- Reactivate (when SUSPENDED) → `variant: "default"`, icon `<Play className="size-4" />`
- Permissions (when not REVOKED) → `variant: "default"`, icon `<Key className="size-4" />`
- Revoke (when not REVOKED) → `variant: "destructive"`, icon `<Trash2 className="size-4" />`

Use `hidden` prop to conditionally show/hide:

```tsx
accessor: (row) => (
  <RowActionsMenu
    actions={[
      {
        label: translate("thirdParty.clientDetail.actions.suspend"),
        icon: <Ban className="size-4" />,
        onClick: () => updateTokenStatus(row.id, "suspend"),
        hidden: row.status !== "ACTIVE",
      },
      {
        label: translate("thirdParty.clientDetail.actions.reactivate"),
        icon: <Play className="size-4" />,
        onClick: () => updateTokenStatus(row.id, "reactivate"),
        hidden: row.status !== "SUSPENDED",
      },
      {
        label: translate("thirdParty.clientDetail.actions.permissions"),
        icon: <Key className="size-4" />,
        onClick: () => setEditPermissionsDialog({ open: true, tokenId: row.id, permissions: row.permissions || [] }),
        hidden: row.status === "REVOKED",
      },
      {
        label: translate("thirdParty.clientDetail.actions.revoke"),
        icon: <Trash2 className="size-4" />,
        onClick: () => setRevokeDialog({ open: true, tokenId: row.id }),
        hidden: row.status === "REVOKED",
        variant: "destructive",
      },
    ]}
  />
),
```

Verify the translation keys by reading the existing button labels in the file — use the same keys already used in the raw Button labels.

- [ ] **Step 3: Migrate databases/[id]/page.tsx (inline)**

Read `app/(dashboard)/system/databases/[id]/page.tsx`. It has 1 action ("View Data"). Replace with:
```tsx
<FdhActionButton variant="view" size="sm">View Data</FdhActionButton>
```

- [ ] **Step 4: TypeScript check**

```bash
npx tsc --noEmit 2>&1 | grep -E "third-party|databases"
```

Expected: no output.

- [ ] **Step 5: Run tests**

```bash
npx vitest run
```

Expected: all pass.

- [ ] **Step 6: Commit**

```bash
git add \
  "app/(dashboard)/system/third-party/page.tsx" \
  "app/(dashboard)/system/third-party/clients/[id]/page.tsx" \
  "app/(dashboard)/system/databases/[id]/page.tsx"
git commit -m "feat(ui): migrate third-party and databases row actions to FdhActionButton/RowActionsMenu"
```

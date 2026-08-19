# TablePageCard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Create a shared `<TablePageCard>` shell component and migrate all 29 list pages to use it, enforcing a consistent Card + CardHeader (title left, controls right) + CardContent layout.

**Architecture:** One new component at `components/ui/table-page-card.tsx` owns the page wrapper div, Card, CardHeader flex layout, and inline loading/error states. Per-page column defs, DataTable props, filter state, and data fetching are untouched. Tabs pages (approvals, tickets) keep their Tabs — TablePageCard wraps around them.

**Tech Stack:** Next.js, React, shadcn/ui Card primitives, Vitest + @testing-library/react

---

## Migration Pattern (read this before starting any batch task)

**Remove** from every page:
- The outer `<div className="...">` wrapper
- `<Card>`, `<CardHeader>`, `<CardTitle>`, `<CardContent>` shell and their imports
- Any loading/error JSX inside `CardContent` (TablePageCard handles these)

**Add** to every page:
```tsx
import { TablePageCard } from "@/components/ui/table-page-card";
```

**Replace the shell** with:
```tsx
<TablePageCard
  title={/* whatever was in <CardTitle> */}
  controls={/* whatever was in the right side of CardHeader */}
  loading={loading}
  error={error?.message}
>
  {/* DataTable or Tabs or other CardContent body — unchanged */}
</TablePageCard>
```

**Pages with no `loading`/`error` state** (static data or server components): omit those props.

**Pages with Tabs:** TablePageCard wraps the whole thing including Tabs. Each `<TabsContent>` keeps its own `<DataTable>` directly — no nested TablePageCard.

**Pages with multiple Cards** (admin-users, backups): the secondary card(s) move into children below the primary DataTable, still inside one `<CardContent>`.

**Pages with raw `<Table>`** (app-screens, translations): convert columns to `DataTableColumn[]` array and replace `<Table>` with `<DataTable>` before wrapping.

---

## File Map

| Action | Path |
|--------|------|
| **Create** | `components/ui/table-page-card.tsx` |
| **Create** | `__tests__/components/ui/table-page-card.test.tsx` |
| **Modify** | `app/(dashboard)/mobile-banking/account-categories/page.tsx` |
| **Modify** | `app/(dashboard)/mobile-banking/accounts/page.tsx` |
| **Modify** | `app/(dashboard)/mobile-banking/billers/page.tsx` |
| **Modify** | `app/(dashboard)/mobile-banking/cardless-withdrawals/page.tsx` |
| **Modify** | `app/(dashboard)/mobile-banking/checkbook-requests/page.tsx` |
| **Modify** | `app/(dashboard)/mobile-banking/login-attempts/page.tsx` |
| **Modify** | `app/(dashboard)/mobile-banking/registration-requests/page.tsx` |
| **Modify** | `app/(dashboard)/mobile-banking/transactions/page.tsx` |
| **Modify** | `app/(dashboard)/mobile-banking/users/page.tsx` |
| **Modify** | `app/(dashboard)/system/admin-users/page.tsx` |
| **Modify** | `app/(dashboard)/system/app-screens/page.tsx` |
| **Modify** | `app/(dashboard)/system/audit-logs/page.tsx` |
| **Modify** | `app/(dashboard)/system/backups/page.tsx` |
| **Modify** | `app/(dashboard)/system/core-banking/page.tsx` |
| **Modify** | `app/(dashboard)/system/databases/page.tsx` |
| **Modify** | `app/(dashboard)/system/forms/page.tsx` |
| **Modify** | `app/(dashboard)/system/login-attempts/page.tsx` |
| **Modify** | `app/(dashboard)/system/migrations/page.tsx` |
| **Modify** | `app/(dashboard)/system/roles/page.tsx` |
| **Modify** | `app/(dashboard)/system/third-party/page.tsx` |
| **Modify** | `app/(dashboard)/system/translations/page.tsx` |
| **Modify** | `app/(dashboard)/system/workflows/page.tsx` |
| **Modify** | `app/(dashboard)/wallet/kyc/page.tsx` |
| **Modify** | `app/(dashboard)/wallet/tiers/page.tsx` |
| **Modify** | `app/(dashboard)/wallet/users/page.tsx` |
| **Modify** | `app/(dashboard)/administration/approval-levels/page.tsx` |
| **Modify** | `app/(dashboard)/administration/approvals/page.tsx` |
| **Modify** | `app/(dashboard)/(authenticated)/customer-care/branch-locations/page.tsx` |
| **Modify** | `app/(dashboard)/(authenticated)/customer-care/faqs/page.tsx` |
| **Modify** | `app/(dashboard)/(authenticated)/customer-care/privacy-policy/page.tsx` |
| **Modify** | `app/(dashboard)/(authenticated)/customer-care/terms-and-conditions/page.tsx` |
| **Modify** | `app/(dashboard)/(authenticated)/customer-care/tickets/page.tsx` |
| **Modify** | `app/(dashboard)/admin-users/page.tsx` |
| **Modify** | `app/(dashboard)/mobile-users/page.tsx` |
| **Modify** | `app/(dashboard)/(authenticated)/services/page.tsx` |

---

## Task 1: Create TablePageCard component and test

**Files:**
- Create: `components/ui/table-page-card.tsx`
- Create: `__tests__/components/ui/table-page-card.test.tsx`

- [ ] **Step 1: Create the component**

Create `components/ui/table-page-card.tsx`:

```tsx
"use client";

import React from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type TablePageCardProps = {
  title: React.ReactNode;
  controls?: React.ReactNode;
  loading?: boolean;
  error?: string;
  children: React.ReactNode;
};

export function TablePageCard({
  title,
  controls,
  loading,
  error,
  children,
}: TablePageCardProps) {
  return (
    <div className="min-h-screen bg-background px-4 py-6">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>{title}</CardTitle>
          {controls && (
            <div className="flex items-center gap-2 flex-wrap">{controls}</div>
          )}
        </CardHeader>
        <CardContent>
          {loading && (
            <p className="text-sm text-muted-foreground">Loading...</p>
          )}
          {error && <p className="text-sm text-destructive">{error}</p>}
          {!loading && !error && children}
        </CardContent>
      </Card>
    </div>
  );
}
```

- [ ] **Step 2: Write the test**

Create `__tests__/components/ui/table-page-card.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react";
import { TablePageCard } from "@/components/ui/table-page-card";

describe("TablePageCard", () => {
  it("renders title and children", () => {
    render(
      <TablePageCard title="My Page">
        <div>table content</div>
      </TablePageCard>
    );
    expect(screen.getByText("My Page")).toBeInTheDocument();
    expect(screen.getByText("table content")).toBeInTheDocument();
  });

  it("renders controls when provided", () => {
    render(
      <TablePageCard title="My Page" controls={<button>Filter</button>}>
        <div>content</div>
      </TablePageCard>
    );
    expect(screen.getByRole("button", { name: "Filter" })).toBeInTheDocument();
  });

  it("shows loading state and hides children", () => {
    render(
      <TablePageCard title="My Page" loading>
        <div>hidden content</div>
      </TablePageCard>
    );
    expect(screen.getByText("Loading...")).toBeInTheDocument();
    expect(screen.queryByText("hidden content")).not.toBeInTheDocument();
  });

  it("shows error state and hides children", () => {
    render(
      <TablePageCard title="My Page" error="Something went wrong">
        <div>hidden content</div>
      </TablePageCard>
    );
    expect(screen.getByText("Something went wrong")).toBeInTheDocument();
    expect(screen.queryByText("hidden content")).not.toBeInTheDocument();
  });

  it("renders children when not loading and no error", () => {
    render(
      <TablePageCard title="My Page" loading={false}>
        <div>visible content</div>
      </TablePageCard>
    );
    expect(screen.getByText("visible content")).toBeInTheDocument();
  });

  it("omits controls wrapper when controls is undefined", () => {
    const { container } = render(
      <TablePageCard title="My Page">
        <div>content</div>
      </TablePageCard>
    );
    // controls div should not be rendered
    const header = container.querySelector("h3")?.parentElement;
    expect(header?.children.length).toBe(1);
  });
});
```

- [ ] **Step 3: Run tests**

```bash
cd /subsystem/home/jimmykamanga/Documents/Play/service_manager/admin
npx vitest run __tests__/components/ui/table-page-card.test.tsx
```

Expected: all 6 tests pass.

- [ ] **Step 4: Commit**

```bash
git add components/ui/table-page-card.tsx __tests__/components/ui/table-page-card.test.tsx
git commit -m "feat(ui): add TablePageCard shell component with tests"
```

---

## Task 2: Migrate mobile-banking batch (9 pages)

**Files to modify:**
- `app/(dashboard)/mobile-banking/account-categories/page.tsx`
- `app/(dashboard)/mobile-banking/accounts/page.tsx`
- `app/(dashboard)/mobile-banking/billers/page.tsx`
- `app/(dashboard)/mobile-banking/cardless-withdrawals/page.tsx`
- `app/(dashboard)/mobile-banking/checkbook-requests/page.tsx`
- `app/(dashboard)/mobile-banking/login-attempts/page.tsx`
- `app/(dashboard)/mobile-banking/registration-requests/page.tsx`
- `app/(dashboard)/mobile-banking/transactions/page.tsx`
- `app/(dashboard)/mobile-banking/users/page.tsx`

- [ ] **Step 1: Apply migration pattern to each page**

For each file:
1. Read the file
2. Add `import { TablePageCard } from "@/components/ui/table-page-card";`
3. Remove `Card`, `CardContent`, `CardHeader`, `CardTitle` from the shadcn import line (remove entire import if that was the only usage)
4. Replace the outer shell with `<TablePageCard title={...} controls={...} loading={loading} error={error?.message}>` wrapping only the DataTable (or table body content)
5. Move any loading/error JSX that was inside `CardContent` into `loading` and `error` props — delete the inline JSX

Apply to all 9 files following the Migration Pattern section at the top of this plan.

- [ ] **Step 2: Verify TypeScript compiles**

```bash
cd /subsystem/home/jimmykamanga/Documents/Play/service_manager/admin
npx tsc --noEmit 2>&1 | grep -E "mobile-banking/(account-categories|accounts|billers|cardless|checkbook|login|registration|transactions|users)"
```

Expected: no output (no errors in these files).

- [ ] **Step 3: Run tests**

```bash
npx vitest run
```

Expected: all existing tests pass.

- [ ] **Step 4: Commit**

```bash
git add app/\(dashboard\)/mobile-banking/account-categories/page.tsx \
        app/\(dashboard\)/mobile-banking/accounts/page.tsx \
        app/\(dashboard\)/mobile-banking/billers/page.tsx \
        app/\(dashboard\)/mobile-banking/cardless-withdrawals/page.tsx \
        app/\(dashboard\)/mobile-banking/checkbook-requests/page.tsx \
        app/\(dashboard\)/mobile-banking/login-attempts/page.tsx \
        app/\(dashboard\)/mobile-banking/registration-requests/page.tsx \
        app/\(dashboard\)/mobile-banking/transactions/page.tsx \
        app/\(dashboard\)/mobile-banking/users/page.tsx
git commit -m "feat(ui): migrate mobile-banking pages to TablePageCard"
```

---

## Task 3: Migrate system batch (13 pages)

**Files to modify:**
- `app/(dashboard)/system/admin-users/page.tsx`
- `app/(dashboard)/system/app-screens/page.tsx` ⚠️ raw `<Table>` — see special note
- `app/(dashboard)/system/audit-logs/page.tsx`
- `app/(dashboard)/system/backups/page.tsx` ⚠️ multiple Cards — see special note
- `app/(dashboard)/system/core-banking/page.tsx`
- `app/(dashboard)/system/databases/page.tsx`
- `app/(dashboard)/system/forms/page.tsx`
- `app/(dashboard)/system/login-attempts/page.tsx`
- `app/(dashboard)/system/migrations/page.tsx`
- `app/(dashboard)/system/roles/page.tsx`
- `app/(dashboard)/system/third-party/page.tsx`
- `app/(dashboard)/system/translations/page.tsx` ⚠️ raw `<Table>` — see special note
- `app/(dashboard)/system/workflows/page.tsx`

- [ ] **Step 1: Handle app-screens/page.tsx (raw Table → DataTable)**

Read `system/app-screens/page.tsx`. It uses a raw `<Table>` component. Convert it:
1. Build a `columns: DataTableColumn<YourRowType>[]` array where each column has `id`, `header`, and `accessor`
2. Replace `<Table><TableHeader>...<TableBody>...</Table>` with `<DataTable data={rows} columns={columns} />`
3. Add `import { DataTable, type DataTableColumn } from "@/components/data-table";`
4. Remove `Table`, `TableHeader`, `TableRow`, `TableHead`, `TableBody`, `TableCell` imports
5. Then apply the standard shell migration (wrap with TablePageCard)

- [ ] **Step 2: Handle translations/page.tsx (raw Table → DataTable)**

Same process as Step 1 for `system/translations/page.tsx`. Read the file, build a `DataTableColumn[]` array from the existing columns, swap the raw Table for DataTable, then wrap with TablePageCard.

- [ ] **Step 3: Handle backups/page.tsx (multiple Cards)**

Read `system/backups/page.tsx`. It has multiple Card sections (e.g., one for scheduled backups list, one for manual backup controls). Apply:
1. The primary table Card becomes the TablePageCard wrapper
2. Any secondary Cards move inside `children`, placed after the DataTable:

```tsx
<TablePageCard title="Backups" controls={...} loading={loading} error={error?.message}>
  <DataTable ... />
  <Card className="mt-6">
    {/* secondary card content unchanged */}
  </Card>
</TablePageCard>
```

Keep the secondary Card's imports (`Card`, `CardContent`, etc.) since they're still used inside children.

- [ ] **Step 4: Apply standard migration to remaining 10 pages**

For each of the remaining pages (admin-users, audit-logs, core-banking, databases, forms, login-attempts, migrations, roles, third-party, workflows): apply the Migration Pattern from the top of this plan.

- [ ] **Step 5: Verify TypeScript compiles**

```bash
cd /subsystem/home/jimmykamanga/Documents/Play/service_manager/admin
npx tsc --noEmit 2>&1 | grep "system/"
```

Expected: no output.

- [ ] **Step 6: Run tests**

```bash
npx vitest run
```

Expected: all tests pass.

- [ ] **Step 7: Commit**

```bash
git add app/\(dashboard\)/system/
git commit -m "feat(ui): migrate system pages to TablePageCard"
```

---

## Task 4: Migrate wallet + administration batch (5 pages)

**Files to modify:**
- `app/(dashboard)/wallet/kyc/page.tsx`
- `app/(dashboard)/wallet/tiers/page.tsx`
- `app/(dashboard)/wallet/users/page.tsx`
- `app/(dashboard)/administration/approval-levels/page.tsx`
- `app/(dashboard)/administration/approvals/page.tsx` ⚠️ Tabs — see special note

- [ ] **Step 1: Handle approvals/page.tsx (Tabs)**

Read `administration/approvals/page.tsx`. It wraps content in `<Tabs>`. Apply:
1. Identify any top-level filter controls that sit outside the Tabs (e.g., date pickers, refresh button)
2. Wrap the entire return with TablePageCard, putting those controls in the `controls` prop
3. The `<Tabs>` component and all `<TabsContent>` children go directly into `children`
4. Each `<TabsContent>` keeps its own `<DataTable>` unchanged

```tsx
<TablePageCard title="Approvals" controls={<RefreshButton />} loading={loading} error={error?.message}>
  <Tabs defaultValue="pending">
    <TabsList>
      <TabsTrigger value="pending">Pending</TabsTrigger>
      <TabsTrigger value="completed">Completed</TabsTrigger>
    </TabsList>
    <TabsContent value="pending">
      <DataTable data={pendingRows} columns={columns} />
    </TabsContent>
    <TabsContent value="completed">
      <DataTable data={completedRows} columns={columns} />
    </TabsContent>
  </Tabs>
</TablePageCard>
```

- [ ] **Step 2: Apply standard migration to remaining 4 pages**

kyc, tiers, users, approval-levels: apply the Migration Pattern from the top of this plan.

- [ ] **Step 3: Verify TypeScript compiles**

```bash
cd /subsystem/home/jimmykamanga/Documents/Play/service_manager/admin
npx tsc --noEmit 2>&1 | grep -E "wallet/|administration/"
```

Expected: no output.

- [ ] **Step 4: Run tests**

```bash
npx vitest run
```

Expected: all tests pass.

- [ ] **Step 5: Commit**

```bash
git add app/\(dashboard\)/wallet/ app/\(dashboard\)/administration/
git commit -m "feat(ui): migrate wallet and administration pages to TablePageCard"
```

---

## Task 5: Migrate customer-care batch (5 pages)

**Files to modify:**
- `app/(dashboard)/(authenticated)/customer-care/branch-locations/page.tsx`
- `app/(dashboard)/(authenticated)/customer-care/faqs/page.tsx`
- `app/(dashboard)/(authenticated)/customer-care/privacy-policy/page.tsx`
- `app/(dashboard)/(authenticated)/customer-care/terms-and-conditions/page.tsx`
- `app/(dashboard)/(authenticated)/customer-care/tickets/page.tsx` ⚠️ Tabs — see special note

- [ ] **Step 1: Handle tickets/page.tsx (Tabs)**

Same Tabs pattern as approvals/page.tsx in Task 4, Step 1. Read the file, identify top-level controls, wrap with TablePageCard, put Tabs + TabsContent directly in children.

- [ ] **Step 2: Apply standard migration to remaining 4 pages**

branch-locations, faqs, privacy-policy, terms-and-conditions: apply the Migration Pattern from the top of this plan.

Note: privacy-policy and terms-and-conditions may have rich-text editors or content areas rather than DataTable. If so, those content areas go in `children` unchanged — TablePageCard works for any CardContent body, not only DataTable.

- [ ] **Step 3: Verify TypeScript compiles**

```bash
cd /subsystem/home/jimmykamanga/Documents/Play/service_manager/admin
npx tsc --noEmit 2>&1 | grep "customer-care"
```

Expected: no output.

- [ ] **Step 4: Run tests**

```bash
npx vitest run
```

Expected: all tests pass.

- [ ] **Step 5: Commit**

```bash
git add "app/(dashboard)/(authenticated)/customer-care/"
git commit -m "feat(ui): migrate customer-care pages to TablePageCard"
```

---

## Task 6: Migrate remaining batch (3 pages)

**Files to modify:**
- `app/(dashboard)/admin-users/page.tsx` ⚠️ multiple Cards — see special note
- `app/(dashboard)/mobile-users/page.tsx`
- `app/(dashboard)/(authenticated)/services/page.tsx` ⚠️ multiple Cards — see special note

- [ ] **Step 1: Handle admin-users/page.tsx (multiple Cards)**

Read `admin-users/page.tsx`. It has a primary users table Card and a secondary "pending creations" Card. Apply the same multi-Card pattern from Task 3 Step 3:
- Primary table Card → TablePageCard wrapper
- Secondary Card → moved into `children` after the DataTable, with a `mt-6` margin

- [ ] **Step 2: Handle services/page.tsx (multiple Cards)**

Read `(authenticated)/services/page.tsx`. It has status summary cards plus a main table Card. Apply:
- The main table Card → TablePageCard wrapper
- Status summary cards → move into `children` above the DataTable (since they provide context for the table):

```tsx
<TablePageCard title="Services" controls={...}>
  <div className="grid grid-cols-3 gap-4 mb-6">
    {/* status summary cards unchanged */}
  </div>
  <DataTable ... />
</TablePageCard>
```

- [ ] **Step 3: Apply standard migration to mobile-users/page.tsx**

Apply the Migration Pattern from the top of this plan.

- [ ] **Step 4: Verify TypeScript compiles for all pages**

```bash
cd /subsystem/home/jimmykamanga/Documents/Play/service_manager/admin
npx tsc --noEmit 2>&1
```

Expected: no new errors introduced by this migration (existing pre-migration errors are acceptable if they existed before).

- [ ] **Step 5: Run all tests**

```bash
npx vitest run
```

Expected: all tests pass.

- [ ] **Step 6: Final commit**

```bash
git add app/\(dashboard\)/admin-users/page.tsx \
        app/\(dashboard\)/mobile-users/page.tsx \
        "app/(dashboard)/(authenticated)/services/page.tsx"
git commit -m "feat(ui): migrate admin-users, mobile-users, and services pages to TablePageCard"
```

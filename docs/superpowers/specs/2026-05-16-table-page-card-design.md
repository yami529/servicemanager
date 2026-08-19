# TablePageCard — Consistent Table Page Layout

**Date:** 2026-05-16
**Status:** Approved

## Problem

The admin dashboard has 29 list pages that render tables. Each page hand-rolls its own shell — `<div>` wrapper, `<Card>`, `<CardHeader>`, `<CardContent>` — with inconsistent structure. The `scheduled-payments` page is the canonical reference but only 1 of 42 pages matches it.

## Goal

Introduce a single `<TablePageCard>` shell component that enforces the reference layout. Migrate all 29 applicable list pages to use it. Form/detail pages are excluded.

## Reference Template

`app/(dashboard)/mobile-banking/scheduled-payments/page.tsx`

Structure:
- Page wrapper: `<div className="min-h-screen bg-background px-4 py-6">`
- Single `<Card>` containing everything
- `<CardHeader className="flex flex-row items-center justify-between">` — title left, filter/action controls right in a `flex-wrap` row
- `<CardContent>` — inline loading/error states, then `<DataTable>`

## Component

**Location:** `components/ui/table-page-card.tsx`

### Props

```tsx
type TablePageCardProps = {
  title: React.ReactNode;
  controls?: React.ReactNode;  // right-side toolbar: filters, buttons
  loading?: boolean;
  error?: string;
  children: React.ReactNode;   // DataTable or any CardContent body
};
```

### Rendered structure

```tsx
<div className="min-h-screen bg-background px-4 py-6">
  <Card>
    <CardHeader className="flex flex-row items-center justify-between">
      <CardTitle>{title}</CardTitle>
      {controls && (
        <div className="flex items-center gap-2 flex-wrap">
          {controls}
        </div>
      )}
    </CardHeader>
    <CardContent>
      {loading && <p className="text-sm text-muted-foreground">Loading...</p>}
      {error && <p className="text-sm text-destructive">{error}</p>}
      {!loading && !error && children}
    </CardContent>
  </Card>
</div>
```

### What it does NOT own

- DataTable component
- Column definitions
- Filter state and logic
- GraphQL queries / data fetching

## Migration Scope

### Excluded (form/detail pages — 12)

- `mobile-banking/accounts/[accountNumber]/transactions/page.tsx`
- `mobile-banking/users/[id]/beneficiaries/page.tsx`
- `wallet/users/[id]/beneficiaries/page.tsx`
- `system/app-screens/[id]/page.tsx`
- `system/core-banking/[id]/page.tsx`
- `system/databases/[id]/page.tsx`
- `system/databases/[id]/tables/[schema]/[name]/page.tsx`
- `system/migrations/[id]/edit/page.tsx`
- `system/migrations/new/page.tsx`
- `system/migrations/new-with-mapper/page.tsx`
- `system/third-party/clients/[id]/page.tsx`
- `system/workflows/[id]/page.tsx`

### Batch 1 — mobile-banking (9 pages)

- `mobile-banking/account-categories/page.tsx`
- `mobile-banking/accounts/page.tsx`
- `mobile-banking/billers/page.tsx`
- `mobile-banking/cardless-withdrawals/page.tsx`
- `mobile-banking/checkbook-requests/page.tsx`
- `mobile-banking/login-attempts/page.tsx`
- `mobile-banking/registration-requests/page.tsx`
- `mobile-banking/transactions/page.tsx`
- `mobile-banking/users/page.tsx`

### Batch 2 — system (13 pages)

- `system/admin-users/page.tsx`
- `system/app-screens/page.tsx`
- `system/audit-logs/page.tsx`
- `system/backups/page.tsx`
- `system/core-banking/page.tsx`
- `system/databases/page.tsx`
- `system/forms/page.tsx`
- `system/migrations/page.tsx`
- `system/login-attempts/page.tsx`
- `system/roles/page.tsx`
- `system/third-party/page.tsx`
- `system/translations/page.tsx`
- `system/workflows/page.tsx`

### Batch 3 — wallet + administration (5 pages)

- `wallet/kyc/page.tsx`
- `wallet/tiers/page.tsx`
- `wallet/users/page.tsx`
- `administration/approval-levels/page.tsx`
- `administration/approvals/page.tsx`

### Batch 4 — customer-care (5 pages)

- `(authenticated)/customer-care/branch-locations/page.tsx`
- `(authenticated)/customer-care/faqs/page.tsx`
- `(authenticated)/customer-care/privacy-policy/page.tsx`
- `(authenticated)/customer-care/terms-and-conditions/page.tsx`
- `(authenticated)/customer-care/tickets/page.tsx`

### Batch 5 — remaining (3 pages)

- `admin-users/page.tsx`
- `mobile-users/page.tsx`
- `(authenticated)/services/page.tsx`

## Special Cases

### Tabs pages (approvals, tickets)

`<TablePageCard>` wraps the entire page including the `<Tabs>` component. Any top-level filters go in the `controls` prop. Each `<TabsContent>` contains its own `<DataTable>` directly — no nested `TablePageCard`.

```tsx
<TablePageCard title="Approvals" controls={<RefreshButton />} loading={loading} error={error?.message}>
  <Tabs defaultValue="pending">
    <TabsList>...</TabsList>
    <TabsContent value="pending"><DataTable ... /></TabsContent>
    <TabsContent value="completed"><DataTable ... /></TabsContent>
  </Tabs>
</TablePageCard>
```

### Multi-Card pages (admin-users, backups)

Secondary cards (e.g., "Pending Creations" in admin-users) move into the `children` slot below the primary DataTable, still inside the single `<CardContent>`.

### Raw `<Table>` pages (app-screens, translations)

Migrate to `<DataTable>` first (defining columns array), then wrap with `<TablePageCard>`.

## Per-page changes

For each page the changes are:
1. Remove hand-rolled wrapper div + Card + CardHeader + CardContent shell
2. Add `import { TablePageCard } from "@/components/ui/table-page-card"`
3. Wrap with `<TablePageCard title={...} controls={...} loading={loading} error={error?.message}>`
4. Leave column defs, DataTable props, filter state, and data fetching untouched

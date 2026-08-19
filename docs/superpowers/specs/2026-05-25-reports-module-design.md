# Reports Module Implementation Design

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Build a dedicated Reports section in the admin portal covering 15 UAT-specified reports, with Excel and PDF export, driven by a "Run Report" pattern.

**Architecture:** REST API routes handle data fetching and file export; a central definitions file drives both the hub UI and the API; report pages are a single dynamic component parameterised by report slug.

**Tech Stack:** Next.js App Router, Prisma, `xlsx-js-style` (Excel), `pdfkit` (PDF) — all already installed.

---

## Scope

15 reports across 3 categories. UAT reference codes are stored as display metadata only — they do not appear in URLs or variable names.

| Slug | UAT Ref | Category | Description |
|---|---|---|---|
| `exceptions-log` | 600_4 | Exceptions | Failed logins, failed transactions, suspicious activity |
| `registrations-by-branch` | 600_5 | Registrations | Registrations grouped by branch, filtered by date range |
| `ft-report` | 600_8 | Transactions | All FTs attached to mobile banking transactions |
| `registered-customers` | 600_12 | Registrations | All registered mobile banking profiles |
| `registered-customers-by-date` | 600_13 | Registrations | Registered profiles filtered by date range |
| `registered-customers-grouped-by-branch` | 600_14 | Registrations | Registered profiles grouped by branch |
| `registered-customers-by-branch` | 600_15 | Registrations | Registered profiles filtered by a selected branch |
| `registered-customers-by-opening-date` | 600_16 | Registrations | Registered profiles grouped by opening date |
| `transactional-summary` | 600_20 | Transactions | All transactions aggregated by type |
| `transactions-by-date` | 600_21 | Transactions | Transaction list filtered by date range |
| `transactions-by-category-date` | 600_22 | Transactions | Transactions grouped by category and date |
| `transactions-by-category` | 600_23 | Transactions | Transactions grouped by category |
| `transactions-by-description-date` | 600_24 | Transactions | Transactions grouped by description and date |
| `transaction-trends` | 600_26 | Transactions | Transactions cross-referenced with branch of registration |
| `failed-transactions` | 600_30 | Exceptions | Failed transactions with failure reason |

---

## Schema Changes

Two Prisma model files need two new fields each, plus two composite indexes on existing models for query performance.

**Do not use `db:push` on a production database.** Use `npx prisma migrate dev --name add_report_fields` locally, then `npx prisma migrate deploy` in CI/production.

### `prisma/schema/active/models/RequestedRegistration.prisma`

Add under the customer data section (after `branchCode`):

```prisma
createdBy   String? @map("created_by") @db.Text
authorisedBy String? @map("authorised_by") @db.Text
```

### `prisma/schema/active/models/MobileUser.prisma`

Add after `registeredAtBranchId`:

```prisma
createdBy    String? @map("created_by") @db.Text
authorisedBy String? @map("authorised_by") @db.Text
```

Also add a composite index for report query performance (after the existing `@@index([registeredAtBranchId])`):

```prisma
@@index([createdAt, isActive, registeredAtBranchId])
```

### `prisma/schema/active/models/FdhTransaction.prisma`

Add a composite index for report query performance:

```prisma
@@index([createdAt, source, status, type])
```

### Note on `createdBy` / `authorisedBy` field type

These are T24 operator ID strings (e.g. `"TELLER001"`, `"SUPER001"`) sent by the external API. They are **not** foreign keys to `AdminWebUser`. `String? @db.Text` is correct — no referential integrity expected.

### `types/registration.ts`

Add to `ThirdPartyRegistrationRequest`:
```typescript
created_by?: string
authorised_by?: string
```

Add to `RequestedRegistrationCreate`:
```typescript
createdBy?: string
authorisedBy?: string
```

Add to `RequestedRegistrationWithRelations`:
```typescript
createdBy: string | null
authorisedBy: string | null
```

---

## Registration API & Processor Updates

### `app/api/registrations/route.ts`

In `prisma.requestedRegistration.create({ data: { ... } })`, add:

```typescript
createdBy: body.created_by ?? null,
authorisedBy: body.authorised_by ?? null,
```

### `lib/services/registration-processor.ts`

**Both** `mobileUser.create()` calls (line ~87 for WALLET, line ~490 for MOBILE_BANKING) need three new fields. Before each create, resolve the branch:

```typescript
// Resolve branch ID from branchCode
let resolvedBranchId: string | null = null;
if (registration.branchCode) {
  const branch = await tx.branchLocation.findUnique({
    where: { branchCode: registration.branchCode },
    select: { id: true },
  });
  resolvedBranchId = branch?.id ?? null;
}
```

Then in the `mobileUser.create()` data block:

```typescript
registeredAtBranchId: resolvedBranchId,
createdBy: registration.createdBy ?? null,
authorisedBy: registration.authorisedBy ?? null,
```

---

## File Structure

```
lib/reports/
  definitions.ts                         ← all 15 report definitions (slug, filters, columns)
  queries/
    index.ts                             ← runReport(slug, params) and runReportForExport(slug, params)
    registrations.ts                     ← Prisma queries for registration reports
    transactions.ts                      ← Prisma queries for transaction reports (incl. raw SQL date-grouped)
    exceptions.ts                        ← Prisma queries for exceptions reports (raw SQL UNION ALL)
  export/
    excel.ts                             ← xlsx-js-style report workbook builder (max 50k rows)
    pdf.ts                               ← pdfkit report table builder (max 10k rows)

app/api/reports/
  [reportId]/route.ts                    ← GET ?format=json|xlsx|pdf&dateFrom=&dateTo=&page=&pageSize=
  [reportId]/queue-export/route.ts       ← POST → enqueue BackgroundJob, return { jobId }
  exports/[jobId]/route.ts               ← GET → job status + presigned download URL
  meta/branches/route.ts                 ← GET → branch list for branch-select filter

app/(dashboard)/(authenticated)/reports/
  page.tsx                               ← hub page: searchable flat list
  [reportId]/page.tsx                    ← dynamic report page: Run Report form + results

components/reports/
  report-table.tsx                       ← custom cell renderers for badge/boolean/amount/date columns

lib/services/background/
  report-export.ts                       ← REPORT_EXPORT job handler (query → MinIO → email)

lib/storage/minio.ts                     ← add REPORTS_EXPORTS bucket constant
lib/navigation/admin-sidebar-nav.ts      ← add "reports" section
```

---

## `lib/reports/definitions.ts`

```typescript
export type ReportCategory = 'registrations' | 'transactions' | 'exceptions'

export type FilterField =
  | { key: string; label: string; type: 'date'; required?: boolean }
  | { key: string; label: string; type: 'select'; required?: boolean; options: { label: string; value: string }[] }
  | { key: string; label: string; type: 'branch-select'; required?: boolean }

export type ColumnDef = {
  key: string
  label: string
  type?: 'date' | 'amount' | 'badge' | 'boolean' | 'text'
  align?: 'left' | 'center' | 'right'
}

export type ReportDefinition = {
  slug: string
  uatRef: string
  name: string
  description: string
  category: ReportCategory
  filters: FilterField[]
  columns: ColumnDef[]
}
```

### All 15 definitions

**`exceptions-log`**
```typescript
{
  slug: 'exceptions-log', uatRef: '600_4',
  name: 'Exceptions Log Report',
  description: 'Failed login attempts, failed transactions, and suspicious activity incidents.',
  category: 'exceptions',
  filters: [
    { key: 'dateFrom', label: 'Date From', type: 'date', required: true },
    { key: 'dateTo', label: 'Date To', type: 'date', required: true },
    { key: 'activityType', label: 'Activity Type', type: 'select', options: [
      { label: 'All', value: 'ALL' },
      { label: 'Login Attempts', value: 'LOGIN_ATTEMPT' },
      { label: 'Failed Transactions', value: 'FAILED_TRANSACTION' },
      { label: 'Suspicious Activity', value: 'SUSPICIOUS_ACTIVITY' },
    ]},
  ],
  columns: [
    { key: 'activityType', label: 'Activity Type', type: 'badge' },
    { key: 'occurredAt', label: 'Date & Time', type: 'date' },
    { key: 'userId', label: 'User ID' },
    { key: 'description', label: 'Description / Reason' },
    { key: 'ipAddress', label: 'IP Address' },
  ],
}
```

**`registrations-by-branch`**
```typescript
{
  slug: 'registrations-by-branch', uatRef: '600_5',
  name: 'Customer Registrations Grouped by Branch',
  description: 'Mobile banking registrations grouped by branch, filtered by date range.',
  category: 'registrations',
  filters: [
    { key: 'dateFrom', label: 'Date From', type: 'date', required: true },
    { key: 'dateTo', label: 'Date To', type: 'date', required: true },
  ],
  columns: [
    { key: 'branch', label: 'Registered At' },
    { key: 'registeredAt', label: 'Date of Registration', type: 'date' },
    { key: 'accountNumber', label: 'Account Number' },
    { key: 'customerCount', label: 'Cumulative Customers', align: 'right' },
    { key: 'smsAlert', label: 'SMS Alert', type: 'boolean' },
    { key: 'kycUpdatedOn', label: 'KYC Updated On', type: 'date' },
    { key: 'status', label: 'Status', type: 'badge' },
  ],
}
```

**`ft-report`**
```typescript
{
  slug: 'ft-report', uatRef: '600_8',
  name: 'Mobile Banking FTs Report',
  description: 'All FT transactions attached to mobile banking, filtered by type and date.',
  category: 'transactions',
  filters: [
    { key: 'dateFrom', label: 'Date From', type: 'date', required: true },
    { key: 'dateTo', label: 'Date To', type: 'date', required: true },
    { key: 'transactionType', label: 'Transaction Type', type: 'select', options: [
      { label: 'All', value: 'ALL' },
      { label: 'Transfer', value: 'TRANSFER' },
      { label: 'Bill Payment', value: 'BILL_PAYMENT' },
      { label: 'Airtime', value: 'AIRTIME' },
      { label: 'Debit', value: 'DEBIT' },
      { label: 'Credit', value: 'CREDIT' },
    ]},
  ],
  columns: [
    { key: 'transactionDate', label: 'Date & Time', type: 'date' },
    { key: 'ftReference', label: 'FT Reference' },
    { key: 'account', label: 'Account' },
    { key: 'amount', label: 'Amount', type: 'amount', align: 'right' },
    { key: 'transactionType', label: 'Transaction Type', type: 'badge' },
    { key: 'destinationAccount', label: 'Destination Account' },
    { key: 'destinationBank', label: 'Destination Bank' },
  ],
}
```

**`registered-customers`** (also used as base for 600_13, 600_14, 600_15, 600_16)
```typescript
// Shared columns for all registered customer reports
const REGISTERED_CUSTOMER_COLUMNS: ColumnDef[] = [
  { key: 'profileId', label: 'Profile ID' },
  { key: 'profileName', label: 'Profile Name' },
  { key: 'customerId', label: 'Customer ID' },
  { key: 'status', label: 'Status', type: 'badge' },
  { key: 'mobileNumber', label: 'Mobile Number' },
  { key: 'kycUpdated', label: 'KYC Updated', type: 'boolean' },
  { key: 'dateOpened', label: 'Date Opened', type: 'date' },
  { key: 'createdBy', label: 'Created By' },
  { key: 'authorisedBy', label: 'Authorised By' },
  { key: 'registeredAt', label: 'Registered At' },
]

{
  slug: 'registered-customers', uatRef: '600_12',
  name: 'Registered Customers — All Profiles',
  description: 'All registered mobile banking users.',
  category: 'registrations',
  filters: [
    { key: 'status', label: 'Status', type: 'select', options: [
      { label: 'All', value: 'ALL' },
      { label: 'Active', value: 'ACTIVE' },
      { label: 'Deactivated', value: 'DEACTIVATED' },
    ]},
  ],
  columns: REGISTERED_CUSTOMER_COLUMNS,
}
```

**`registered-customers-by-date`**
```typescript
{
  slug: 'registered-customers-by-date', uatRef: '600_13',
  name: 'Registered Customers Filtered by Date Range',
  description: 'Registered mobile banking users filtered by registration date.',
  category: 'registrations',
  filters: [
    { key: 'dateFrom', label: 'Date From', type: 'date', required: true },
    { key: 'dateTo', label: 'Date To', type: 'date', required: true },
    { key: 'status', label: 'Status', type: 'select', options: [
      { label: 'All', value: 'ALL' },
      { label: 'Active', value: 'ACTIVE' },
      { label: 'Deactivated', value: 'DEACTIVATED' },
    ]},
  ],
  columns: REGISTERED_CUSTOMER_COLUMNS,
}
```

**`registered-customers-grouped-by-branch`**
```typescript
{
  slug: 'registered-customers-grouped-by-branch', uatRef: '600_14',
  name: 'Registered Customers Grouped by Branch',
  description: 'All registered mobile banking users sorted and grouped by registration branch.',
  category: 'registrations',
  filters: [
    { key: 'status', label: 'Status', type: 'select', options: [
      { label: 'All', value: 'ALL' },
      { label: 'Active', value: 'ACTIVE' },
      { label: 'Deactivated', value: 'DEACTIVATED' },
    ]},
  ],
  // Uses REGISTERED_CUSTOMER_COLUMNS unchanged — the shared 'registeredAt' column already shows
  // branch name. The query orders by registeredAtBranch.name so rows are naturally grouped.
  columns: REGISTERED_CUSTOMER_COLUMNS,
}
```

**`registered-customers-by-branch`**
```typescript
{
  slug: 'registered-customers-by-branch', uatRef: '600_15',
  name: 'Registered Customers — Select by Branch',
  description: 'All registered mobile banking users at a specific branch.',
  category: 'registrations',
  filters: [
    { key: 'branchId', label: 'Branch', type: 'branch-select', required: true },
    { key: 'status', label: 'Status', type: 'select', options: [
      { label: 'All', value: 'ALL' },
      { label: 'Active', value: 'ACTIVE' },
      { label: 'Deactivated', value: 'DEACTIVATED' },
    ]},
  ],
  columns: REGISTERED_CUSTOMER_COLUMNS,
}
```

**`registered-customers-by-opening-date`**
```typescript
{
  slug: 'registered-customers-by-opening-date', uatRef: '600_16',
  name: 'Registered Customers Grouped by Opening Date',
  description: 'Registered mobile banking users grouped by the date they were opened.',
  category: 'registrations',
  filters: [
    { key: 'dateFrom', label: 'Date From', type: 'date', required: true },
    { key: 'dateTo', label: 'Date To', type: 'date', required: true },
    { key: 'status', label: 'Status', type: 'select', options: [
      { label: 'All', value: 'ALL' },
      { label: 'Active', value: 'ACTIVE' },
      { label: 'Deactivated', value: 'DEACTIVATED' },
    ]},
  ],
  // Uses REGISTERED_CUSTOMER_COLUMNS unchanged — 'dateOpened' in the shared columns maps to
  // MobileUser.createdAt and already covers the opening date. The query orders by createdAt ASC
  // so rows are naturally grouped by date. No duplicate column needed.
  columns: REGISTERED_CUSTOMER_COLUMNS,
}
```

**`transactional-summary`**
```typescript
{
  slug: 'transactional-summary', uatRef: '600_20',
  name: 'Transactional Summary',
  description: 'All mobile banking transactions aggregated by transaction type.',
  category: 'transactions',
  filters: [
    { key: 'dateFrom', label: 'Date From', type: 'date' },
    { key: 'dateTo', label: 'Date To', type: 'date' },
  ],
  columns: [
    { key: 'transactionType', label: 'Transaction Type', type: 'badge' },
    { key: 'volume', label: 'Volume', align: 'right' },
    { key: 'totalValue', label: 'Total Value (MWK)', type: 'amount', align: 'right' },
  ],
}
```

**`transactions-by-date`**
```typescript
{
  slug: 'transactions-by-date', uatRef: '600_21',
  name: 'Transactions List Filtered by Date Range',
  description: 'All mobile banking transactions within a date range.',
  category: 'transactions',
  filters: [
    { key: 'dateFrom', label: 'Date From', type: 'date', required: true },
    { key: 'dateTo', label: 'Date To', type: 'date', required: true },
  ],
  columns: [
    { key: 'transactionType', label: 'Transaction Type', type: 'badge' },
    { key: 'volume', label: 'Volume', align: 'right' },
    { key: 'totalValue', label: 'Total Value (MWK)', type: 'amount', align: 'right' },
    { key: 'transactionDate', label: 'Transaction Date', type: 'date' },
  ],
}
```

**`transactions-by-category-date`**
```typescript
{
  slug: 'transactions-by-category-date', uatRef: '600_22',
  name: 'Transactions Summary Grouped by Category & Date',
  description: 'Mobile banking transactions grouped by category and date within a date range.',
  category: 'transactions',
  filters: [
    { key: 'dateFrom', label: 'Date From', type: 'date', required: true },
    { key: 'dateTo', label: 'Date To', type: 'date', required: true },
  ],
  columns: [
    { key: 'transactionType', label: 'Transaction Type', type: 'badge' },
    { key: 'transactionDate', label: 'Date', type: 'date' },
    { key: 'volume', label: 'Volume', align: 'right' },
    { key: 'totalValue', label: 'Total Value (MWK)', type: 'amount', align: 'right' },
  ],
}
```

**`transactions-by-category`**
```typescript
{
  slug: 'transactions-by-category', uatRef: '600_23',
  name: 'Transactions Summary Grouped by Category',
  description: 'Mobile banking transactions grouped by category within a date range.',
  category: 'transactions',
  filters: [
    { key: 'dateFrom', label: 'Date From', type: 'date', required: true },
    { key: 'dateTo', label: 'Date To', type: 'date', required: true },
  ],
  columns: [
    { key: 'transactionType', label: 'Transaction Type', type: 'badge' },
    { key: 'volume', label: 'Volume', align: 'right' },
    { key: 'totalValue', label: 'Total Value (MWK)', type: 'amount', align: 'right' },
  ],
}
```

**`transactions-by-description-date`**
```typescript
{
  slug: 'transactions-by-description-date', uatRef: '600_24',
  name: 'Transactions Summary Grouped by Description & Date',
  description: 'Mobile banking transactions grouped by description and date within a date range.',
  category: 'transactions',
  filters: [
    { key: 'dateFrom', label: 'Date From', type: 'date', required: true },
    { key: 'dateTo', label: 'Date To', type: 'date', required: true },
  ],
  columns: [
    { key: 'description', label: 'Description' },
    { key: 'transactionDate', label: 'Date', type: 'date' },
    { key: 'volume', label: 'Volume', align: 'right' },
    { key: 'totalValue', label: 'Total Value (MWK)', type: 'amount', align: 'right' },
  ],
}
```

**`transaction-trends`**
```typescript
{
  slug: 'transaction-trends', uatRef: '600_26',
  name: 'Transaction Trends Report',
  description: 'Transaction trends cross-referenced with users\' branch of registration.',
  category: 'transactions',
  filters: [
    { key: 'dateFrom', label: 'Date From', type: 'date', required: true },
    { key: 'dateTo', label: 'Date To', type: 'date', required: true },
  ],
  columns: [
    { key: 'transactionType', label: 'Transaction Type', type: 'badge' },
    { key: 'branchOfRegistration', label: 'Branch of Registration' },
    { key: 'dateOfRegistration', label: 'Date of Registration', type: 'date' },
    { key: 'volume', label: 'Volume', align: 'right' },
    { key: 'totalValue', label: 'Total Value (MWK)', type: 'amount', align: 'right' },
  ],
}
```

**`failed-transactions`**
```typescript
{
  slug: 'failed-transactions', uatRef: '600_30',
  name: 'Failed Transactions',
  description: 'Transactions that did not complete, with failure reason.',
  category: 'exceptions',
  filters: [
    { key: 'dateFrom', label: 'Date From', type: 'date', required: true },
    { key: 'dateTo', label: 'Date To', type: 'date', required: true },
  ],
  columns: [
    { key: 'transactionDate', label: 'Date & Time', type: 'date' },
    { key: 'transactionType', label: 'Transaction Type', type: 'badge' },
    { key: 'ftReference', label: 'FT Reference' },
    { key: 'reasonForFailure', label: 'Reason for Failure' },
  ],
}
```

---

## API Route — `app/api/reports/[reportId]/route.ts`

```typescript
export async function GET(req: Request, { params }: { params: { reportId: string } }) {
  // 0. Rate limit: max 10 requests per minute per admin user (use a simple in-memory
  //    Map or Redis). Return 429 if exceeded.
  // 1. Auth check (existing session pattern)
  // 2. Load definition by params.reportId — return 404 if not found
  // 3. Parse query params:
  //      format: 'json' | 'xlsx' | 'pdf'  (default: 'json')
  //      page: number                       (default: 1, json only)
  //      pageSize: number                   (default: 100, max: 500 for json)
  //      dateFrom, dateTo, + report-specific filters
  // 4. Validate required filters are present — return 400 with field name if missing
  // 5. Call runReport(slug, { ...filters, page, pageSize }) → { rows, total }
  //      For xlsx: pageSize = 50_000 (hard cap), page = 1
  //      For pdf:  pageSize = 10_000 (hard cap), page = 1
  //      If total > cap for export formats, return 400:
  //        { error: "Result set too large. Narrow your date range." }
  // 6. If format === 'json':
  //      return NextResponse.json({ rows, total, page, pageSize, pages: Math.ceil(total/pageSize) })
  // 7. If format === 'xlsx':
  //      const buf = buildReportExcel(definition, rows)
  //      return new Response(buf, {
  //        headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  //                   'Content-Disposition': `attachment; filename="${definition.name}.xlsx"` }
  //      })
  // 8. If format === 'pdf':
  //      const buf = await buildReportPDF(definition, rows)
  //      return new Response(buf, {
  //        headers: { 'Content-Type': 'application/pdf',
  //                   'Content-Disposition': `attachment; filename="${definition.name}.pdf"` }
  //      })
}
```

**Row caps summary:**

| Format | Mode | Synchronous cap | Over cap behaviour |
|---|---|---|---|
| `json` | paginated (pageSize ≤ 500) | — | — |
| `xlsx` | single request | 50,000 rows | Return `{ error, canQueue: true }` |
| `pdf` | single request | 10,000 rows | Return `{ error, canQueue: true }` |

When `canQueue: true` is returned the UI shows a "Queue Export" button instead of the disabled download buttons.

## Meta Route — `app/api/reports/meta/branches/route.ts`

```typescript
// GET → returns active branches for the branch-select filter
// { branches: { id: string; name: string; branchCode: string | null }[] }
// Prisma: prisma.branchLocation.findMany({ where: { isActive: true }, select: { id, name, branchCode } })
```

---

## Hub Page — `app/(dashboard)/(authenticated)/reports/page.tsx`

- `"use client"` — no data fetch needed (list is static from definitions)
- `useState` for search string
- Filter `REPORT_DEFINITIONS` by search (matches slug, name, uatRef, description — case-insensitive)
- Render as a table/list: monospace UAT ref badge | report name | description | category badge (color-coded by category) | "Open →" button → `router.push('/reports/${slug}')`
- Category badge colours: `registrations` = blue, `transactions` = green, `exceptions` = red

---

## `components/reports/report-table.tsx`

The generic `DataTable` component has no cell renderers for badges, booleans, amounts, or formatted dates. `ReportTable` wraps it with a rendering layer driven by `ColumnDef.type`:

```typescript
// Props: columns: ColumnDef[], rows: Record<string, any>[], loading: boolean
// For each column, build a DataTableColumn with accessor:
//   type 'badge'   → <Badge variant="outline">{value}</Badge>
//   type 'boolean' → value ? <CheckCircle className="text-green-500"/> : <XCircle className="text-red-400"/>
//   type 'amount'  → value is a number: `MWK ${value.toLocaleString('en-MW', { minimumFractionDigits: 2 })}`
//   type 'date'    → new Date(value).toLocaleString(undefined, { ... }) or '—' if falsy
//   default        → String(value ?? '—')
// align: 'right' or 'center' → set DataTableColumn.alignCenter or custom className
```

---

## Report Page — `app/(dashboard)/(authenticated)/reports/[reportId]/page.tsx`

```
"use client"

State: filters (object keyed by filter.key), page (number, default 1), results (rows+total+pages|null),
       loading (boolean), branches (for branch-select filters)

1. Resolve reportId from params → look up in REPORT_DEFINITIONS → redirect /reports if not found
2. Build initial filter state: dateFrom = 30 days ago, dateTo = today, others = default/empty
3. For branch-select filters: fetch /api/reports/meta/branches on mount, populate Select options
4. Render:
   a. Page header: report name + description + UAT ref badge (muted, monospace)
   b. Parameter card:
      - For each filter in definition.filters, render the appropriate input:
          date         → <Input type="date">
          select       → <Select> with provided options
          branch-select → <Select> populated from branches fetch
      - "Run Report" button (disabled while loading or required filters empty)
      - Loading spinner on button while fetching
   c. Results section (hidden until first Run):
      - Summary: "Showing X–Y of Z results"
      - <ReportTable columns={definition.columns} rows={results.rows} />
      - Pagination controls: prev/next page buttons (hide if pages === 1)
      - Export row — three possible states based on total vs caps:

        State 1 — within caps (total ≤ 50k for xlsx, ≤ 10k for pdf):
          "Download Excel" button → window.open(exportUrl('xlsx'))
          "Download PDF" button   → window.open(exportUrl('pdf'))

        State 2 — over cap:
          Disabled download buttons + "Queue Export" button
          Clicking "Queue Export" → POST /api/reports/{slug}/queue-export with current filters
          → transitions to State 3

        State 3 — export queued (jobId in state):
          Poll GET /api/reports/exports/{jobId} every 5s
          Show status badge: PENDING="Queued…" | PROCESSING="Generating…" | COMPLETED="Ready" | FAILED="Failed"
          On COMPLETED → show "Download" link using presigned URL from job status response
          On FAILED → show error message + "Retry Queue" button
          Download link shows expiry: "Link expires in 24h"

On page change: re-fetch with new page param, keep same filters.
Export URL: /api/reports/{slug}?format=xlsx&{filterParams} (no page/pageSize — export uses its own cap)
```

---

## Queued Exports

Used when a result set exceeds the synchronous export cap. Uses the existing `BackgroundJob` + `JobWorker` infrastructure, MinIO for file storage, and nodemailer for delivery notification.

### MinIO — `lib/storage/minio.ts`

Add to the `BUCKETS` constant:

```typescript
REPORTS_EXPORTS: "reports-exports",
```

Files are stored with a key pattern: `{reportSlug}/{jobId}.{format}` (e.g. `ft-report/abc123.xlsx`).
Presigned URLs are generated with a 24-hour expiry.

---

### Queue API — `app/api/reports/[reportId]/queue-export/route.ts`

```typescript
export async function POST(req: Request, { params }: { params: { reportId: string } }) {
  // 1. Auth check — get session admin user (id + email)
  // 2. Load definition — 404 if not found
  // 3. Enforce per-category permission (same map as main route)
  // 4. Parse body: { filters: Record<string, string>, format: 'xlsx' | 'pdf' }
  // 5. Validate required filters present
  // 6. Create BackgroundJob:
  //      type: 'REPORT_EXPORT'
  //      priority: 0
  //      maxAttempts: 2
  //      payload: {
  //        reportId: params.reportId,
  //        format,
  //        filters,
  //        adminId: session.user.id,
  //        adminEmail: session.user.email,
  //      }
  // 7. Return NextResponse.json({ jobId: job.id })
}
```

---

### Status API — `app/api/reports/exports/[jobId]/route.ts`

```typescript
export async function GET(req: Request, { params }: { params: { jobId: string } }) {
  // 1. Auth check
  // 2. Load BackgroundJob by id — 404 if not found
  // 3. Verify job.payload.adminId === session.user.id (admins can only see their own exports)
  // 4. Return:
  //    {
  //      jobId: job.id,
  //      status: job.status,              // PENDING | PROCESSING | COMPLETED | FAILED
  //      reportName: definition.name,
  //      format: job.payload.format,
  //      downloadUrl: job.payload.downloadUrl ?? null,   // presigned URL, set on COMPLETED
  //      expiresAt: job.payload.expiresAt ?? null,       // ISO string
  //      error: job.lastError ?? null,
  //      createdAt: job.createdAt,
  //    }
}
```

---

### Job Handler — `lib/services/background/report-export.ts`

```typescript
export async function handleReportExport(job: any): Promise<void> {
  const { reportId, format, filters, adminEmail } = job.payload

  // 1. Load definition — throw if not found (job will fail gracefully)
  const definition = REPORT_DEFINITIONS.find(d => d.slug === reportId)
  if (!definition) throw new Error(`Unknown report: ${reportId}`)

  // 2. Determine export cap — background jobs have lower caps than HTTP because the buffer
  //    must fit entirely in heap before being streamed to MinIO.
  //    XLSX: 100k cells (10k rows × 10 cols) is already ~200MB in xlsx-js-style. Cap at 20k rows.
  //    PDF:  pdfkit tables at 5k rows → manageable. Cap at 5k rows.
  const EXPORT_CAP = format === 'xlsx' ? 20_000 : 5_000

  // 3. Use a dedicated export query (NOT runReport) — bypasses pagination wrappers.
  //    runReport is designed for paginated UI display. For exports, call the underlying
  //    query function directly with take = EXPORT_CAP + 1 to detect overflow:
  const rawRows = await runReportForExport(reportId, { ...filters, take: EXPORT_CAP + 1 })
  if (rawRows.length > EXPORT_CAP) {
    throw new Error(
      `Result set too large for background export (>${EXPORT_CAP} rows). Narrow your date range.`
    )
  }
  const rows = rawRows.slice(0, EXPORT_CAP)

  // 3. Build file buffer
  const buffer = format === 'xlsx'
    ? buildReportExcel(definition, rows)
    : await buildReportPDF(definition, rows)

  // 4. Upload to MinIO
  const objectName = `${reportId}/${job.id}.${format}`
  await minioClient.putObject(
    BUCKETS.REPORTS_EXPORTS,
    objectName,
    buffer,
    buffer.length,
    { 'Content-Type': format === 'xlsx'
        ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        : 'application/pdf' }
  )

  // 5. Generate presigned download URL (24h expiry)
  const expirySeconds = 24 * 60 * 60
  const downloadUrl = await minioClient.presignedGetObject(
    BUCKETS.REPORTS_EXPORTS, objectName, expirySeconds
  )
  const expiresAt = new Date(Date.now() + expirySeconds * 1000).toISOString()

  // 6. Persist URL in job payload for the status API to return
  await prisma.backgroundJob.update({
    where: { id: job.id },
    data: { payload: { ...job.payload, downloadUrl, expiresAt } },
  })

  // 7. Send email notification using the singleton from lib/services/email/index.ts
  //    import { emailService } from '@/lib/services/email'
  //
  // 8. (Optional but recommended) Add a weekly cron job that deletes MinIO objects
  //    in the reports-exports bucket older than 7 days to prevent storage bloat.
  const contentType = format === 'xlsx' ? 'Excel spreadsheet' : 'PDF document'
  await emailService.sendEmail({
    to: adminEmail,
    subject: `Your report is ready: ${definition.name}`,
    html: `
      <p>Your requested report <strong>${definition.name}</strong> (${contentType}) has been generated.</p>
      <p><a href="${downloadUrl}">Click here to download</a></p>
      <p><em>This link expires in 24 hours.</em></p>
    `,
  })
}
```

Register the handler in `lib/services/background/job-worker.ts` switch statement:

```typescript
case 'REPORT_EXPORT': {
  const { handleReportExport } = await import('./report-export')
  await handleReportExport(job)
  break
}
```

---

## Export Builders

### `lib/reports/export/excel.ts`

Follow the pattern from `lib/services/excel/statement-generator.ts`:

```typescript
import * as XLSX from 'xlsx-js-style'

export function buildReportExcel(definition: ReportDefinition, rows: Record<string, any>[]): Buffer {
  // Row 1: "FDH BANK" header
  // Row 2: report name
  // Row 3: UAT ref + date generated
  // Row 4: blank
  // Row 5: column headers (bold, amber background #f59e0b)
  // Rows 6+: data rows (alternating white/light grey)
  // Amount columns: right-aligned, number format "#,##0.00"
  // Date columns: formatted as "DD MMM YYYY HH:mm"
  // Return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' })
}
```

### `lib/reports/export/pdf.ts`

Follow the pattern from `lib/services/pdf/statement-generator.ts`:

```typescript
import PDFDocument from 'pdfkit'

export async function buildReportPDF(definition: ReportDefinition, rows: Record<string, any>[]): Promise<Buffer> {
  // A4 landscape for wide tables
  // Header: FDH Bank logo text + report name + UAT ref + date generated
  // Table: column headers row + data rows
  // Truncate cell text to fit column width
  // Return buffer from PDFDocument pipe
}
```

---

## Navigation — `lib/navigation/admin-sidebar-nav.ts`

Add `"reports"` to `SidebarSectionId` union type.

Add to `SIDEBAR_SECTIONS` array (after `customerCare`, before `system`):

```typescript
{
  id: "reports",
  icon: BarChart3,          // already imported
  labelKey: "sidebar.reports",
  activePrefixes: ["/reports"],
  // Loosest permission — the section is visible to anyone who can read transactions OR mobile users.
  // Individual report pages enforce per-category permissions at the API route level.
  permission: { resource: "transactions", action: "read" },
  items: [
    {
      kind: "link",
      href: "/reports",
      icon: BarChart3,
      labelKey: "sidebar.reportsHub",
      permission: { resource: "transactions", action: "read" },
    },
  ],
},
```

**Per-category permission enforcement in the API route:**

```typescript
// In app/api/reports/[reportId]/route.ts, after loading the definition:
const requiredPermission: Record<ReportCategory, { resource: string; action: string }> = {
  registrations: { resource: 'mobile_users', action: 'read' },
  transactions:  { resource: 'transactions', action: 'read' },
  exceptions:    { resource: 'admin_users',  action: 'read' },
}
// Check session has requiredPermission[definition.category] — return 403 if not.
```

Add translation keys to the translations system:
- `sidebar.reports` → "Reports"
- `sidebar.reportsHub` → "All Reports"

**Note on report labels:** The `name`, `description`, `filters[].label`, and `columns[].label` fields in `definitions.ts` are currently hardcoded English strings. If your project requires full i18n, replace these with translation keys and resolve them through `useI18n()` in the UI layer. For initial implementation, hardcoded English is acceptable.

---

## Query Implementations

### `lib/reports/queries/index.ts`

Exports two functions:

- **`runReport(slug, { ...filters, page, pageSize })`** — paginated, used by the JSON API route and UI. Each report query applies `skip`/`take`.
- **`runReportForExport(slug, { ...filters, take })`** — un-paginated, used by the background export job only. Each report query applies only `take` (no `skip`). For UNION ALL reports (exceptions-log), `take` maps directly to the SQL `LIMIT`. Returns `rows` only (no `total`).

The two functions call the same underlying per-report query functions with different parameter shapes.

---

### `lib/reports/queries/exceptions.ts`

**`exceptions-log`** — use raw SQL `UNION ALL` with a single `ORDER BY … LIMIT … OFFSET` so pagination is correct at the database level. JS-side merging is wrong for pages > 1 because each sub-query only sees its own window.

```typescript
// Use prisma.$queryRaw for the paginated data and a matching COUNT query for total.
// Table names use the @@map values from the Prisma schema.

// activityTypeFilter is '' (all) or "AND activity_type = 'LOGIN_ATTEMPT'" etc. — injected safely via Prisma.sql
//
// PERFORMANCE NOTE: When activityType is not 'ALL', only query the relevant table(s)
// instead of UNION ALL three tables. For example, LOGIN_ATTEMPT → query only
// fdh_device_login_attempts. This avoids unnecessary I/O.

const rows = await prisma.$queryRaw<ExceptionRow[]>(Prisma.sql`
  SELECT activity_type, occurred_at, user_id, description, ip_address FROM (
    SELECT
      'LOGIN_ATTEMPT'        AS activity_type,
      attempted_at           AS occurred_at,
      mobile_user_id::text   AS user_id,
      failure_reason         AS description,
      ip_address
    FROM fdh_device_login_attempts
    WHERE status IN ('FAILED_CREDENTIALS','FAILED_OTP','FAILED_DEVICE_BLOCKED','EXPIRED')
      AND attempted_at BETWEEN ${dateFrom} AND ${dateTo}

    UNION ALL

    SELECT
      'FAILED_TRANSACTION'   AS activity_type,
      created_at             AS occurred_at,
      initiated_by_user_id::text AS user_id,
      error_message          AS description,
      NULL                   AS ip_address
    FROM fdh_transactions
    WHERE status IN ('FAILED','FAILED_PERMANENT')
      AND created_at BETWEEN ${dateFrom} AND ${dateTo}

    UNION ALL

    SELECT
      'SUSPICIOUS_ACTIVITY'  AS activity_type,
      detected_at            AS occurred_at,
      mobile_user_id::text   AS user_id,
      suspicion_reason::text AS description,
      ip_address
    FROM suspicious_activity_log
    WHERE detected_at BETWEEN ${dateFrom} AND ${dateTo}
  ) combined
  ${activityType !== 'ALL' ? Prisma.sql`WHERE activity_type = ${activityType}` : Prisma.empty}
  ORDER BY occurred_at DESC
  LIMIT ${pageSize} OFFSET ${skip}
`)

// For total count, wrap the same UNION ALL in SELECT COUNT(*):
const [{ total }] = await prisma.$queryRaw<[{ total: bigint }]>(Prisma.sql`
  SELECT COUNT(*) AS total FROM (
    ... same UNION ALL without LIMIT/OFFSET ...
  ) combined
  ${activityType !== 'ALL' ? Prisma.sql`WHERE activity_type = ${activityType}` : Prisma.empty}
`)
// Convert BigInt: Number(total)
```

**`failed-transactions`**:
```typescript
// const skip = (page - 1) * pageSize
// const [rows, total] = await prisma.$transaction([
//   prisma.fdhTransaction.findMany({
//     where: { status: { in: ['FAILED', 'FAILED_PERMANENT'] }, createdAt: { gte: dateFrom, lte: dateTo } },
//     select: { createdAt: true, type: true, t24Reference: true, errorMessage: true, reference: true },
//     orderBy: { createdAt: 'desc' },
//     skip, take: pageSize,
//   }),
//   prisma.fdhTransaction.count({
//     where: { status: { in: ['FAILED', 'FAILED_PERMANENT'] }, createdAt: { gte: dateFrom, lte: dateTo } },
//   }),
// ])
// → map: transactionDate=createdAt, ftReference=t24Reference??reference, reasonForFailure=errorMessage
```

### `lib/reports/queries/transactions.ts`

**`ft-report`**:
```typescript
// const skip = (page - 1) * pageSize
// const [rows, total] = await prisma.$transaction([
//   prisma.fdhTransaction.findMany({
//     where: {
//       source: 'MOBILE_BANKING',
//       createdAt: { gte: dateFrom, lte: dateTo },
//       ...(transactionType !== 'ALL' && { type: transactionType }),
//     },
//     select: { createdAt: true, t24Reference: true, reference: true, fromAccountNumber: true,
//               amount: true, type: true, toAccountNumber: true, toBankName: true },
//     orderBy: { createdAt: 'desc' },
//     skip, take: pageSize,
//   }),
//   prisma.fdhTransaction.count({ where: { ... same where ... } }),
// ])
// → map: ftReference=t24Reference??reference, account=fromAccountNumber, destinationBank=toBankName
// IMPORTANT: convert Decimal to number before returning:
//   amount: row.amount.toNumber()
```

**`transactional-summary` / `transactions-by-date` / `transactions-by-category` / `transactions-by-category-date` / `transactions-by-description-date`**:
```typescript
// All use prisma.fdhTransaction.groupBy({
//   by: ['type'],                   // add date truncation for date-grouped variants (see note)
//   where: { createdAt: { gte, lte }, source: 'MOBILE_BANKING' },
//   _count: { id: true },
//   _sum: { amount: true },
// })
// → map: transactionType=type, volume=_count.id, totalValue=_sum.amount?.toNumber() ?? 0
// IMPORTANT: _sum.amount is a Decimal — always call .toNumber() before returning
// For description-date variant: groupBy 'description' instead of 'type'

// For date-bucketed variants (transactions-by-category-date, transactions-by-description-date):
// DO NOT use Prisma findMany + JS grouping — that loads every row into memory.
// Use raw SQL with DATE() truncation:

// await prisma.$queryRaw<{ type: string; txn_date: Date; volume: bigint; total_value: number }[]>(
//   Prisma.sql`
//     SELECT
//       type,
//       DATE(created_at AT TIME ZONE 'UTC' AT TIME ZONE 'Africa/Blantyre') AS txn_date,
//       COUNT(*)::int AS volume,
//       SUM(amount)::float AS total_value
//     FROM fdh_transactions
//     WHERE created_at BETWEEN ${dateFrom} AND ${dateTo}
//       AND source = 'MOBILE_BANKING'
//     GROUP BY type, txn_date
//     ORDER BY txn_date DESC, type
//     LIMIT 500
//   `
// )
// For description-date: replace `type` with `description` in SELECT + GROUP BY
// volume is bigint from COUNT — convert with Number(row.volume)
```

**`transaction-trends`**:
```typescript
// const skip = (page - 1) * pageSize
// Fetch paginated transactions with user+branch include:
// prisma.fdhTransaction.findMany({
//   where: { createdAt: { gte, lte } },
//   select: { type: true, amount: true, createdAt: true,
//             initiatedBy: { select: {
//               registeredAtBranch: { select: { name: true } }, createdAt: true
//             }}},
//   skip, take: pageSize,
//   orderBy: { createdAt: 'desc' },
// })
// Group in JS by type + branch name: aggregate volume and sum
// IMPORTANT: convert Decimal: amount.toNumber() before grouping sum
// → map: branchOfRegistration=initiatedBy?.registeredAtBranch?.name ?? '(no branch)',
//        dateOfRegistration=initiatedBy?.createdAt
// Note: grouping done in-memory per page — acceptable for date-ranged report with pagination
```

### `lib/reports/queries/registrations.ts`

**Status filter mapping** — `MobileUser` has no `status` field. Map the filter value to the boolean fields before every query:

```typescript
function buildStatusWhere(status: string) {
  if (status === 'ACTIVE')      return { isActive: true,  isBlocked: false }
  if (status === 'DEACTIVATED') return { OR: [{ isActive: false }, { isBlocked: true }] }
  return {}  // ALL — no filter
}
```

Shared Prisma include for all registered-customer reports:
```typescript
const REGISTERED_CUSTOMER_INCLUDE = {
  profile: { select: { firstName: true, lastName: true } },
  kyc: { select: { kycComplete: true, kycVerifiedAt: true } },
  registeredAtBranch: { select: { name: true } },
  accounts: { where: { isPrimary: true }, select: { accountNumber: true }, take: 1 },
}
```

All registered-customer queries use `prisma.$transaction([findMany, count])` for pagination:

```typescript
const skip = (page - 1) * pageSize
const where = { context: 'MOBILE_BANKING', ...buildStatusWhere(status) }
const [rows, total] = await prisma.$transaction([
  prisma.mobileUser.findMany({ where, include: REGISTERED_CUSTOMER_INCLUDE,
                               orderBy: { createdAt: 'desc' }, skip, take: pageSize }),
  prisma.mobileUser.count({ where }),
])
// → map each row: profileId=id, profileName=`${profile.firstName} ${profile.lastName}`,
//   customerId=customerNumber, status=isActive&&!isBlocked?'ACTIVE':'DEACTIVATED',
//   mobileNumber=phoneNumber, kycUpdated=kyc.kycComplete,
//   dateOpened=createdAt, createdBy, authorisedBy,
//   registeredAt=registeredAtBranch.name??'—',
//   accountNumber=accounts[0].accountNumber??'—'
```

**Per-report where clause additions:**

- **`registered-customers` (600_12)** — base `where` only
- **`registered-customers-by-date` (600_13)** — add `createdAt: { gte: dateFrom, lte: dateTo }`
- **`registered-customers-grouped-by-branch` (600_14)** — base `where`, `orderBy: { registeredAtBranch: { name: 'asc' } }`
- **`registered-customers-by-branch` (600_15)** — add `registeredAtBranchId: branchId`
- **`registered-customers-by-opening-date` (600_16)** — add `createdAt: { gte, lte }`, `orderBy: { createdAt: 'asc' }`

> **Note on `dateOpened`:** `MobileUserAccount.openingDate` is stored as a `String` (raw T24 value), not a `DateTime`, making reliable sorting and grouping difficult. This report therefore groups by `MobileUser.createdAt` (the mobile banking registration timestamp) and displays it as the opening date. Document this behaviour for UAT reviewers.

**`registrations-by-branch` (600_5)** — `prisma.mobileUser.findMany` with `createdAt` date filter and `context: 'MOBILE_BANKING'`, include `registeredAtBranch` + `kyc` + `accounts`, ordered by `registeredAtBranch.name`. Pagination via `skip`/`take`.

The "cumulative count" (total registered at that branch within the date range) is a single `groupBy` query run **once** before the `findMany`, not a per-branch count:

```typescript
const branchCounts = await prisma.mobileUser.groupBy({
  by: ['registeredAtBranchId'],
  where: { context: 'MOBILE_BANKING', createdAt: { gte: dateFrom, lte: dateTo } },
  _count: { id: true },
})
const countMap = Object.fromEntries(
  branchCounts.map(b => [b.registeredAtBranchId ?? '__none__', b._count.id])
)
// Then for each row: customerCount = countMap[row.registeredAtBranchId ?? '__none__'] ?? 0
```

---

## Build Order

1. Schema changes (Prisma models + composite indexes + `types/registration.ts`)
2. `npx prisma migrate dev --name add_report_fields` then `npx prisma generate`
3. Registration API update (`app/api/registrations/route.ts`)
4. Registration processor update (`lib/services/registration-processor.ts`)
5. Add `REPORTS_EXPORTS` bucket to `lib/storage/minio.ts`
6. `lib/reports/definitions.ts`
7. `lib/reports/queries/` (exceptions, transactions, registrations, index)
8. `lib/reports/export/excel.ts`
9. `lib/reports/export/pdf.ts`
10. `lib/services/background/report-export.ts` + register in `job-worker.ts`
11. `app/api/reports/[reportId]/route.ts` (synchronous data + export)
12. `app/api/reports/[reportId]/queue-export/route.ts`
13. `app/api/reports/exports/[jobId]/route.ts`
14. `app/api/reports/meta/branches/route.ts`
15. `components/reports/report-table.tsx`
16. Navigation update (`lib/navigation/admin-sidebar-nav.ts` + translation keys)
17. Hub page (`app/(dashboard)/(authenticated)/reports/page.tsx`)
18. Report page (`app/(dashboard)/(authenticated)/reports/[reportId]/page.tsx`)

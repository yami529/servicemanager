# Checkbook Requests Admin Page — Full Specification

## 1. Overview

The Checkbook Requests admin page allows authorized bank staff to view, filter, search, manage status transitions, and export checkbook requests submitted by mobile banking users.

**Route:** `/mobile-banking/checkbook-requests`  
**Access:** Dashboard → Mobile Banking → Checkbook Requests  
**Permission domain:** `checkbook_requests`

---

## 2. UI/UX Specification

### 2.1 Page Layout

```
┌─────────────────────────────────────────────────────────────────────┐
│ [BookOpen icon]  Checkbook Requests              [Refresh][Excel][PDF] │
├─────────────────────────────────────────────────────────────────────┤
│ [Status ▼] [From: 📅] [To: 📅] [This Month] [Collection Point ▼]  [Search...] │
├─────────────────────────────────────────────────────────────────────┤
│  #  │ User          │ Account      │ Qty │ Collection Point │ Status │ Requested      │ Actions │
├─────┼───────────────┼──────────────┼─────┼──────────────────┼────────┼────────────────┼─────────┤
│  1  │ John Doe      │ 1234567890   │  2  │ Blantyre Branch  │ PENDING│ Jan 15, 202... │ [⋯]     │
│     │ Cust: 98765   │              │     │                  │        │                │         │
├─────┼───────────────┼──────────────┼─────┼──────────────────┼────────┼────────────────┼─────────┤
│                              ... rows ...                              │
├─────────────────────────────────────────────────────────────────────┤
│ Showing 1-10 of 47 results          [10 ▼]  [←] 1 2 3 ... 5 [→]     │
└─────────────────────────────────────────────────────────────────────┘
```

### 2.2 Title Bar

| Element | Description |
|---------|-------------|
| **Title** | "Checkbook Requests" (i18n: `checkbook.title`) with `BookOpen` icon |
| **Controls (right-aligned)** | Refresh, Excel export, PDF export buttons |

### 2.3 Toolbar / Filters Row

All filters live in the **same row** as the search input, right-aligned within the `DataTable` toolbar.

| Filter | UI Element | Default | Behavior |
|--------|-----------|---------|----------|
| **Status** | `<select>` dropdown | `ALL` | Filters by request status. Options: ALL, PENDING, APPROVED, READY_FOR_COLLECTION, COLLECTED, CANCELLED, REJECTED. Resets page to 1 on change. |
| **Date From** | `<Input type="date">` | 1st of current month | Filters `requestedAt >= dateFrom`. Resets page to 1 on change. |
| **Date To** | `<Input type="date">` | Last day of current month | Filters `requestedAt <= dateTo` (end-of-day). Resets page to 1 on change. |
| **This Month** | `<Button variant="outline" size="sm">` | — | Resets both date inputs to current month range. Resets page to 1. |
| **Collection Point** | `<select>` dropdown | `ALL` | Filters by distinct collection points from database. Options populated via `checkbookRequestCollectionPoints` query. Resets page to 1 on change. |
| **Search** | `<Input>` in DataTable | empty | Debounced (300ms). Searches across `accountNumber`, `collectionPoint`, `mobileUser.username`, `mobileUser.phoneNumber`, `mobileUser.customerNumber` (case-insensitive, server-side). |

### 2.4 Data Table Columns

| # | Column | Header i18n Key | Content | Align |
|---|--------|-----------------|---------|-------|
| 1 | **Index** | `common.table.columns.index` | Row number (server-side pagination) | Left |
| 2 | **User** | `COMMON_TABLE_HEADERS.user` | Primary: `mobileUser.username` fallback `phoneNumber`. Secondary: `Customer: {customerNumber}` if present. | Left |
| 3 | **Account** | `COMMON_TABLE_HEADERS.account` | Monospace `accountNumber` | Left |
| 4 | **Quantity** | `COMMON_TABLE_HEADERS.quantity` | Bold `numberOfCheckbooks` | Left |
| 5 | **Collection Point** | `COMMON_TABLE_HEADERS.collectionPoint` | `MapPin` icon + `collectionPoint` text | Left |
| 6 | **Status** | `COMMON_TABLE_HEADERS.status` | `<StatusBadge>` with translated status label | Center |
| 7 | **Requested** | `COMMON_TABLE_HEADERS.requested` | `Calendar` icon + localized date/time string from `requestedAt` | Center |
| 8 | **Actions** | `COMMON_TABLE_HEADERS.actions` | `<RowActionsMenu>` with context-aware actions | Left |

### 2.5 Status Badge Colors

Status rendering uses the shared `<StatusBadge>` component. Status labels are translated via `translateStatusOneWord()`.

| Status | Display Label | Icon (in table actions) |
|--------|--------------|------------------------|
| `PENDING` | "Pending" | `Clock` |
| `APPROVED` | "Approved" | `CheckCircle` |
| `READY_FOR_COLLECTION` | "Ready" | `Package` |
| `COLLECTED` | "Collected" | `CheckCircle` |
| `CANCELLED` | "Cancelled" | `Ban` |
| `REJECTED` | "Rejected" | `XCircle` |

### 2.6 Row Actions Menu

Actions shown per row depend on current status and user permissions:

| Current Status | Available Actions | Required Permission |
|---------------|-------------------|---------------------|
| `PENDING` | Approve (success variant) | `checkbook_requests.approve` |
| `PENDING` | Reject (delete variant) | `checkbook_requests.reject` |
| `APPROVED` | Mark Ready (warning variant) | `checkbook_requests.approve` |
| `READY_FOR_COLLECTION` | Mark Collected (view variant) | `checkbook_requests.approve` |
| `COLLECTED` | — (no actions) | — |
| `CANCELLED` | — (no actions) | — |
| `REJECTED` | — (no actions) | — |

---

## 3. Data Model

### 3.1 Core Type — `CheckbookRequest`

```typescript
interface CheckbookRequest {
  id: number;
  mobileUserId: number;
  accountNumber: string;
  numberOfCheckbooks: number;
  collectionPoint: string;
  status: CheckbookRequestStatus;
  requestedAt: Date;
  approvedAt: Date | null;
  approvedBy: number | null;
  readyAt: Date | null;
  collectedAt: Date | null;
  cancelledAt: Date | null;
  rejectedAt: Date | null;
  notes: string | null;
  rejectionReason: string | null;
  cancelReason: string | null;
  createdAt: Date;
  updatedAt: Date;
}
```

### 3.2 Status Enum

```graphql
enum CheckbookRequestStatus {
  PENDING
  APPROVED
  READY_FOR_COLLECTION
  COLLECTED
  CANCELLED
  REJECTED
}
```

### 3.3 GraphQL Response Shape

```graphql
type CheckbookRequestConnection {
  requests: [CheckbookRequest!]!
  total: Int!
  page: Int!
  pageSize: Int!
  totalPages: Int!
}
```

---

## 4. GraphQL API Specification

### 4.1 Queries

#### `checkbookRequests` (Admin)

```graphql
query GetCheckbookRequests(
  $page: Int
  $pageSize: Int
  $filter: CheckbookRequestFilterInput
  $search: String
  $dateFrom: DateTime
  $dateTo: DateTime
) {
  checkbookRequests(
    page: $page
    pageSize: $pageSize
    filter: $filter
    search: $search
    dateFrom: $dateFrom
    dateTo: $dateTo
  ) {
    requests { ... }
    page
    pageSize
    total
    totalPages
  }
}
```

**Args:**
| Arg | Type | Default | Description |
|-----|------|---------|-------------|
| `filter` | `CheckbookRequestFilterInput` | — | `status`, `accountNumber`, `mobileUserId`, `collectionPoint` |
| `page` | `Int` | `1` | Page number (1-based) |
| `pageSize` | `Int` | `20` | Items per page |
| `search` | `String` | — | Free-text search across account, collection point, mobile user fields |
| `dateFrom` | `DateTime` | — | `requestedAt >= dateFrom` |
| `dateTo` | `DateTime` | — | `requestedAt <= dateTo` (end-of-day) |

**Authorization:** Requires admin permission `checkbook_requests:read`.

#### `checkbookRequestCollectionPoints`

```graphql
query GetCheckbookRequestCollectionPoints {
  checkbookRequestCollectionPoints
}
```

Returns distinct `collectionPoint` values ordered ascending. Used to populate the collection point filter dropdown.

**Authorization:** Requires `checkbook_requests:read`.

#### `checkbookRequestStats`

```graphql
query GetCheckbookRequestStats {
  checkbookRequestStats {
    total
    PENDING
    APPROVED
    READY_FOR_COLLECTION
    COLLECTED
    CANCELLED
    REJECTED
  }
}
```

Returns count totals per status. (Available but not currently displayed on the table page.)

### 4.2 Mutations

#### `updateCheckbookRequest` (Admin)

```graphql
mutation UpdateCheckbookRequest($id: ID!, $input: UpdateCheckbookRequestInput!) {
  updateCheckbookRequest(id: $id, input: $input) {
    id
    status
  }
}
```

**Input fields:** `status`, `numberOfCheckbooks`, `collectionPoint`, `notes`, `rejectionReason`

**Authorization:**
- Base: `checkbook_requests:approve`
- If setting status to `REJECTED`: additionally requires `checkbook_requests:reject`

**Side effects on status change:**
| New Status | Auto-set Timestamp Field | Push Notification |
|-----------|-------------------------|-------------------|
| `APPROVED` | `approvedAt` + `approvedBy` (admin id) | Yes |
| `READY_FOR_COLLECTION` | `readyAt` | Yes |
| `COLLECTED` | `collectedAt` | No |
| `CANCELLED` | `cancelledAt` | No |
| `REJECTED` | `rejectedAt` | Yes |

**Approval workflow integration:** The mutation checks for pending approval locks (`assertEntityNotLocked`) and may trigger an approval workflow if configured (`checkApprovalRequired`). If approval is required, throws `GraphQLError` with code `APPROVAL_REQUIRED`.

---

## 5. Server-Side Filtering & Search

All filtering is **server-side** via Prisma `where` clauses.

### 5.1 Filter Logic (Resolver)

```typescript
const where: any = {};

// Status filter
if (filter.status) where.status = filter.status;

// Collection point filter
if (filter.collectionPoint) where.collectionPoint = filter.collectionPoint;

// Account number exact match (filter input supports it; UI does not expose it)
if (filter.accountNumber) where.accountNumber = filter.accountNumber;

// Mobile user exact match (filter input supports it; UI does not expose it)
if (filter.mobileUserId) where.mobileUserId = filter.mobileUserId;

// Date range filter on requestedAt
if (dateFrom || dateTo) {
  where.requestedAt = {};
  if (dateFrom) where.requestedAt.gte = new Date(dateFrom);
  if (dateTo) where.requestedAt.lte = new Date(dateTo);
}

// Search (case-insensitive, OR across multiple fields)
if (search) {
  where.OR = [
    { accountNumber: { contains: search, mode: "insensitive" } },
    { collectionPoint: { contains: search, mode: "insensitive" } },
    { mobileUser: { username: { contains: search, mode: "insensitive" } } },
    { mobileUser: { phoneNumber: { contains: search, mode: "insensitive" } } },
    { mobileUser: { customerNumber: { contains: search, mode: "insensitive" } } },
  ];
}
```

### 5.2 Sorting

Fixed server-side sort: `orderBy: { createdAt: "desc" }` (most recent first).

---

## 6. Pagination

Server-side pagination using the `useServerTable()` hook.

| Behavior | Detail |
|----------|--------|
| **Default page size** | 10 |
| **Debounced search** | 300ms delay; resets to page 1 on search change |
| **Page reset on filter change** | All filters (status, collection point, date range, search) reset page to 1 |
| **Display** | "Showing X-Y of Z results" with prev/next buttons and page number input |
| **Rows per page** | Editable input in pagination footer |

---

## 7. Status Workflow

```
PENDING ──approve──→ APPROVED ──mark ready──→ READY_FOR_COLLECTION ──mark collected──→ COLLECTED
    │                    │
    └─reject────→ REJECTED          └─(user cancels mobile-side)──→ CANCELLED
```

**Terminal states:** `COLLECTED`, `CANCELLED`, `REJECTED` (no further actions available).

---

## 8. Export Functionality

Two client-side export buttons in the page controls bar.

### 8.1 Excel Export

| Property | Value |
|----------|-------|
| **Library** | `xlsx-js-style` |
| **Utility** | `exportToXLSX()` from `@/lib/utils/export` |
| **Columns** | User, Customer Number, Account Number, Checkbooks, Collection Point, Status, Requested At |
| **Filename** | `checkbook-requests-{YYYY-MM-DD}.xlsx` |
| **Button styling** | Green theme: `border-green-200 text-green-700 hover:bg-green-50` |
| **Guard** | No-op if no data |

### 8.2 PDF Export

| Property | Value |
|----------|-------|
| **Library** | `jspdf` + `jspdf-autotable` |
| **Utility** | `exportToPDF()` from `@/lib/utils/export` |
| **Orientation** | Landscape A4 |
| **Columns** | Same as Excel |
| **Title header** | Page title + generation timestamp |
| **Table styling** | Orange header (`#f59e0b`), alternating gray rows, 9pt font |
| **Filename** | `checkbook-requests-{YYYY-MM-DD}.pdf` |
| **Button styling** | Red theme: `border-red-200 text-red-700 hover:bg-red-50` |
| **Guard** | No-op if no data |

Both exports use **lazy dynamic imports** so libraries are loaded only on first click.

---

## 9. Permissions & Authorization

| Action | Required Permission |
|--------|---------------------|
| View page / table | `checkbook_requests:read` |
| Approve / Mark Ready / Mark Collected | `checkbook_requests:approve` |
| Reject | `checkbook_requests:reject` |

The reject action is conditionally rendered only if the user has the `reject` permission.

---

## 10. Internationalization (i18n)

**Namespace:** `checkbook`

### EN Keys
```typescript
checkbook: {
  title: "Checkbook Requests",
  subtitle: "Manage and track checkbook orders from mobile users",
  searchPlaceholder: "Search checkbook requests...",
  loading: "Loading checkbook requests...",
  noRecords: "No checkbook requests found",
  messages: {
    fetchFailed: "Failed to fetch checkbook requests",
    updateSuccess: "Request status updated to {status}",
    updateFailed: "Failed to update status",
  },
  labels: {
    customer: "Customer: {number}",
    markReady: "Mark Ready",
    markCollected: "Mark Collected",
    all: "All ({total})",
  },
}
```

### PT Keys (Portuguese)
```typescript
checkbook: {
  title: "Pedidos de Talão de Cheques",
  subtitle: "Gerir e rastrear pedidos de talões de cheques de utilizadores móveis",
  searchPlaceholder: "Pesquisar pedidos de talão de cheques...",
  loading: "A carregar pedidos de talão de cheques...",
  noRecords: "Nenhum pedido de talão de cheques encontrado",
  messages: {
    fetchFailed: "Falha ao carregar pedidos de talões de cheques",
    updateSuccess: "Estado do pedido atualizado para {status}",
    updateFailed: "Falha ao atualizar o estado",
  },
  labels: {
    customer: "Cliente: {number}",
    markReady: "Marcar como Pronto",
    markCollected: "Marcar como Recolhido",
    all: "Todos ({total})",
  },
}
```

### Shared Keys Used
- `common.actions.refresh`
- `common.actions.approve`
- `common.actions.reject`
- `common.date.from`, `common.date.to`, `common.date.thisMonth`
- `common.table.allCollectionPoints`
- `common.table.columns.index`
- `COMMON_TABLE_HEADERS.user`, `.account`, `.quantity`, `.collectionPoint`, `.status`, `.requested`, `.actions`

---

## 11. URL State Sync

The page reads (but does not write) URL query parameters on mount to initialize filters:

| Param | Type | Description |
|-------|------|-------------|
| `status` | `CheckbookRequestStatus` | Pre-select status filter |
| `collectionPoint` | `string` | Pre-select collection point filter |

---

## 12. Loading States

### 12.1 Initial Load Skeleton

When the page first loads and data is being fetched (`loading && !hasData`), the `DataTable` renders **skeleton placeholder rows** matching the current page size (default 10):

| Element | Skeleton Style |
|---------|---------------|
| Row number cell | `<Skeleton className="h-4 w-6 mx-auto" />` |
| Data cells | `<Skeleton className="h-4 w-full" />` |
| Row count | Equal to `pageSize` (e.g., 10 skeleton rows) |
| Row hover | `hover:bg-muted` (same as real rows) |

The table header remains visible with real column titles during skeleton load.

### 12.2 Subsequent Load (Pagination / Filter Change)

When changing page, filter, or search while data already exists (`hasData === true`), `serverLoading` is `false` and the existing data remains visible. The refresh button shows a spinning `RefreshCw` icon (`animate-spin`) to indicate background refetch.

### 12.3 Suspense Fallback

The page component is wrapped in `<Suspense>` with a full-screen fallback:
- Centered `RefreshCw` icon with `animate-spin`
- Covers the full viewport height (`h-screen`)
- Shown while Next.js resolves the `useSearchParams` hook on initial render

## 13. Error Handling

| Scenario | Behavior |
|----------|----------|
| GraphQL query error | Displayed in `TablePageCard` error slot |
| Status mutation success | `toast.success()` with translated status label |
| Status mutation error | `toast.error()` with GraphQL error message |
| Empty results | DataTable renders empty state |
| Loading initial data | Skeleton rows via `serverLoading` |
| Loading more data (page change) | Spinning refresh icon |

---

## 14. State Management Summary

| State | Type | Source |
|-------|------|--------|
| `statusFilter` | `"ALL" \| CheckbookRequestStatus` | Local `useState`, init from URL |
| `collectionPointFilter` | `"ALL" \| string` | Local `useState`, init from URL |
| `dateFrom` / `dateTo` | `string` (YYYY-MM-DD) | Local `useState`, default `getCurrentMonthRange()` |
| `requests` | `CheckbookRequest[]` | GraphQL query (`useQuery`) |
| `collectionPoints` | `string[]` | GraphQL query (`useQuery`) |
| `page` / `pageSize` / `search` | number / string | `useServerTable()` hook |
| `loading` | `boolean` | Apollo `loading` state |

---

## 15. Related Files

| File | Role |
|------|------|
| `app/(dashboard)/mobile-banking/checkbook-requests/page.tsx` | Page component |
| `lib/graphql/schema/typeDefs/checkbook.ts` | GraphQL schema |
| `lib/graphql/schema/resolvers/checkbookRequest.ts` | Resolvers |
| `lib/utils/export.ts` | Excel + PDF export utilities |
| `lib/i18n/dictionaries/en/checkbook.ts` | EN translations |
| `lib/i18n/dictionaries/pt/checkbook.ts` | PT translations |
| `types/checkbook.ts` | TypeScript types |
| `components/data-table.tsx` | Shared DataTable |
| `hooks/use-server-table.ts` | Server pagination hook |
| `components/ui/row-actions-menu.tsx` | Row actions dropdown |
| `components/ui/status-badge.tsx` | Status badge component |

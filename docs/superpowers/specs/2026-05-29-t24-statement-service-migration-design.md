# T24 Statement Service Migration Design

**Date:** 2026-05-29
**Status:** Approved

## Problem

The date-filtered transactions REST endpoint (`POST /api/services/t24-transactions`) fetches all transactions from T24's mini-statement API and then filters by date in memory. A dedicated full-statement T24 endpoint exists (`/api/esb/full/statement/party/statement`) that accepts `fromDate`/`toDate` query params and returns only the requested range. The route should use this instead.

## Scope

### In scope
- `app/api/services/t24-transactions/route.ts` — switch service, update response shape
- `app/(dashboard)/mobile-banking/accounts/[accountNumber]/page.tsx` — update to new shape

### Out of scope
- `lib/graphql/schema/resolvers/transaction.ts` (`accountTransactions` query) — intentionally stays on `t24TransactionsService`; returns last ~10 transactions as a mini-statement with no date range
- `lib/graphql/schema/resolvers/statement.ts` — already correct, no changes
- `lib/services/t24/statement.ts` (`parseT24Transactions`) — parsing is correct, no changes

## Approach

Direct swap (Option A): update the route to call `t24StatementService`, return `T24StatementTransaction[]`, update the page to consume the new shape. No unified type, no adapter layer.

## File Changes

### 1. `app/api/services/t24-transactions/route.ts`

**Before:** calls `t24TransactionsService.getAccountTransactions(accountNumber)`, filters result in memory by `dateFrom`/`dateTo`.

**After:**
- Import `t24StatementService` from `@/lib/services/t24/statement`
- Both `dateFrom` and `dateTo` are required in the request body; return 400 if either is missing
- Strip ISO timestamps to `YYYY-MM-DD` before passing to the service (incoming format from the page is `"2025-01-01T00:00:00.000Z"`)
- Call `t24StatementService.getAccountStatement({ accountNumber, startDate, endDate })`
- Return `{ success, data: T24StatementTransaction[], count, currency }` — `currency` moves to top level since `T24StatementTransaction` has no per-transaction currency field

### 2. `app/(dashboard)/mobile-banking/accounts/[accountNumber]/page.tsx`

**State type:** `useState<T24Transaction[]>` → `useState<T24StatementTransaction[]>`

**Import:** add `T24StatementTransaction` from `@/lib/services/t24/statement`; remove `T24Transaction` import if unused elsewhere in the file.

**`fetchTransactions`:** read `payload.currency` from the response and store it in a `useState<string>` (default `"MWK"`).

**Column field mapping:**

| Column | Old | New |
|---|---|---|
| Date | `row.transactionDate` | `row.date` |
| Effective date | `row.valueDate` | `row.valueDate` |
| Description | `row.description \|\| row.narrative` | `row.description \|\| row.narration` |
| Reference | `row.reference` | `row.reference` |
| Debit | `row.debitAmount` (string, needs parseFloat) | `row.debit` (number, render directly) |
| Credit | `row.creditAmount` (string, needs parseFloat) | `row.credit` (number, render directly) |
| Balance | `row.balance` (string, needs parseFloat) | `row.balance` (number, render directly) |
| Currency | `row.currency` (per-transaction) | top-level `currency` state |

The `parseFloat` / regex cleanup in debit, credit, and balance renderers can be removed — values are already numbers.

**Export columns:** same field renames as above. Currency pulled from state rather than `r.currency`.

## Data Parsing (no changes needed)

`T24StatementService.parseT24Transactions` correctly maps actual T24 response fields:
- `bookingDate` → `date` (format: `"DD MMM YYYY"`, passed through as-is)
- `transactionCode` → `description`
- `transactionReference` → `reference`
- `closingBalance` → `balance` (parsed via `parseT24Amount`, handles comma-formatted strings)
- `debitAmount` / `creditAmount` → `debit` / `credit` (parsed to numbers)
- `narratives[0].narrative` → `narration`

Date format (`"01 JAN 2024"`) is human-readable and acceptable for display. ISO conversion is a future concern if sorting is needed.

## Date Conversion

The page sends full ISO strings:
```
dateFrom: new Date(txDateFrom + "T00:00:00.000Z").toISOString()  // "2025-01-01T00:00:00.000Z"
dateTo:   new Date(txDateTo   + "T23:59:59.999Z").toISOString()  // "2025-01-31T23:59:59.999Z"
```

The route strips to `YYYY-MM-DD` (e.g. `"2025-01-01"`) before passing to `T24StatementService`, which then converts to `YYYYMMDD` for T24.

Conversion in the route:
```typescript
const startDate = dateFrom.split("T")[0]; // "2025-01-01"
const endDate   = dateTo.split("T")[0];   // "2025-01-31"
```

# T24 Statement Service Migration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace in-memory date filtering in the `POST /api/services/t24-transactions` route with `t24StatementService`, which passes dates directly to T24, and update the admin page to consume the new response shape.

**Architecture:** Direct swap — the route calls `t24StatementService.getAccountStatement()` and returns `T24StatementTransaction[]` with a top-level `currency` field. The admin page state type changes from `T24Transaction` to `T24StatementTransaction`, updating column field references to match. No new types or adapters are introduced.

**Tech Stack:** Next.js 16 App Router, TypeScript, React (`useState`, `useCallback`)

---

## File Map

| File | Change |
|---|---|
| `app/api/services/t24-transactions/route.ts` | Full rewrite — swap service, add date validation, update response shape |
| `app/(dashboard)/mobile-banking/accounts/[accountNumber]/page.tsx` | Update import, state types, currency state, column defs, export columns |

---

## Task 1: Rewrite the `t24-transactions` route

**Files:**
- Modify: `app/api/services/t24-transactions/route.ts`

The route currently imports `t24TransactionsService`, fetches all transactions, then filters in memory. Replace it entirely to call `t24StatementService` with the date range passed directly to T24.

- [ ] **Step 1: Replace the route file contents**

Replace the entire file with:

```typescript
import { AuditUserType } from '@/types/enums';
import { NextRequest, NextResponse } from "next/server";
import { withContextAuth } from "@/lib/auth/middleware";
import { t24StatementService } from "@/lib/services/t24/statement";

export const POST = withContextAuth([AuditUserType.ADMIN], async (request: NextRequest) => {
  try {
    const { accountNumber, dateFrom, dateTo } = await request.json();

    if (!accountNumber) {
      return NextResponse.json(
        { success: false, error: "accountNumber is required" },
        { status: 400 }
      );
    }

    if (!dateFrom || !dateTo) {
      return NextResponse.json(
        { success: false, error: "dateFrom and dateTo are required" },
        { status: 400 }
      );
    }

    // Incoming format: "2025-01-01T00:00:00.000Z" — strip to "2025-01-01"
    const startDate = dateFrom.split("T")[0];
    const endDate = dateTo.split("T")[0];

    const result = await t24StatementService.getAccountStatement({
      accountNumber,
      startDate,
      endDate,
    });

    if (!result.success) {
      return NextResponse.json({
        success: false,
        error: result.message || "Failed to fetch transactions",
        errorCode: result.errorCode,
      });
    }

    return NextResponse.json({
      success: true,
      data: result.transactions,
      count: result.transactions.length,
      currency: result.currency,
    });
  } catch (error: any) {
    console.error("❌ T24 transactions fetch failed:", error);
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 }
    );
  }
});
```

- [ ] **Step 2: Run type check**

```bash
cd /subsystem/home/jimmykamanga/Documents/Play/service_manager
npx tsc --noEmit 2>&1 | grep "t24-transactions"
```

Expected: no output (no errors in this file).

- [ ] **Step 3: Commit**

```bash
git add app/api/services/t24-transactions/route.ts
git commit -m "feat(api): use t24StatementService in t24-transactions route"
```

---

## Task 2: Update the admin account page

**Files:**
- Modify: `app/(dashboard)/mobile-banking/accounts/[accountNumber]/page.tsx`

The page currently uses `T24Transaction` (from `transactions.ts`) for state and column types. Switch to `T24StatementTransaction` (from `statement.ts`). Add a `txCurrency` state to hold the top-level currency from the response.

- [ ] **Step 1: Update the import line**

Find line 21:
```typescript
import type { T24Transaction } from "@/lib/services/t24/transactions";
```

Replace with:
```typescript
import type { T24StatementTransaction } from "@/lib/services/t24/statement";
```

- [ ] **Step 2: Update state declarations**

Find these three lines (around line 174–177):
```typescript
const [transactions, setTransactions] = useState<T24Transaction[]>([]);
const [txLoading, setTxLoading] = useState(false);
const [txFetched, setTxFetched] = useState(false);
const [txError, setTxError] = useState<string | null>(null);
```

Replace with:
```typescript
const [transactions, setTransactions] = useState<T24StatementTransaction[]>([]);
const [txCurrency, setTxCurrency] = useState("MWK");
const [txLoading, setTxLoading] = useState(false);
const [txFetched, setTxFetched] = useState(false);
const [txError, setTxError] = useState<string | null>(null);
```

- [ ] **Step 3: Update `fetchTransactions` to read currency**

Find this block inside `fetchTransactions` (around line 194–196):
```typescript
      if (!res.ok || !payload.success) throw new Error(payload.error || "Failed to fetch transactions");
      setTransactions(Array.isArray(payload.data) ? payload.data : []);
      setTxFetched(true);
```

Replace with:
```typescript
      if (!res.ok || !payload.success) throw new Error(payload.error || "Failed to fetch transactions");
      setTransactions(Array.isArray(payload.data) ? payload.data : []);
      setTxCurrency(payload.currency ?? "MWK");
      setTxFetched(true);
```

- [ ] **Step 4: Replace `txColumns`**

Find the entire `txColumns` declaration (from `const txColumns: DataTableColumn<T24Transaction>[] = [` to the closing `];` around lines 206–282). Replace it entirely with:

```typescript
  const txColumns: DataTableColumn<T24StatementTransaction>[] = [
    {
      id: "date",
      header: translate("common.table.columns.date"),
      accessor: (row) => (
        <span className="font-mono text-sm whitespace-nowrap">{row.date}</span>
      ),
      sortKey: "date",
    },
    {
      id: "valueDate",
      header: translate("common.table.columns.effectiveDate"),
      accessor: (row) => (
        <span className="font-mono text-sm whitespace-nowrap text-muted-foreground">{row.valueDate}</span>
      ),
    },
    {
      id: "description",
      header: translate("common.table.columns.description"),
      accessor: (row) => (
        <div className="text-sm min-w-[200px]">{row.description || row.narration || "-"}</div>
      ),
    },
    {
      id: "reference",
      header: translate("common.table.columns.reference"),
      accessor: (row) => (
        <span className="font-mono text-xs text-muted-foreground">{row.reference || "-"}</span>
      ),
    },
    {
      id: "debit",
      header: translate("common.table.columns.debit"),
      accessor: (row) => {
        if (!row.debit) return <span className="text-muted-foreground">-</span>;
        return (
          <span className="font-mono text-sm text-destructive font-medium">
            {txCurrency} {row.debit.toLocaleString(undefined, { minimumFractionDigits: 2 })}
          </span>
        );
      },
      alignRight: true,
    },
    {
      id: "credit",
      header: translate("common.table.columns.credit"),
      accessor: (row) => {
        if (!row.credit) return <span className="text-muted-foreground">-</span>;
        return (
          <span className="font-mono text-sm text-emerald-600 font-medium">
            {txCurrency} {row.credit.toLocaleString(undefined, { minimumFractionDigits: 2 })}
          </span>
        );
      },
      alignRight: true,
    },
    {
      id: "balance",
      header: translate("common.table.columns.balance"),
      accessor: (row) => (
        <span className="font-mono text-sm font-medium">
          {txCurrency} {row.balance.toLocaleString(undefined, { minimumFractionDigits: 2 })}
        </span>
      ),
      alignRight: true,
    },
  ];
```

- [ ] **Step 5: Replace `exportColumns`**

Find the entire `exportColumns` declaration (around lines 284–293). Replace it entirely with:

```typescript
  const exportColumns = [
    { header: translate("common.table.columns.date"), accessor: (r: T24StatementTransaction) => r.date },
    { header: translate("common.table.columns.effectiveDate"), accessor: (r: T24StatementTransaction) => r.valueDate },
    { header: translate("common.table.columns.description"), accessor: (r: T24StatementTransaction) => r.description || r.narration || "" },
    { header: translate("common.table.columns.reference"), accessor: (r: T24StatementTransaction) => r.reference || "" },
    { header: translate("common.table.columns.debit"), accessor: (r: T24StatementTransaction) => r.debit?.toString() ?? "" },
    { header: translate("common.table.columns.credit"), accessor: (r: T24StatementTransaction) => r.credit?.toString() ?? "" },
    { header: translate("common.table.columns.balance"), accessor: (r: T24StatementTransaction) => r.balance.toString() },
    { header: translate("common.table.columns.currency"), accessor: () => txCurrency },
  ];
```

- [ ] **Step 6: Run full type check**

```bash
cd /subsystem/home/jimmykamanga/Documents/Play/service_manager
npx tsc --noEmit 2>&1
```

Expected: no errors. If you see errors referencing `T24Transaction` in this file, you missed a reference — search the file for `T24Transaction` and update it.

- [ ] **Step 7: Commit**

```bash
git add "app/(dashboard)/mobile-banking/accounts/[accountNumber]/page.tsx"
git commit -m "feat(ui): update account page to use T24StatementTransaction shape"
```

---

## Manual Verification

After both tasks are committed:

1. Start the dev server: `npm run dev`
2. Navigate to **Mobile Banking → Accounts → [any account]**
3. Set a date range and click **Load Transactions**
4. Verify:
   - Transactions load without error
   - Date column shows T24 date format (e.g. `"01 JAN 2025"`)
   - Debit/credit columns show correctly coloured values with currency prefix
   - Balance column shows a value
   - Export (CSV/PDF) produces correct columns with no blank currency cells

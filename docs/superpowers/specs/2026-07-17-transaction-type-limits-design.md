# Mobile Banking Transaction-Type Limits — Design Spec

## 1. Goal

Admins currently configure spend limits per bank-account category (`AccountCategory`: daily/weekly/monthly) and per wallet tier (`WalletTier`: daily/monthly). Neither lets an admin cap a customer's spend **by kind of transaction** — e.g. capping how much a customer can move via bill payments separately from how much they can move via bank transfers, even within the same account category.

This feature adds a new, independent limit matrix: for every `AccountCategory`, and for every transaction type a mobile-banking customer can initiate, an admin can configure a max-per-transaction cap plus daily/weekly/monthly cumulative caps. It is enforced on every code path that moves money out of a mobile-banking customer's account, closing several gaps where no limit check exists today at all.

## 2. Scope

- **In scope:** outbound transactions initiated by a customer whose **source account's `MobileUserContext` is `MOBILE_BANKING`** — bank transfers (internal/external), transfers to a wallet (FDH's own or an external provider's), and bill/airtime payments.
- **Out of scope:** transactions where the source account context is `WALLET` (wallet-to-wallet, wallet-to-account, wallet-to-biller). Those customers continue to be governed solely by the existing `WalletTier` limits, untouched by this feature.
- **Relationship to existing limits:** this is an **additional, independent layer**, not a replacement. A transaction must pass both the existing `AccountCategory` check (`checkAccountCategoryLimits`, unchanged) and the new transaction-type check. Whichever is more restrictive blocks the transaction.
- The matrix varies **by `AccountCategory`** — different categories can have different limits per transaction type.

## 3. Data model

```prisma
enum LimitTransactionType {
  FDH_BANK
  EXTERNAL_BANK
  FDH_WALLET
  EXTERNAL_WALLET
  SELF
  BILLERS
}

model TransactionTypeLimit {
  id                   String               @id @default(cuid())
  categoryId           String
  transactionType      LimitTransactionType
  maxTransactionAmount Decimal @default(0)
  dailyLimit           Decimal @default(0)
  weeklyLimit          Decimal @default(0)
  monthlyLimit         Decimal @default(0)
  createdAt            DateTime @default(now())
  updatedAt            DateTime @updatedAt

  @@unique([categoryId, transactionType])
  @@index([categoryId, transactionType])
}
```

- One row per `(categoryId, transactionType)` pair — up to 6 rows per `AccountCategory` once fully configured.
- `LimitTransactionType` mirrors the existing `TransferType` enum (`FDH_BANK`, `EXTERNAL_BANK`, `FDH_WALLET`, `EXTERNAL_WALLET`, `SELF`) exactly, plus a synthesized `BILLERS` value covering both bill payments and airtime purchases (airtime counts toward the BILLERS limit).
- `0` in any field means "not configured / unlimited" for that field — same convention as the existing `AccountCategory.dailyLimit` etc. Admins can leave any type or window unconfigured without blocking transactions of that type.
- No `minTransactionAmount` field — max-per-transaction only.

## 4. Transaction type classification

A transaction is classified into a `LimitTransactionType` (or excluded from this feature entirely) by:

```ts
function classifyTransactionType(input: {
  sourceAccountContext: MobileUserContext;
  transferType?: TransferType | null;
  isBillerOrAirtime?: boolean;
}): LimitTransactionType | null {
  if (input.sourceAccountContext !== MobileUserContext.MOBILE_BANKING) return null;
  if (input.isBillerOrAirtime) return LimitTransactionType.BILLERS;
  switch (input.transferType) {
    case TransferType.FDH_BANK: return LimitTransactionType.FDH_BANK;
    case TransferType.EXTERNAL_BANK: return LimitTransactionType.EXTERNAL_BANK;
    case TransferType.FDH_WALLET: return LimitTransactionType.FDH_WALLET;
    case TransferType.EXTERNAL_WALLET: return LimitTransactionType.EXTERNAL_WALLET;
    case TransferType.SELF: return LimitTransactionType.SELF;
    default: return null;
  }
}
```

The `sourceAccountContext !== MOBILE_BANKING` check is what excludes wallet-context flows — it's the actual scope boundary, not the `transferType` value alone.

## 5. The enforcement gate

New module: `lib/services/transactions/transaction-type-limit-gate.ts`.

```ts
enum LimitField {
  MAX_TRANSACTION = "maxTransactionAmount",
  DAILY = "dailyLimit",
  WEEKLY = "weeklyLimit",
  MONTHLY = "monthlyLimit",
}

export interface TransactionTypeLimitCheck {
  valid: boolean;
  reason?: string;
  limit?: string;
  field?: LimitField;
  transactionType?: LimitTransactionType;
}

export async function checkTransactionTypeLimit(params: {
  accountNumber: string;
  categoryId: string | null | undefined;
  sourceAccountContext: MobileUserContext;
  transferType?: TransferType | null;
  isBillerOrAirtime?: boolean;
  amount: Decimal;
}): Promise<TransactionTypeLimitCheck>
```

Logic:
1. Classify the type via `classifyTransactionType`. If `null`, return `{ valid: true }` immediately — out of scope.
2. If no `categoryId`, or no matching `AccountCategory`, return `{ valid: true }` — unrestricted, matching the existing `checkAccountCategoryLimits` convention.
3. Look up the `TransactionTypeLimit` row for `(categoryId, type)`. No row means every field is treated as unconfigured (0).
4. If `maxTransactionAmount > 0` and `amount > maxTransactionAmount`, return `{ valid: false, field: LimitField.MAX_TRANSACTION, ... }`.
5. Otherwise, reusing the **exact same** `startOfDay`/`startOfWeek`/`startOfMonth` window helpers already in `lib/services/transactions/account-category-limits.ts` (same server-local-time convention, no new timezone behavior), sum `FdhTransaction` spend for `fromAccountNumber = accountNumber` within each window, filtered by type:
   - `FDH_BANK`/`EXTERNAL_BANK`/`FDH_WALLET`/`EXTERNAL_WALLET`/`SELF` → `transferType` equals that value
   - `BILLERS` → `type IN (BILL_PAYMENT, AIRTIME)`
6. If any configured window would be exceeded, return `{ valid: false, reason, limit, field, transactionType }`.
7. Otherwise return `{ valid: true }`.

**No `throw`.** This function never throws for an expected/predictable outcome (limit exceeded, unconfigured, out of scope) — it always returns a result object, and callers decide how to surface a `valid: false` result using whatever mechanism is already idiomatic at that call site. `throw` is reserved for genuinely unexpected errors (DB failure), which propagate naturally without being caught here.

## 6. Call-site integration

Six insertion points across four files — no separate handling needed for `EXTERNAL_BANK`/`EXTERNAL_WALLET`/`SELF`, since they all reuse the same code paths as `FDH_BANK`/`FDH_WALLET` (confirmed via recon: `TransactionService.createTransfer`'s fall-through branch and `workflow-executor.ts`'s external-transfer block treat all transfer types identically, splitting only on source-account context).

| # | Location | Covers |
|---|---|---|
| 1 | `lib/services/wallet-transaction-service.ts` → `processAccountToWalletTransfer` (alongside existing `assertWalletCreditAllowed`) | Both callers at once: `TransactionService.createTransfer` and `WorkflowExecutor`'s FDH_WALLET mobile-banking-source branch |
| 2 | `lib/services/transactions/transaction-service.ts` → normal bank-transfer branch (alongside existing `checkAccountCategoryLimits`, ~line 201) | `createTransfer` mutation, merchant payments, QR payments — covers FDH_BANK, EXTERNAL_BANK, and SELF (all reach this same branch) |
| 3 | `lib/services/workflow/workflow-executor.ts` → `executePostTransactionCore`, FDH_BANK/SELF branch (~line 1658) | Workflow-driven internal transfers |
| 4 | `lib/services/workflow/workflow-executor.ts` → `executePostTransactionCore`, external-transfer mobile-banking-source branch (~line 1980) | Workflow-driven EXTERNAL_BANK and EXTERNAL_WALLET transfers |
| 5 | `lib/graphql/schema/resolvers/billers.ts` → `billerPayment` resolver, before the fund reservation (~line 368) | Direct bank-sourced bill payments |
| 6 | `lib/services/workflow/workflow-executor.ts` → `reserveBillerFunds` (shared helper) | Both `handleAirtimeTransaction` and `handleDirectBillerTransaction` |

At each site: fetch the source account's `categoryId`, call `checkTransactionTypeLimit(...)`, and on `valid: false`, surface the failure however that call site already surfaces `checkAccountCategoryLimits` failures or step failures.

## 7. Admin configuration

**Schema:**
```graphql
type TransactionTypeLimit {
  id: ID!
  categoryId: String!
  transactionType: LimitTransactionType!
  maxTransactionAmount: Float!
  dailyLimit: Float!
  weeklyLimit: Float!
  monthlyLimit: Float!
}

enum LimitTransactionType {
  FDH_BANK
  EXTERNAL_BANK
  FDH_WALLET
  EXTERNAL_WALLET
  SELF
  BILLERS
}

type Query {
  transactionTypeLimits: [TransactionTypeLimit!]! @auth(type: ADMIN, resource: "system_config", action: "read")
}

type Mutation {
  updateTransactionTypeLimits(input: UpdateTransactionTypeLimitsInput!): UpdateTransactionTypeLimitsResult!
}
```

- The query returns the full matrix — every `(AccountCategory, LimitTransactionType)` pair, filling zeros for unconfigured combinations, so the UI always renders a complete grid.
- The mutation takes a batch of changed cells (not one mutation per cell), so one grid edit becomes one approval request.

**Approval:** follows the `AccountCategory` pattern exactly (not `WalletTier`'s bypassed one):
- New `ApprovalRequestType.TRANSACTION_TYPE_LIMIT_UPDATE` in `lib/approval/types.ts`
- New `DEFAULT_CONFIGS` entry in `lib/approval/config.ts` (`requiredLevels: 2`, matching `AccountCategory`)
- A `guardTransactionTypeLimitAction` resolver helper calling `checkApprovalRequired`
- A dispatcher handler in `lib/approval/dispatcher.ts` performing the upsert once approved

**UI:** new page at `app/(dashboard)/mobile-banking/transaction-type-limits/page.tsx` — a grid, one row per `AccountCategory`, column groups for each `LimitTransactionType`, each with Max/Daily/Weekly/Monthly numeric inputs. Uses `useApprovalMutation` so a submitted edit shows the same inline "submitted for approval" UX as other admin-config flows in this codebase.

**Navigation:** add a new entry to the `mobileBanking` section's `items` array in `lib/navigation/admin-sidebar-nav.ts` (same array as the existing "Account Categories" entry, ~lines 128-134):
```ts
{
  kind: "link",
  href: "/mobile-banking/transaction-type-limits",
  icon: <LucideIcon>,
  labelKey: "sidebar.transactionTypeLimits",
  permission: { resource: "system_config", action: "read" },
}
```
Add the new label key to `lib/i18n/dictionaries/en/sidebar.ts`. Reuses the existing `system_config:read` permission — no `prisma/seed/roles-permissions.ts` changes needed. The section's `activePrefixes` already includes `/mobile-banking`, so the new route highlights automatically.

## 8. Breach behavior

Hard block with a clear, specific error message naming the transaction type, the field (max-per-transaction / daily / weekly / monthly), and the configured limit — no override/approval-bypass path for an individual blocked transaction.

## 9. Testing strategy

- `checkTransactionTypeLimit` and `classifyTransactionType`: full unit coverage of every `LimitTransactionType`, the unconfigured/no-row case, the out-of-scope (wallet-context source) case, and each of the four limit fields independently.
- Each of the 6 call sites: an integration-style test confirming the gate is actually invoked and a `valid: false` result blocks the transaction with the source account's category correctly resolved.
- **New coverage required, not just extended:** the recon found `workflow-executor.ts`'s FDH_BANK/SELF, EXTERNAL_BANK/EXTERNAL_WALLET, and airtime money-movement paths have **zero existing test coverage** today. This feature's test suite needs to establish that baseline coverage (a successful transfer completing end-to-end through each path) in addition to testing the new limit-blocking behavior — otherwise the new gate would be the only thing tested in code that was previously entirely untested.
- Admin mutation: approval-required and approval-executed paths, mirroring the existing `AccountCategory` mutation tests.

## 10. Out of scope

- Wallet-context customers' own transactions (wallet-to-wallet, wallet-to-account, wallet-to-biller) — governed solely by `WalletTier`, unchanged.
- Minimum per-transaction amount.
- Any change to the existing `AccountCategory` or `WalletTier` limit systems — both continue exactly as they are today.
- Cardless withdrawals, scheduled-payment/subscription-payment *creation-time* validation (these ultimately execute through the workflow paths covered above at execution time, so they inherit the gate then, but no separate check is added at creation time in this pass).

# Mobile Banking Transaction-Type Limits Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let admins configure daily/weekly/monthly/max-per-transaction limits per `AccountCategory` per transaction type (FDH_BANK, EXTERNAL_BANK, FDH_WALLET, EXTERNAL_WALLET, SELF, BILLERS), enforced on every mobile-banking-context money-movement code path.

**Architecture:** A new, independent Prisma model (`TransactionTypeLimit`) and a single non-throwing check function (`checkTransactionTypeLimit`) reused across 6 call sites in 4 existing files. Stacks on top of the existing `AccountCategory`/`WalletTier` limits without modifying them. Admin config follows the exact same GraphQL + maker-checker-approval + sidebar pattern already used by `AccountCategory`.

**Tech Stack:** Next.js, GraphQL (Apollo), Prisma (multi-file schema under `prisma/schema/active/`), Vitest, React (admin panel).

## Global Constraints

- Never `throw` inside `checkTransactionTypeLimit` or `classifyTransactionType` for expected/predictable outcomes (unconfigured, out of scope, limit exceeded) — always return a result object. Only genuinely unexpected errors (DB failure) propagate naturally.
- Never use raw string/number literals for the transaction-type or limit-field vocabulary — always the `LimitTransactionType` Prisma enum and the `LimitField` TS enum defined in Task 2.
- `0` in any limit field means "unconfigured / unlimited" for that field — never treat `0` as a real cap.
- No `minTransactionAmount` field anywhere in this feature.
- Do not modify `AccountCategory` or `WalletTier` behavior — this feature is purely additive.
- No AI/assistant co-author trailer on any commit — plain commit messages only (per project convention).
- This project uses `npm run db:push` for schema changes (there is no `prisma/migrations/` directory). `db:push` automatically runs `prisma:merge` (`node scripts/merge-prisma-schema.mjs`) first via its `predb:push` npm hook, which assembles `prisma/schema/active/**/*.prisma` into the root `prisma/schema.prisma` before pushing.

---

### Task 1: Prisma schema — `LimitTransactionType` enum and `TransactionTypeLimit` model

**Files:**
- Create: `prisma/schema/active/enums/LimitTransactionType.prisma`
- Create: `prisma/schema/active/models/TransactionTypeLimit.prisma`

**Interfaces:**
- Produces: Prisma enum `LimitTransactionType` with values `FDH_BANK`, `EXTERNAL_BANK`, `FDH_WALLET`, `EXTERNAL_WALLET`, `SELF`, `BILLERS`. Prisma model `TransactionTypeLimit` with fields `id: String`, `categoryId: String`, `transactionType: LimitTransactionType`, `maxTransactionAmount: Decimal`, `dailyLimit: Decimal`, `weeklyLimit: Decimal`, `monthlyLimit: Decimal`, `createdAt: DateTime`, `updatedAt: DateTime`. Unique on `(categoryId, transactionType)`.

- [ ] **Step 1: Create the enum file**

```prisma
// prisma/schema/active/enums/LimitTransactionType.prisma
enum LimitTransactionType {
  FDH_BANK
  EXTERNAL_BANK
  FDH_WALLET
  EXTERNAL_WALLET
  SELF
  BILLERS
}
```

- [ ] **Step 2: Create the model file**

```prisma
// prisma/schema/active/models/TransactionTypeLimit.prisma
model TransactionTypeLimit {
  id                   String               @id @default(cuid())
  categoryId           String               @map("category_id")
  transactionType      LimitTransactionType @map("transaction_type")
  maxTransactionAmount Decimal @default(0) @map("max_transaction_amount") @db.Decimal(15, 2)
  dailyLimit           Decimal @default(0) @map("daily_limit") @db.Decimal(15, 2)
  weeklyLimit          Decimal @default(0) @map("weekly_limit") @db.Decimal(15, 2)
  monthlyLimit         Decimal @default(0) @map("monthly_limit") @db.Decimal(15, 2)
  createdAt            DateTime @default(now()) @map("created_at")
  updatedAt            DateTime @updatedAt @map("updated_at")

  @@unique([categoryId, transactionType])
  @@index([categoryId, transactionType])
  @@map("fdh_transaction_type_limits")
}
```

- [ ] **Step 3: Merge schema and push to the database**

Run: `npm run db:push`
Expected: `prisma:merge` runs first (assembles the split schema into `prisma/schema.prisma`), then `prisma db push` reports the new `fdh_transaction_type_limits` table and `LimitTransactionType` enum being created, exit code 0.

- [ ] **Step 4: Regenerate the Prisma client**

Run: `npm run prisma:generate`
Expected: exit code 0, no errors. `LimitTransactionType` and `TransactionTypeLimit` are now importable from `@prisma/client`.

- [ ] **Step 5: Commit**

```bash
git add prisma/schema/active/enums/LimitTransactionType.prisma prisma/schema/active/models/TransactionTypeLimit.prisma prisma/schema.prisma
git commit -m "feat(db): add TransactionTypeLimit model and LimitTransactionType enum"
```

---

### Task 2: Export shared window helpers from `account-category-limits.ts`

**Files:**
- Modify: `lib/services/transactions/account-category-limits.ts`

**Interfaces:**
- Produces: `startOfDay(date: Date): Date`, `startOfWeek(date: Date): Date`, `startOfMonth(date: Date): Date`, `addDays(date: Date, days: number): Date`, `addMonths(date: Date, months: number): Date` — all now exported (previously private) for reuse by the new gate module.

- [ ] **Step 1: Add `export` to each of the 5 helper functions**

In `lib/services/transactions/account-category-limits.ts`, change:

```ts
function startOfDay(date: Date): Date {
```
to
```ts
export function startOfDay(date: Date): Date {
```

Do the same for `startOfWeek`, `startOfMonth`, `addDays`, `addMonths` — just adding the `export` keyword in front of each existing `function` declaration. No other changes to this file.

- [ ] **Step 2: Run the existing test suite to confirm nothing broke**

Run: `npx vitest run __tests__/lib/services/transactions/account-category-limits.test.ts`
Expected: all existing tests still pass (this is a purely additive visibility change, behavior is identical).

- [ ] **Step 3: Commit**

```bash
git add lib/services/transactions/account-category-limits.ts
git commit -m "refactor: export date-window helpers from account-category-limits for reuse"
```

---

### Task 3: `classifyTransactionType` (TDD)

**Files:**
- Create: `lib/services/transactions/transaction-type-limit-gate.ts`
- Test: `__tests__/lib/services/transactions/transaction-type-limit-gate.test.ts`

**Interfaces:**
- Consumes: `MobileUserContext`, `TransferType` from `@prisma/client`; `LimitTransactionType` from `@prisma/client` (Task 1).
- Produces: `classifyTransactionType(input: { sourceAccountContext: MobileUserContext; transferType?: TransferType | null; isBillerOrAirtime?: boolean }): LimitTransactionType | null`

- [ ] **Step 1: Write the failing tests**

```ts
// __tests__/lib/services/transactions/transaction-type-limit-gate.test.ts
// @vitest-environment node

import { describe, it, expect } from "vitest";
import { MobileUserContext, TransferType, LimitTransactionType } from "@prisma/client";
import { classifyTransactionType } from "@/lib/services/transactions/transaction-type-limit-gate";

describe("classifyTransactionType", () => {
  it("returns null when the source account is not MOBILE_BANKING", () => {
    const result = classifyTransactionType({
      sourceAccountContext: MobileUserContext.WALLET,
      transferType: TransferType.FDH_BANK,
    });
    expect(result).toBeNull();
  });

  it("classifies FDH_BANK", () => {
    const result = classifyTransactionType({
      sourceAccountContext: MobileUserContext.MOBILE_BANKING,
      transferType: TransferType.FDH_BANK,
    });
    expect(result).toBe(LimitTransactionType.FDH_BANK);
  });

  it("classifies EXTERNAL_BANK", () => {
    const result = classifyTransactionType({
      sourceAccountContext: MobileUserContext.MOBILE_BANKING,
      transferType: TransferType.EXTERNAL_BANK,
    });
    expect(result).toBe(LimitTransactionType.EXTERNAL_BANK);
  });

  it("classifies FDH_WALLET", () => {
    const result = classifyTransactionType({
      sourceAccountContext: MobileUserContext.MOBILE_BANKING,
      transferType: TransferType.FDH_WALLET,
    });
    expect(result).toBe(LimitTransactionType.FDH_WALLET);
  });

  it("classifies EXTERNAL_WALLET", () => {
    const result = classifyTransactionType({
      sourceAccountContext: MobileUserContext.MOBILE_BANKING,
      transferType: TransferType.EXTERNAL_WALLET,
    });
    expect(result).toBe(LimitTransactionType.EXTERNAL_WALLET);
  });

  it("classifies SELF", () => {
    const result = classifyTransactionType({
      sourceAccountContext: MobileUserContext.MOBILE_BANKING,
      transferType: TransferType.SELF,
    });
    expect(result).toBe(LimitTransactionType.SELF);
  });

  it("classifies as BILLERS when isBillerOrAirtime is true, regardless of transferType", () => {
    const result = classifyTransactionType({
      sourceAccountContext: MobileUserContext.MOBILE_BANKING,
      isBillerOrAirtime: true,
    });
    expect(result).toBe(LimitTransactionType.BILLERS);
  });

  it("returns null when transferType is missing and it's not a biller/airtime transaction", () => {
    const result = classifyTransactionType({
      sourceAccountContext: MobileUserContext.MOBILE_BANKING,
    });
    expect(result).toBeNull();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run __tests__/lib/services/transactions/transaction-type-limit-gate.test.ts`
Expected: FAIL — `Cannot find module '@/lib/services/transactions/transaction-type-limit-gate'`

- [ ] **Step 3: Write the implementation**

```ts
// lib/services/transactions/transaction-type-limit-gate.ts
import { MobileUserContext, TransferType, LimitTransactionType } from "@prisma/client";

export function classifyTransactionType(input: {
  sourceAccountContext: MobileUserContext;
  transferType?: TransferType | null;
  isBillerOrAirtime?: boolean;
}): LimitTransactionType | null {
  if (input.sourceAccountContext !== MobileUserContext.MOBILE_BANKING) {
    return null;
  }
  if (input.isBillerOrAirtime) {
    return LimitTransactionType.BILLERS;
  }
  switch (input.transferType) {
    case TransferType.FDH_BANK:
      return LimitTransactionType.FDH_BANK;
    case TransferType.EXTERNAL_BANK:
      return LimitTransactionType.EXTERNAL_BANK;
    case TransferType.FDH_WALLET:
      return LimitTransactionType.FDH_WALLET;
    case TransferType.EXTERNAL_WALLET:
      return LimitTransactionType.EXTERNAL_WALLET;
    case TransferType.SELF:
      return LimitTransactionType.SELF;
    default:
      return null;
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run __tests__/lib/services/transactions/transaction-type-limit-gate.test.ts`
Expected: all 8 tests PASS

- [ ] **Step 5: Commit**

```bash
git add lib/services/transactions/transaction-type-limit-gate.ts __tests__/lib/services/transactions/transaction-type-limit-gate.test.ts
git commit -m "feat: add classifyTransactionType for the transaction-type limit gate"
```

---

### Task 4: `checkTransactionTypeLimit` (TDD)

**Files:**
- Modify: `lib/services/transactions/transaction-type-limit-gate.ts`
- Test: `__tests__/lib/services/transactions/transaction-type-limit-gate.test.ts`

**Interfaces:**
- Consumes: `classifyTransactionType` (Task 3); `startOfDay`/`startOfWeek`/`startOfMonth`/`addDays`/`addMonths` from `@/lib/services/transactions/account-category-limits` (Task 2); `prisma` from `@/lib/db/prisma`; `TransactionStatus`, `TransactionType` from `@prisma/client`.
- Produces:
```ts
export enum LimitField {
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
  amount: Prisma.Decimal;
}): Promise<TransactionTypeLimitCheck>
```

- [ ] **Step 1: Write the failing tests**

Append to `__tests__/lib/services/transactions/transaction-type-limit-gate.test.ts`:

```ts
import { Prisma } from "@prisma/client";

const { Decimal } = Prisma;

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    transactionTypeLimit: {
      findUnique: vi.fn(),
    },
    fdhTransaction: {
      aggregate: vi.fn(),
    },
  },
}));

import { prisma } from "@/lib/db/prisma";
import { checkTransactionTypeLimit, LimitField } from "@/lib/services/transactions/transaction-type-limit-gate";

function mockAggregate(total: string) {
  (prisma.fdhTransaction.aggregate as any).mockResolvedValue({ _sum: { amount: new Decimal(total) } });
}

describe("checkTransactionTypeLimit", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("is valid when the source account context is not MOBILE_BANKING (out of scope)", async () => {
    const result = await checkTransactionTypeLimit({
      accountNumber: "10000448",
      categoryId: "1001",
      sourceAccountContext: MobileUserContext.WALLET,
      transferType: TransferType.FDH_BANK,
      amount: new Decimal(500),
    });
    expect(result.valid).toBe(true);
    expect(prisma.transactionTypeLimit.findUnique).not.toHaveBeenCalled();
  });

  it("is valid when there is no categoryId", async () => {
    const result = await checkTransactionTypeLimit({
      accountNumber: "10000448",
      categoryId: null,
      sourceAccountContext: MobileUserContext.MOBILE_BANKING,
      transferType: TransferType.FDH_BANK,
      amount: new Decimal(500),
    });
    expect(result.valid).toBe(true);
  });

  it("is valid (unconfigured) when no TransactionTypeLimit row exists for the category/type pair", async () => {
    (prisma.transactionTypeLimit.findUnique as any).mockResolvedValue(null);
    const result = await checkTransactionTypeLimit({
      accountNumber: "10000448",
      categoryId: "1001",
      sourceAccountContext: MobileUserContext.MOBILE_BANKING,
      transferType: TransferType.FDH_BANK,
      amount: new Decimal(500),
    });
    expect(result.valid).toBe(true);
  });

  it("rejects when the amount exceeds a configured maxTransactionAmount", async () => {
    (prisma.transactionTypeLimit.findUnique as any).mockResolvedValue({
      maxTransactionAmount: new Decimal(1000),
      dailyLimit: new Decimal(0),
      weeklyLimit: new Decimal(0),
      monthlyLimit: new Decimal(0),
    });
    const result = await checkTransactionTypeLimit({
      accountNumber: "10000448",
      categoryId: "1001",
      sourceAccountContext: MobileUserContext.MOBILE_BANKING,
      transferType: TransferType.FDH_BANK,
      amount: new Decimal(1500),
    });
    expect(result.valid).toBe(false);
    expect(result.field).toBe(LimitField.MAX_TRANSACTION);
    expect(result.limit).toBe("1000");
    expect(prisma.fdhTransaction.aggregate).not.toHaveBeenCalled();
  });

  it("rejects when today's spend plus this transaction would exceed a configured dailyLimit", async () => {
    (prisma.transactionTypeLimit.findUnique as any).mockResolvedValue({
      maxTransactionAmount: new Decimal(0),
      dailyLimit: new Decimal(1000),
      weeklyLimit: new Decimal(0),
      monthlyLimit: new Decimal(0),
    });
    mockAggregate("800");
    const result = await checkTransactionTypeLimit({
      accountNumber: "10000448",
      categoryId: "1001",
      sourceAccountContext: MobileUserContext.MOBILE_BANKING,
      transferType: TransferType.FDH_BANK,
      amount: new Decimal(500),
    });
    expect(result.valid).toBe(false);
    expect(result.field).toBe(LimitField.DAILY);
    expect(result.limit).toBe("1000");
  });

  it("allows the transaction when spend stays within every configured window", async () => {
    (prisma.transactionTypeLimit.findUnique as any).mockResolvedValue({
      maxTransactionAmount: new Decimal(5000),
      dailyLimit: new Decimal(1000),
      weeklyLimit: new Decimal(3000),
      monthlyLimit: new Decimal(9000),
    });
    mockAggregate("100");
    const result = await checkTransactionTypeLimit({
      accountNumber: "10000448",
      categoryId: "1001",
      sourceAccountContext: MobileUserContext.MOBILE_BANKING,
      transferType: TransferType.FDH_BANK,
      amount: new Decimal(500),
    });
    expect(result.valid).toBe(true);
  });

  it("filters BILLERS spend by both BILL_PAYMENT and AIRTIME transaction types", async () => {
    (prisma.transactionTypeLimit.findUnique as any).mockResolvedValue({
      maxTransactionAmount: new Decimal(0),
      dailyLimit: new Decimal(1000),
      weeklyLimit: new Decimal(0),
      monthlyLimit: new Decimal(0),
    });
    mockAggregate("200");
    await checkTransactionTypeLimit({
      accountNumber: "10000448",
      categoryId: "1001",
      sourceAccountContext: MobileUserContext.MOBILE_BANKING,
      isBillerOrAirtime: true,
      amount: new Decimal(100),
    });
    const call = vi.mocked(prisma.fdhTransaction.aggregate).mock.calls[0][0] as any;
    expect(call.where.type.in).toEqual(["BILL_PAYMENT", "AIRTIME"]);
  });

  it("filters non-BILLERS spend by the matching transferType", async () => {
    (prisma.transactionTypeLimit.findUnique as any).mockResolvedValue({
      maxTransactionAmount: new Decimal(0),
      dailyLimit: new Decimal(1000),
      weeklyLimit: new Decimal(0),
      monthlyLimit: new Decimal(0),
    });
    mockAggregate("200");
    await checkTransactionTypeLimit({
      accountNumber: "10000448",
      categoryId: "1001",
      sourceAccountContext: MobileUserContext.MOBILE_BANKING,
      transferType: TransferType.EXTERNAL_BANK,
      amount: new Decimal(100),
    });
    const call = vi.mocked(prisma.fdhTransaction.aggregate).mock.calls[0][0] as any;
    expect(call.where.transferType).toBe("EXTERNAL_BANK");
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run __tests__/lib/services/transactions/transaction-type-limit-gate.test.ts`
Expected: FAIL — `checkTransactionTypeLimit is not a function` / `LimitField is not exported`

- [ ] **Step 3: Write the implementation**

Append to `lib/services/transactions/transaction-type-limit-gate.ts`:

```ts
import { prisma } from "@/lib/db/prisma";
import { Prisma, TransactionType } from "@prisma/client";
import {
  startOfDay,
  startOfWeek,
  startOfMonth,
  addDays,
  addMonths,
} from "@/lib/services/transactions/account-category-limits";

const { Decimal } = Prisma;
type Decimal = Prisma.Decimal;

export enum LimitField {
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

async function getTypeSpendTotal(
  accountNumber: string,
  transactionType: LimitTransactionType,
  startDate: Date,
  endDate: Date
): Promise<Decimal> {
  const where: any = {
    fromAccountNumber: accountNumber,
    isReversal: false,
    status: { notIn: ["FAILED", "FAILED_PERMANENT", "REVERSED"] },
    createdAt: { gte: startDate, lt: endDate },
  };

  if (transactionType === LimitTransactionType.BILLERS) {
    where.type = { in: [TransactionType.BILL_PAYMENT, TransactionType.AIRTIME] };
  } else {
    where.transferType = transactionType;
  }

  const result = await prisma.fdhTransaction.aggregate({ where, _sum: { amount: true } });
  return result._sum.amount ?? new Decimal(0);
}

export async function checkTransactionTypeLimit(params: {
  accountNumber: string;
  categoryId: string | null | undefined;
  sourceAccountContext: MobileUserContext;
  transferType?: TransferType | null;
  isBillerOrAirtime?: boolean;
  amount: Decimal;
}): Promise<TransactionTypeLimitCheck> {
  const transactionType = classifyTransactionType({
    sourceAccountContext: params.sourceAccountContext,
    transferType: params.transferType,
    isBillerOrAirtime: params.isBillerOrAirtime,
  });

  if (!transactionType) {
    return { valid: true };
  }

  if (!params.categoryId) {
    return { valid: true };
  }

  const limitRow = await prisma.transactionTypeLimit.findUnique({
    where: {
      categoryId_transactionType: {
        categoryId: params.categoryId,
        transactionType,
      },
    },
  });

  if (!limitRow) {
    return { valid: true };
  }

  if (limitRow.maxTransactionAmount.greaterThan(0) && params.amount.greaterThan(limitRow.maxTransactionAmount)) {
    return {
      valid: false,
      reason: `Transaction would exceed the ${transactionType} max-per-transaction limit`,
      limit: limitRow.maxTransactionAmount.toString(),
      field: LimitField.MAX_TRANSACTION,
      transactionType,
    };
  }

  const now = new Date();
  const checks: Array<{ field: LimitField; limit: Decimal; windowStart: Date; windowEnd: Date; label: string }> = [
    { field: LimitField.DAILY, limit: limitRow.dailyLimit, windowStart: startOfDay(now), windowEnd: addDays(startOfDay(now), 1), label: "daily" },
    { field: LimitField.WEEKLY, limit: limitRow.weeklyLimit, windowStart: startOfWeek(now), windowEnd: addDays(startOfWeek(now), 7), label: "weekly" },
    { field: LimitField.MONTHLY, limit: limitRow.monthlyLimit, windowStart: startOfMonth(now), windowEnd: addMonths(startOfMonth(now), 1), label: "monthly" },
  ];

  for (const check of checks) {
    if (check.limit.lessThanOrEqualTo(0)) continue;

    const spent = await getTypeSpendTotal(params.accountNumber, transactionType, check.windowStart, check.windowEnd);

    if (spent.plus(params.amount).greaterThan(check.limit)) {
      return {
        valid: false,
        reason: `Transaction would exceed the ${transactionType} ${check.label} limit`,
        limit: check.limit.toString(),
        field: check.field,
        transactionType,
      };
    }
  }

  return { valid: true };
}
```

Also update the top of the file to import `MobileUserContext`, `TransferType`, `LimitTransactionType` together (merge with the Task 3 import line).

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run __tests__/lib/services/transactions/transaction-type-limit-gate.test.ts`
Expected: all tests PASS (8 from Task 3 + 8 new = 16 total)

- [ ] **Step 5: Commit**

```bash
git add lib/services/transactions/transaction-type-limit-gate.ts __tests__/lib/services/transactions/transaction-type-limit-gate.test.ts
git commit -m "feat: add checkTransactionTypeLimit gate function"
```

---

### Task 5: Call site 1 — `wallet-transaction-service.ts` `processAccountToWalletTransfer`

**Files:**
- Modify: `lib/services/wallet-transaction-service.ts:80-301` (the section before the fund movement)
- Test: `__tests__/lib/services/wallet-transaction-service.test.ts`

**Interfaces:**
- Consumes: `checkTransactionTypeLimit` from Task 4.

- [ ] **Step 1: Write the failing test**

Add to `__tests__/lib/services/wallet-transaction-service.test.ts` (add the mock alongside the existing `vi.mock("@/lib/services/wallet-tiers/enforcement", ...)` block, then the test):

```ts
vi.mock("@/lib/services/transactions/transaction-type-limit-gate", () => ({
  checkTransactionTypeLimit: vi.fn().mockResolvedValue({ valid: true }),
}));
```

```ts
import { checkTransactionTypeLimit } from "@/lib/services/transactions/transaction-type-limit-gate";

it("blocks the top-up and does not move funds when checkTransactionTypeLimit rejects it", async () => {
  (prisma.mobileUserAccount.findUnique as any).mockResolvedValue({
    ...walletAccount,
    id: 3,
    mobileUserId: 99,
    context: MobileUserContext.MOBILE_BANKING,
    accountNumber: "10000448",
    categoryId: "1001",
  });
  (prisma.mobileUser.findUnique as any).mockResolvedValue({
    id: 99,
    phoneNumber: "265888000000",
    accounts: [walletAccount],
    profile: { firstName: "Jane", lastName: "Doe" },
  });
  vi.mocked(checkTransactionTypeLimit).mockResolvedValueOnce({
    valid: false,
    reason: "Transaction would exceed the FDH_WALLET daily limit",
    limit: "1000",
  });
  const transferFunds = vi.fn();
  mockCoreService(transferFunds);

  const result = await walletTransactionService.processAccountToWalletTransfer(99, 3, "200");

  expect(result.success).toBe(false);
  expect(result.error).toMatch(/FDH_WALLET daily limit/);
  expect(transferFunds).not.toHaveBeenCalled();
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run __tests__/lib/services/wallet-transaction-service.test.ts -t "checkTransactionTypeLimit"`
Expected: FAIL — currently `transferFunds` IS called because there's no gate check yet.

- [ ] **Step 3: Wire the check into `processAccountToWalletTransfer`**

In `lib/services/wallet-transaction-service.ts`, add the import near the top (alongside the existing `assertWalletDebitAllowed, assertWalletCreditAllowed` import):

```ts
import { checkTransactionTypeLimit } from "@/lib/services/transactions/transaction-type-limit-gate";
```

Then, immediately after the existing `assertWalletCreditAllowed` try/catch block (right before `const walletSuspense = await ConfigurationService.getWalletSuspenseAccount();`), insert:

```ts
          const typeLimitCheck = await checkTransactionTypeLimit({
              accountNumber: fromAccount.accountNumber,
              categoryId: fromAccount.categoryId,
              sourceAccountContext: fromAccount.context,
              transferType: targetWalletUser.id === mobileUserId ? TransferType.SELF : TransferType.FDH_WALLET,
              amount: amountDecimal,
          });
          if (!typeLimitCheck.valid) {
              return { success: false, error: `${typeLimitCheck.reason}${typeLimitCheck.limit ? ` (limit: ${typeLimitCheck.limit})` : ""}` };
          }
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run __tests__/lib/services/wallet-transaction-service.test.ts`
Expected: all tests PASS, including the new one.

- [ ] **Step 5: Commit**

```bash
git add lib/services/wallet-transaction-service.ts __tests__/lib/services/wallet-transaction-service.test.ts
git commit -m "feat: enforce transaction-type limit on account-to-wallet transfers"
```

---

### Task 6: Call site 2 — `transaction-service.ts` normal bank-transfer branch

**Files:**
- Modify: `lib/services/transactions/transaction-service.ts:573-586`
- Test: `__tests__/lib/services/transactions/transaction-service.test.ts`

**Interfaces:**
- Consumes: `checkTransactionTypeLimit` from Task 4.

- [ ] **Step 1: Write the failing test**

Add to `__tests__/lib/services/transactions/transaction-service.test.ts` (add a matching mock alongside the existing `checkAccountCategoryLimits` mock, defaulting to valid):

```ts
vi.mock("@/lib/services/transactions/transaction-type-limit-gate", () => ({
  checkTransactionTypeLimit: vi.fn().mockResolvedValue({ valid: true }),
}));
```

And in `beforeEach`, alongside the existing `vi.mocked(checkAccountCategoryLimits).mockResolvedValue({ valid: true });`:

```ts
    vi.mocked(checkTransactionTypeLimit).mockResolvedValue({ valid: true });
```

Then the test:

```ts
import { checkTransactionTypeLimit } from "@/lib/services/transactions/transaction-type-limit-gate";

it("rejects the transfer and never calls T24 when checkTransactionTypeLimit rejects it", async () => {
  vi.mocked(checkTransactionTypeLimit).mockResolvedValueOnce({
    valid: false,
    reason: "Transaction would exceed the FDH_BANK daily limit",
    limit: "1000",
  });
  const transferFunds = vi.fn();
  mockCoreService(transferFunds);

  await expect(
    TransactionService.createTransfer(42, {
      type: TransferType.FDH_BANK,
      context: MobileUserContext.MOBILE_BANKING,
      amount: "500.00",
      currency: "MWK",
      fromAccountNumber: fromAccount.accountNumber,
      toAccountNumber: "10000629",
    })
  ).rejects.toThrow(/FDH_BANK daily limit/);

  expect(transferFunds).not.toHaveBeenCalled();
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run __tests__/lib/services/transactions/transaction-service.test.ts -t "checkTransactionTypeLimit"`
Expected: FAIL — the rejection never happens today, so `transferFunds` gets called.

- [ ] **Step 3: Wire the check in**

In `lib/services/transactions/transaction-service.ts`, add the import near the top (alongside `checkAccountCategoryLimits`):

```ts
import { checkTransactionTypeLimit } from "@/lib/services/transactions/transaction-type-limit-gate";
```

Then modify the existing block at line 573-586:

```ts
      // 5. Normal Bank Transfer (Sync via T24)
      const categoryCheck = await checkAccountCategoryLimits(
        fromAccount.accountNumber,
        fromAccount.categoryId,
        amount
      );
      if (!categoryCheck.valid) {
        throw new Error(
          `${categoryCheck.reason}${categoryCheck.limit ? ` (limit: ${categoryCheck.limit})` : ""}`
        );
      }

      const typeLimitCheck = await checkTransactionTypeLimit({
        accountNumber: fromAccount.accountNumber,
        categoryId: fromAccount.categoryId,
        sourceAccountContext: fromAccount.context,
        transferType: input.type,
        amount,
      });
      if (!typeLimitCheck.valid) {
        throw new Error(
          `${typeLimitCheck.reason}${typeLimitCheck.limit ? ` (limit: ${typeLimitCheck.limit})` : ""}`
        );
      }

      console.log(`[TransactionService] Executing ${input.type} bank transfer via T24`);
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run __tests__/lib/services/transactions/transaction-service.test.ts`
Expected: all tests PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/services/transactions/transaction-service.ts __tests__/lib/services/transactions/transaction-service.test.ts
git commit -m "feat: enforce transaction-type limit on normal bank transfers"
```

---

### Task 7: Call site 3 — `workflow-executor.ts` FDH_BANK/SELF branch (plus baseline coverage)

**Files:**
- Modify: `lib/services/workflow/workflow-executor.ts:1646-1658`
- Test: `__tests__/lib/services/workflow/workflow-executor.test.ts`

**Interfaces:**
- Consumes: `checkTransactionTypeLimit` from Task 4.

This branch has **zero existing test coverage** for its money-movement behavior (confirmed via recon). This task establishes a baseline success-path test, then a limit-rejection test, since there's nothing to safely extend otherwise.

- [ ] **Step 1: Write the failing tests**

Add to `__tests__/lib/services/workflow/workflow-executor.test.ts`. First add the mock (alongside the existing mocks near the top of the file):

```ts
vi.mock("@/lib/services/transactions/transaction-type-limit-gate", () => ({
  checkTransactionTypeLimit: vi.fn().mockResolvedValue({ valid: true }),
}));
```

Then the tests (this exercises `executeStep` end-to-end for a `POST_TRANSACTION` step configured for an FDH_BANK transfer, following the same setup pattern as the existing `"blocks debits from another user's source account"` test in this same file):

```ts
import { checkTransactionTypeLimit } from "@/lib/services/transactions/transaction-type-limit-gate";

describe("FDH_BANK transfer money-movement", () => {
  function setupFdhBankStep() {
    vi.mocked(prisma.workflowExecution.findUnique).mockResolvedValue({
      id: "exec-1",
      workflowId: "wf-1",
      userId: "1",
      sessionId: "sess-1",
      status: "IN_PROGRESS",
      currentStepId: "step-1",
    } as any);

    vi.mocked(prisma.workflowStep.findUnique).mockResolvedValue({
      id: "step-1",
      workflowId: "wf-1",
      type: "POST_TRANSACTION",
      order: 1,
      config: {
        transferType: "FDH_BANK",
        parameterMapping: {
          fromAccountNumber: "{{ fromAccountNumber }}",
          toAccountNumber: "{{ toAccountNumber }}",
          amount: "{{ amount }}",
          currency: "{{ currency }}",
        },
      },
      isActive: true,
      executionMode: "SERVER_SYNC",
      triggerTiming: "AFTER_STEP",
    } as any);

    mockRedis.get.mockResolvedValue(JSON.stringify({
      fromAccountNumber: "10000448",
      toAccountNumber: "10000629",
      amount: "500",
      currency: "MWK",
      userId: "1",
    }));

    vi.mocked(prisma.mobileUserAccount.findFirst).mockResolvedValue({
      id: 1,
      accountNumber: "10000448",
      mobileUserId: 1,
      context: "MOBILE_BANKING",
      categoryId: "1001",
      isActive: true,
      frozen: false,
      locked: false,
      blocked: false,
    } as any);
  }

  it("completes the transfer and moves funds when checkTransactionTypeLimit allows it", async () => {
    setupFdhBankStep();
    vi.mocked(checkTransactionTypeLimit).mockResolvedValue({ valid: true });
    const transferFunds = vi.fn().mockResolvedValue({ success: true, coreReference: "T24-1" });
    vi.mocked(getActiveCoreService).mockResolvedValue({ transferFunds } as any);

    const result = await workflowExecutor.executeStep("exec-1", "step-1", {}, "AFTER_STEP" as any);

    expect(result.success).toBe(true);
    expect(transferFunds).toHaveBeenCalledTimes(1);
  });

  it("blocks the transfer and never calls T24 when checkTransactionTypeLimit rejects it", async () => {
    setupFdhBankStep();
    vi.mocked(checkTransactionTypeLimit).mockResolvedValue({
      valid: false,
      reason: "Transaction would exceed the FDH_BANK daily limit",
      limit: "1000",
    });
    const transferFunds = vi.fn();
    vi.mocked(getActiveCoreService).mockResolvedValue({ transferFunds } as any);

    const result = await workflowExecutor.executeStep("exec-1", "step-1", {}, "AFTER_STEP" as any);

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/FDH_BANK daily limit/);
    expect(transferFunds).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run __tests__/lib/services/workflow/workflow-executor.test.ts -t "FDH_BANK transfer money-movement"`
Expected: FAIL — no gate check exists yet, so the second test's assertion that `transferFunds` was not called fails (it currently always gets called for a valid step). If the first test also fails, adjust `setupFdhBankStep`'s mock shapes to match this file's exact existing fixture conventions (workflow/step schema fields) before proceeding — check the file's other tests for the exact `config`/`WorkflowStep` shape if the executor rejects this fixture for an unrelated reason (e.g. a missing field), since this is new test setup that hasn't been exercised against this step type before.

- [ ] **Step 3: Wire the check into `executePostTransactionCore`**

In `lib/services/workflow/workflow-executor.ts`, add the import near the top:

```ts
import { checkTransactionTypeLimit } from '@/lib/services/transactions/transaction-type-limit-gate';
```

Then modify the code between the ownership check and the Case 1 branch (currently lines 1646-1658):

```ts
    // Verify source account ownership and status
    const ownershipError = await this.assertOwnsSourceAccount(context, transferRequest.fromAccount);
    if (ownershipError) {
      return ownershipError;
    }

    // Resolve the source account record for transaction-type limit enforcement.
    // (assertOwnsSourceAccount only validates ownership/status, it doesn't return the record.)
    const sourceAccountForLimits = await prisma.mobileUserAccount.findFirst({
      where: { accountNumber: transferRequest.fromAccount },
    });

    try {
      console.log(`[WorkflowExecutor] Executing transfer for step: ${step.id}, type: ${transferType}`);

      // Case 1: Internal Bank Transfers (FDH_BANK or SELF)
      if (transferType === TransferType.FDH_BANK || transferType === TransferType.SELF) {
        console.log(`[WorkflowExecutor] FDH-to-FDH/SELF: Direct T24 transfer`);

        if (sourceAccountForLimits) {
          const typeLimitCheck = await checkTransactionTypeLimit({
            accountNumber: transferRequest.fromAccount,
            categoryId: sourceAccountForLimits.categoryId,
            sourceAccountContext: sourceAccountForLimits.context,
            transferType,
            amount: new (require('@prisma/client').Prisma.Decimal)(this.parseAmountString(transferRequest.amount)),
          });
          if (!typeLimitCheck.valid) {
            return {
              success: false,
              error: `${typeLimitCheck.reason}${typeLimitCheck.limit ? ` (limit: ${typeLimitCheck.limit})` : ""}`,
              shouldProceed: false,
            };
          }
        }

        const result = await (await getActiveCoreService()).transferFunds(transferRequest);
```

(Leave the rest of the Case 1 branch — everything from `if (!result.success) {` onward — exactly as it already is.)

**Note on the `Prisma.Decimal` construction:** this file does not currently import `Prisma` from `@prisma/client` at the top (confirmed via the imports block). Rather than adding a new top-level import that could collide with existing names in this large file, use the inline `require('@prisma/client').Prisma.Decimal` shown above, OR — preferred if a quick check of the top of the file shows no naming conflict — add `Prisma` to the existing `import { ... } from '@prisma/client'` block and use `new Prisma.Decimal(...)` directly. Check for conflicts before choosing; either is acceptable, but prefer the clean top-level import if safe.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run __tests__/lib/services/workflow/workflow-executor.test.ts`
Expected: all tests PASS, including both new ones, with no regressions in the rest of the file.

- [ ] **Step 5: Commit**

```bash
git add lib/services/workflow/workflow-executor.ts __tests__/lib/services/workflow/workflow-executor.test.ts
git commit -m "feat: add baseline coverage and enforce transaction-type limit on workflow FDH_BANK/SELF transfers"
```

---

### Task 8: Call site 4 — `workflow-executor.ts` external-transfer mobile-banking-source branch

**Files:**
- Modify: `lib/services/workflow/workflow-executor.ts:1734-1786` (the non-wallet-source half of the external-transfer case, i.e. the `else` branch shown at lines 734-786 in the recon dump, which begins with `// Step 1: Hold funds`)
- Test: `__tests__/lib/services/workflow/workflow-executor.test.ts`

**Interfaces:**
- Consumes: `checkTransactionTypeLimit` from Task 4.

This is the mobile-banking-source half of the `EXTERNAL_BANK`/`EXTERNAL_WALLET` case (the `isWalletSource` branch is out of scope per the spec — wallet-context sources stay under `WalletTier`). This path also has zero existing test coverage.

- [ ] **Step 1: Write the failing tests**

Add to `__tests__/lib/services/workflow/workflow-executor.test.ts`:

```ts
describe("EXTERNAL_BANK transfer money-movement (mobile-banking source)", () => {
  function setupExternalBankStep() {
    vi.mocked(prisma.workflowExecution.findUnique).mockResolvedValue({
      id: "exec-2",
      workflowId: "wf-1",
      userId: "1",
      sessionId: "sess-2",
      status: "IN_PROGRESS",
      currentStepId: "step-2",
    } as any);

    vi.mocked(prisma.workflowStep.findUnique).mockResolvedValue({
      id: "step-2",
      workflowId: "wf-1",
      type: "POST_TRANSACTION",
      order: 1,
      config: {
        transferType: "EXTERNAL_BANK",
        parameterMapping: {
          fromAccountNumber: "{{ fromAccountNumber }}",
          toAccountNumber: "{{ toAccountNumber }}",
          amount: "{{ amount }}",
          currency: "{{ currency }}",
          bankCode: "{{ bankCode }}",
        },
      },
      isActive: true,
      executionMode: "SERVER_SYNC",
      triggerTiming: "AFTER_STEP",
    } as any);

    mockRedis.get.mockResolvedValue(JSON.stringify({
      fromAccountNumber: "10000448",
      toAccountNumber: "9999888877",
      amount: "500",
      currency: "MWK",
      bankCode: "NBS",
      userId: "1",
    }));

    vi.mocked(prisma.mobileUserAccount.findFirst).mockResolvedValue({
      id: 1,
      accountNumber: "10000448",
      mobileUserId: 1,
      context: "MOBILE_BANKING",
      categoryId: "1001",
      isActive: true,
      frozen: false,
      locked: false,
      blocked: false,
    } as any);

    vi.mocked(prisma.externalBank.findUnique).mockResolvedValue({ code: "NBS", name: "NBS Bank" } as any);
  }

  it("completes the external transfer and holds funds when checkTransactionTypeLimit allows it", async () => {
    setupExternalBankStep();
    vi.mocked(checkTransactionTypeLimit).mockResolvedValue({ valid: true });
    vi.mocked(FundReservationService.holdFunds).mockResolvedValue({
      success: true,
      transactionReference: "HOLD-1",
    } as any);
    vi.mocked(prisma.fdhTransaction.create).mockResolvedValue({ id: "tx-ext-1" } as any);

    const result = await workflowExecutor.executeStep("exec-2", "step-2", {}, "AFTER_STEP" as any);

    expect(result.success).toBe(true);
    expect(FundReservationService.holdFunds).toHaveBeenCalledTimes(1);
  });

  it("blocks the external transfer and never holds funds when checkTransactionTypeLimit rejects it", async () => {
    setupExternalBankStep();
    vi.mocked(checkTransactionTypeLimit).mockResolvedValue({
      valid: false,
      reason: "Transaction would exceed the EXTERNAL_BANK daily limit",
      limit: "1000",
    });

    const result = await workflowExecutor.executeStep("exec-2", "step-2", {}, "AFTER_STEP" as any);

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/EXTERNAL_BANK daily limit/);
    expect(FundReservationService.holdFunds).not.toHaveBeenCalled();
  });
});
```

This test file does not currently mock `@/lib/services/fund-reservation-service` or `@/lib/services/billers/fund-reservation` (that's only in the bill-transaction test file) — add these two mocks near the top of `workflow-executor.test.ts` alongside the existing mocks:

```ts
vi.mock("@/lib/services/fund-reservation-service", () => ({
  FundReservationService: {
    holdFunds: vi.fn(),
    releaseFunds: vi.fn(),
  },
}));
```

And import it: `import { FundReservationService } from "@/lib/services/fund-reservation-service";`

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run __tests__/lib/services/workflow/workflow-executor.test.ts -t "EXTERNAL_BANK transfer money-movement"`
Expected: FAIL — no gate check exists yet.

- [ ] **Step 3: Wire the check in**

In `lib/services/workflow/workflow-executor.ts`, inside the external-transfer case's `else` branch (the non-wallet-source half, currently starting with `// Step 1: Hold funds (debit user bank account -> general suspense account)`), insert the check right before the `FundReservationService.holdFunds` call:

```ts
          } else {
            // Step 1: Hold funds (debit user bank account -> general suspense account)
            const generalSuspense = await ConfigurationService.getOutboundSuspenseAccount();

            if (sourceAccountRecord) {
              const typeLimitCheck = await checkTransactionTypeLimit({
                accountNumber: transferRequest.fromAccount,
                categoryId: sourceAccountRecord.categoryId,
                sourceAccountContext: sourceAccountRecord.context,
                transferType,
                amount: new Prisma.Decimal(amount),
              });
              if (!typeLimitCheck.valid) {
                return {
                  success: false,
                  error: `${typeLimitCheck.reason}${typeLimitCheck.limit ? ` (limit: ${typeLimitCheck.limit})` : ""}`,
                  structuredError: {
                    title: 'Transfer Blocked',
                    message: typeLimitCheck.reason || 'Transaction limit exceeded',
                    code: 'TRANSACTION_TYPE_LIMIT_EXCEEDED',
                    type: 'POPUP',
                  },
                  shouldProceed: false,
                };
              }
            }

            console.log(`[WorkflowExecutor] Holding funds: ${amount} from ${transferRequest.fromAccount}`);
            const holdResult = await FundReservationService.holdFunds(
```

(`sourceAccountRecord` is already resolved earlier in this same case block per the recon dump — reuse it, don't add a second lookup. Leave everything else in this branch unchanged.)

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run __tests__/lib/services/workflow/workflow-executor.test.ts`
Expected: all tests PASS, no regressions.

- [ ] **Step 5: Commit**

```bash
git add lib/services/workflow/workflow-executor.ts __tests__/lib/services/workflow/workflow-executor.test.ts
git commit -m "feat: add baseline coverage and enforce transaction-type limit on workflow external transfers"
```

---

### Task 9: Call site 5 — `billers.ts` `billerPayment` resolver

**Files:**
- Modify: `lib/graphql/schema/resolvers/billers.ts:1000-1039`
- Test: `__tests__/lib/graphql/schema/resolvers/billers.test.ts` (new file — no test currently exists for this resolver, confirmed via recon)

**Interfaces:**
- Consumes: `checkTransactionTypeLimit` from Task 4.

- [ ] **Step 1: Write the failing test**

```ts
// __tests__/lib/graphql/schema/resolvers/billers.test.ts
// @vitest-environment node

import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    mobileUserAccount: {
      findFirst: vi.fn(),
    },
    fdhTransaction: {
      create: vi.fn(),
      update: vi.fn(),
    },
  },
}));

vi.mock("@/lib/services/core-banking", () => ({
  getActiveCoreService: vi.fn(),
}));

vi.mock("@/lib/services/billers/biller-cache-service", () => ({
  BillerCacheService: {
    getBySlug: vi.fn().mockResolvedValue({ name: "Test Biller", suspenseAccount: "BILLER-SUSPENSE" }),
  },
}));

vi.mock("@/lib/services/configuration-service", () => ({
  ConfigurationService: {
    getRegion: vi.fn().mockResolvedValue("malawi"),
    getWalletSuspenseAccount: vi.fn().mockResolvedValue("WALLET-SUSPENSE"),
  },
}));

vi.mock("@/lib/utils/reference-generator", () => ({
  generateTransactionReference: vi.fn().mockReturnValue("REF-BILLER-1"),
}));

vi.mock("@/lib/services/transactions/transaction-type-limit-gate", () => ({
  checkTransactionTypeLimit: vi.fn().mockResolvedValue({ valid: true }),
}));

import { prisma } from "@/lib/db/prisma";
import { getActiveCoreService } from "@/lib/services/core-banking";
import { checkTransactionTypeLimit } from "@/lib/services/transactions/transaction-type-limit-gate";
import { billersResolvers } from "@/lib/graphql/schema/resolvers/billers";

const sourceAccount = {
  id: 1,
  accountNumber: "10000448",
  mobileUserId: 42,
  context: "MOBILE_BANKING",
  categoryId: "1001",
  currency: "MWK",
};

beforeEach(() => {
  vi.clearAllMocks();
  (prisma.mobileUserAccount.findFirst as any).mockResolvedValue(sourceAccount);
  (prisma.fdhTransaction.create as any).mockImplementation(async (args: any) => ({ id: "tx-1", ...args.data }));
  vi.mocked(checkTransactionTypeLimit).mockResolvedValue({ valid: true });
});

describe("billerPayment resolver", () => {
  it("blocks the payment and never calls the core service when checkTransactionTypeLimit rejects it", async () => {
    vi.mocked(checkTransactionTypeLimit).mockResolvedValueOnce({
      valid: false,
      reason: "Transaction would exceed the BILLERS daily limit",
      limit: "1000",
    });
    const transferFunds = vi.fn();
    vi.mocked(getActiveCoreService).mockResolvedValue({ transferFunds } as any);

    const result = await billersResolvers.Mutation.billerPayment(
      undefined,
      { input: { billerType: "TEST_BILLER", accountNumber: "CUST-1", amount: "500", debitAccount: sourceAccount.accountNumber } },
      { userId: 42 } as any
    );

    expect(result.success).toBe(false);
    expect(result.message).toMatch(/BILLERS daily limit/);
    expect(transferFunds).not.toHaveBeenCalled();
  });

  it("proceeds to fund reservation when checkTransactionTypeLimit allows it", async () => {
    const transferFunds = vi.fn().mockResolvedValue({ success: true, coreReference: "T24-BILLER-1" });
    vi.mocked(getActiveCoreService).mockResolvedValue({ transferFunds } as any);

    await billersResolvers.Mutation.billerPayment(
      undefined,
      { input: { billerType: "TEST_BILLER", accountNumber: "CUST-1", amount: "500", debitAccount: sourceAccount.accountNumber } },
      { userId: 42 } as any
    );

    expect(transferFunds).toHaveBeenCalledTimes(1);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run __tests__/lib/graphql/schema/resolvers/billers.test.ts`
Expected: FAIL — no gate check exists yet, so the first test's `transferFunds` call happens and `result.success` is not `false` for that reason.

- [ ] **Step 3: Wire the check in**

In `lib/graphql/schema/resolvers/billers.ts`, add the import near the top (alongside the other service imports):

```ts
import { checkTransactionTypeLimit } from "@/lib/services/transactions/transaction-type-limit-gate";
```

Then modify the resolver, inserting the check right after the `sourceAccount` lookup/ownership check and before `const reference = generateTransactionReference();`:

```ts
        if (!sourceAccount) {
          throw new GraphQLError("Source account not found or unauthorized", {
            extensions: { code: "NOT_FOUND" },
          });
        }

        const typeLimitCheck = await checkTransactionTypeLimit({
          accountNumber: sourceAccount.accountNumber,
          categoryId: sourceAccount.categoryId,
          sourceAccountContext: sourceAccount.context,
          isBillerOrAirtime: true,
          amount,
        });
        if (!typeLimitCheck.valid) {
          return {
            success: false,
            message: `${typeLimitCheck.reason}${typeLimitCheck.limit ? ` (limit: ${typeLimitCheck.limit})` : ""}`,
            transactionId: null,
            reference: null,
            status: "FAILED",
          };
        }

        const reference = generateTransactionReference();
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run __tests__/lib/graphql/schema/resolvers/billers.test.ts`
Expected: both tests PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/graphql/schema/resolvers/billers.ts __tests__/lib/graphql/schema/resolvers/billers.test.ts
git commit -m "feat: enforce transaction-type limit on direct biller payments"
```

---

### Task 10: Call site 6 — `reserveBillerFunds` (shared by workflow airtime and direct-biller payment)

**Files:**
- Modify: `lib/services/billers/fund-reservation.ts`
- Test: `__tests__/lib/services/billers/fund-reservation.test.ts` (new file — check first whether one already exists; if not, create it)

**Interfaces:**
- Consumes: `checkTransactionTypeLimit` from Task 4.
- Produces: `ReserveFundsInput` gains two new optional fields: `categoryId?: string | null`, `sourceAccountContext?: MobileUserContext`. `ReserveFundsResult` gains: `blockedByLimit?: { reason: string; limit?: string }`.

This function is the single shared chokepoint for both `handleAirtimeTransaction` and `handleDirectBillerTransaction` in `workflow-executor.ts` (confirmed via recon — both call sites pass `sourceAccountNumber`, `amount`, `currency`, `description`, `suspenseAccount`). Adding the check here covers both callers at once, matching the plan's call-site-6 design.

- [ ] **Step 1: Write the failing tests**

```ts
// __tests__/lib/services/billers/fund-reservation.test.ts
// @vitest-environment node

import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    mobileUserAccount: {
      findFirst: vi.fn(),
    },
  },
}));

vi.mock("@/lib/services/fund-reservation-service", () => ({
  FundReservationService: {
    holdFunds: vi.fn(),
  },
}));

vi.mock("@/lib/services/wallet-transaction-service", () => ({
  walletTransactionService: {
    prepareWalletToBillerTransfer: vi.fn(),
  },
}));

vi.mock("@/lib/services/configuration-service", () => ({
  ConfigurationService: {
    getRegion: vi.fn().mockResolvedValue("malawi"),
    getOutboundSuspenseAccount: vi.fn().mockResolvedValue("OUTBOUND-SUSPENSE"),
  },
}));

vi.mock("@/lib/services/transactions/transaction-type-limit-gate", () => ({
  checkTransactionTypeLimit: vi.fn().mockResolvedValue({ valid: true }),
}));

import { prisma } from "@/lib/db/prisma";
import { FundReservationService } from "@/lib/services/fund-reservation-service";
import { checkTransactionTypeLimit } from "@/lib/services/transactions/transaction-type-limit-gate";
import { reserveBillerFunds } from "@/lib/services/billers/fund-reservation";

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(checkTransactionTypeLimit).mockResolvedValue({ valid: true });
});

describe("reserveBillerFunds", () => {
  it("blocks the reservation and never calls holdFunds when checkTransactionTypeLimit rejects it (mobile-banking source)", async () => {
    (prisma.mobileUserAccount.findFirst as any).mockResolvedValue({
      id: 1,
      accountNumber: "10000448",
      mobileUserId: 42,
      context: "MOBILE_BANKING",
      categoryId: "1001",
    });
    vi.mocked(checkTransactionTypeLimit).mockResolvedValueOnce({
      valid: false,
      reason: "Transaction would exceed the BILLERS daily limit",
      limit: "1000",
    });

    const result = await reserveBillerFunds({
      sourceAccountNumber: "10000448",
      amount: 500,
      suspenseAccount: "BILLER-SUSPENSE",
    });

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/BILLERS daily limit/);
    expect(FundReservationService.holdFunds).not.toHaveBeenCalled();
  });

  it("proceeds to holdFunds when checkTransactionTypeLimit allows it (mobile-banking source)", async () => {
    (prisma.mobileUserAccount.findFirst as any).mockResolvedValue({
      id: 1,
      accountNumber: "10000448",
      mobileUserId: 42,
      context: "MOBILE_BANKING",
      categoryId: "1001",
    });
    vi.mocked(FundReservationService.holdFunds).mockResolvedValue({
      success: true,
      transactionReference: "HOLD-1",
    } as any);

    const result = await reserveBillerFunds({
      sourceAccountNumber: "10000448",
      amount: 500,
      suspenseAccount: "BILLER-SUSPENSE",
    });

    expect(result.success).toBe(true);
    expect(FundReservationService.holdFunds).toHaveBeenCalledTimes(1);
  });

  it("does not run the transaction-type limit check for a wallet source (out of scope)", async () => {
    (prisma.mobileUserAccount.findFirst as any).mockResolvedValue({
      id: 2,
      accountNumber: "265888000000",
      mobileUserId: 42,
      context: "WALLET",
    });

    await reserveBillerFunds({
      sourceAccountNumber: "265888000000",
      amount: 500,
      suspenseAccount: "BILLER-SUSPENSE",
    });

    expect(checkTransactionTypeLimit).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run __tests__/lib/services/billers/fund-reservation.test.ts`
Expected: FAIL — no gate check exists yet in `reserveBillerFunds`.

- [ ] **Step 3: Wire the check in**

In `lib/services/billers/fund-reservation.ts`, add the import near the top:

```ts
import { checkTransactionTypeLimit } from "@/lib/services/transactions/transaction-type-limit-gate";
```

Then modify `reserveBillerFunds`, inserting the check right after `isWalletSource` is computed and before the `if (isWalletSource) {` branch:

```ts
    const isWalletSource = sourceAccountRecord?.context === "WALLET";

    if (!isWalletSource && sourceAccountRecord) {
      const typeLimitCheck = await checkTransactionTypeLimit({
        accountNumber: sourceAccountNumber,
        categoryId: sourceAccountRecord.categoryId,
        sourceAccountContext: sourceAccountRecord.context,
        isBillerOrAirtime: true,
        amount: new (require("@prisma/client").Prisma.Decimal)(amount),
      });
      if (!typeLimitCheck.valid) {
        return {
          success: false,
          error: `${typeLimitCheck.reason}${typeLimitCheck.limit ? ` (limit: ${typeLimitCheck.limit})` : ""}`,
          isWalletSource,
        };
      }
    }

    const region = await ConfigurationService.getRegion();
```

(Same inline-`require` note as Task 7 applies here — prefer adding `Prisma` to this file's top-level `@prisma/client` import if there's no naming conflict; check first.)

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run __tests__/lib/services/billers/fund-reservation.test.ts`
Expected: all 3 tests PASS.

- [ ] **Step 5: Also run the two workflow test files that exercise this function indirectly, to confirm no regression**

Run: `npx vitest run __tests__/lib/services/workflow/workflow-executor-bill-transaction.test.ts __tests__/lib/services/workflow/workflow-executor.test.ts`
Expected: all PASS (these files mock `reserveBillerFunds` itself, so they're unaffected by its internals, but this confirms nothing else broke).

- [ ] **Step 6: Commit**

```bash
git add lib/services/billers/fund-reservation.ts __tests__/lib/services/billers/fund-reservation.test.ts
git commit -m "feat: enforce transaction-type limit on biller/airtime fund reservation"
```

---

### Task 11: Approval type, config, and dispatcher registration

**Files:**
- Modify: `lib/approval/types.ts`
- Modify: `lib/approval/config.ts`
- Modify: `lib/approval/dispatcher.ts`

**Interfaces:**
- Produces: `ApprovalRequestType.TRANSACTION_TYPE_LIMIT_UPDATE`, a matching `DEFAULT_CONFIGS` entry, and a registered dispatcher that performs the batch upsert.

- [ ] **Step 1: Add the enum value**

In `lib/approval/types.ts`, add alongside the existing `ACCOUNT_CATEGORY_*` entries (lines 89-91):

```ts
  ACCOUNT_CATEGORY_CREATE = "ACCOUNT_CATEGORY_CREATE",
  ACCOUNT_CATEGORY_UPDATE = "ACCOUNT_CATEGORY_UPDATE",
  ACCOUNT_CATEGORY_DELETE = "ACCOUNT_CATEGORY_DELETE",
  TRANSACTION_TYPE_LIMIT_UPDATE = "TRANSACTION_TYPE_LIMIT_UPDATE",
```

- [ ] **Step 2: Add the default config**

In `lib/approval/config.ts`, add alongside the existing `ACCOUNT_CATEGORY_*` entries (lines 95-97):

```ts
  [ApprovalRequestType.ACCOUNT_CATEGORY_CREATE]: { type: ApprovalRequestType.ACCOUNT_CATEGORY_CREATE, requiredLevels: 2, expiryHours: 12, isActive: true },
  [ApprovalRequestType.ACCOUNT_CATEGORY_UPDATE]: { type: ApprovalRequestType.ACCOUNT_CATEGORY_UPDATE, requiredLevels: 2, expiryHours: 12, isActive: true },
  [ApprovalRequestType.ACCOUNT_CATEGORY_DELETE]: { type: ApprovalRequestType.ACCOUNT_CATEGORY_DELETE, requiredLevels: 2, expiryHours: 12, isActive: true },
  [ApprovalRequestType.TRANSACTION_TYPE_LIMIT_UPDATE]: { type: ApprovalRequestType.TRANSACTION_TYPE_LIMIT_UPDATE, requiredLevels: 2, expiryHours: 12, isActive: true },
```

- [ ] **Step 3: Register the dispatcher**

In `lib/approval/dispatcher.ts`, add alongside the existing account-category dispatchers (near lines 924-975):

```ts
registerDispatcher(ApprovalRequestType.TRANSACTION_TYPE_LIMIT_UPDATE, async (payload) => {
  const { input } = payload as {
    input: {
      entries: Array<{
        categoryId: string;
        transactionType: string;
        maxTransactionAmount?: number;
        dailyLimit?: number;
        weeklyLimit?: number;
        monthlyLimit?: number;
      }>;
    };
  };

  return Promise.all(
    input.entries.map((entry) =>
      prisma.transactionTypeLimit.upsert({
        where: {
          categoryId_transactionType: {
            categoryId: entry.categoryId,
            transactionType: entry.transactionType as any,
          },
        },
        create: {
          categoryId: entry.categoryId,
          transactionType: entry.transactionType as any,
          maxTransactionAmount: entry.maxTransactionAmount ?? 0,
          dailyLimit: entry.dailyLimit ?? 0,
          weeklyLimit: entry.weeklyLimit ?? 0,
          monthlyLimit: entry.monthlyLimit ?? 0,
        },
        update: {
          ...(entry.maxTransactionAmount !== undefined ? { maxTransactionAmount: entry.maxTransactionAmount } : {}),
          ...(entry.dailyLimit !== undefined ? { dailyLimit: entry.dailyLimit } : {}),
          ...(entry.weeklyLimit !== undefined ? { weeklyLimit: entry.weeklyLimit } : {}),
          ...(entry.monthlyLimit !== undefined ? { monthlyLimit: entry.monthlyLimit } : {}),
        },
      })
    )
  );
});
```

- [ ] **Step 4: Run the existing approval test suite to confirm nothing broke**

Run: `npx vitest run __tests__/lib/approval/`
Expected: all existing tests PASS (this is purely additive).

- [ ] **Step 5: Commit**

```bash
git add lib/approval/types.ts lib/approval/config.ts lib/approval/dispatcher.ts
git commit -m "feat: register TRANSACTION_TYPE_LIMIT_UPDATE approval type and dispatcher"
```

---

### Task 12: GraphQL schema and resolver (TDD)

**Files:**
- Create: `lib/graphql/schema/resolvers/transactionTypeLimit.ts`
- Test: `__tests__/lib/graphql/schema/resolvers/transactionTypeLimit.test.ts`
- Modify: `lib/graphql/schema/typeDefs/mobileUser.ts` (add type/inputs/query/mutation, mirroring the `AccountCategory` sections)
- Modify: wherever resolver maps are combined into the final schema (search for where `accountCategoryResolvers` is merged in — mirror that same registration for `transactionTypeLimitResolvers`)

**Interfaces:**
- Produces: GraphQL `Query.transactionTypeLimits`, `Mutation.updateTransactionTypeLimits`.

- [ ] **Step 1: Add typeDefs**

In `lib/graphql/schema/typeDefs/mobileUser.ts`, add near the existing `AccountCategory` type (after line 42):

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
```

Add near the existing `CreateAccountCategoryInput`/`UpdateAccountCategoryInput` (after line 559):

```graphql
  input TransactionTypeLimitEntryInput {
    categoryId: String!
    transactionType: LimitTransactionType!
    maxTransactionAmount: Float
    dailyLimit: Float
    weeklyLimit: Float
    monthlyLimit: Float
  }

  input UpdateTransactionTypeLimitsInput {
    entries: [TransactionTypeLimitEntryInput!]!
  }

  type UpdateTransactionTypeLimitsResult {
    success: Boolean!
    limits: [TransactionTypeLimit!]!
  }
```

Add near the existing `accountCategories`/`accountCategory` queries (after line 693):

```graphql
      transactionTypeLimits: [TransactionTypeLimit!]! @auth(type: ADMIN)
```

Add near the existing `createAccountCategory`/etc. mutations (after line 733/1347):

```graphql
      updateTransactionTypeLimits(input: UpdateTransactionTypeLimitsInput!): UpdateTransactionTypeLimitsResult! @auth(type: ADMIN)
```

- [ ] **Step 2: Write the failing resolver tests**

```ts
// __tests__/lib/graphql/schema/resolvers/transactionTypeLimit.test.ts
// @vitest-environment node

import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    accountCategory: {
      findMany: vi.fn(),
    },
    transactionTypeLimit: {
      findMany: vi.fn(),
      upsert: vi.fn(),
    },
  },
}));

vi.mock("@/lib/approval/server-guard", () => ({
  checkApprovalRequired: vi.fn().mockResolvedValue({ approvalRequired: false }),
}));

import { prisma } from "@/lib/db/prisma";
import { checkApprovalRequired } from "@/lib/approval/server-guard";
import { transactionTypeLimitResolvers } from "@/lib/graphql/schema/resolvers/transactionTypeLimit";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("transactionTypeLimits query", () => {
  it("returns the full matrix, filling zeros for categories/types with no configured row", async () => {
    (prisma.accountCategory.findMany as any).mockResolvedValue([{ category: "1001" }]);
    (prisma.transactionTypeLimit.findMany as any).mockResolvedValue([]);

    const result = await transactionTypeLimitResolvers.Query.transactionTypeLimits();

    expect(result).toHaveLength(6); // 1 category x 6 LimitTransactionType values
    expect(result.every((r: any) => r.dailyLimit === 0)).toBe(true);
  });

  it("fills in a configured row where one exists", async () => {
    (prisma.accountCategory.findMany as any).mockResolvedValue([{ category: "1001" }]);
    (prisma.transactionTypeLimit.findMany as any).mockResolvedValue([
      { id: "row-1", categoryId: "1001", transactionType: "FDH_BANK", maxTransactionAmount: 5000, dailyLimit: 1000, weeklyLimit: 0, monthlyLimit: 0 },
    ]);

    const result = await transactionTypeLimitResolvers.Query.transactionTypeLimits();
    const fdhBankRow = result.find((r: any) => r.transactionType === "FDH_BANK");

    expect(fdhBankRow.dailyLimit).toBe(1000);
  });
});

describe("updateTransactionTypeLimits mutation", () => {
  it("throws APPROVAL_REQUIRED and does not upsert when approval is required", async () => {
    (checkApprovalRequired as any).mockResolvedValue({
      approvalRequired: true,
      message: "Approval required",
      approvalRequest: { _id: "req-1" },
    });

    await expect(
      transactionTypeLimitResolvers.Mutation.updateTransactionTypeLimits(
        undefined,
        { input: { entries: [{ categoryId: "1001", transactionType: "FDH_BANK", dailyLimit: 1000 }] } },
        { adminUserId: 1, adminUser: { name: "Admin", email: "admin@test.com" } } as any
      )
    ).rejects.toThrow("Approval required");

    expect(prisma.transactionTypeLimit.upsert).not.toHaveBeenCalled();
  });

  it("upserts every entry when approval is not required", async () => {
    (prisma.transactionTypeLimit.upsert as any).mockResolvedValue({
      id: "row-1",
      categoryId: "1001",
      transactionType: "FDH_BANK",
      maxTransactionAmount: 0,
      dailyLimit: 1000,
      weeklyLimit: 0,
      monthlyLimit: 0,
    });

    const result = await transactionTypeLimitResolvers.Mutation.updateTransactionTypeLimits(
      undefined,
      { input: { entries: [{ categoryId: "1001", transactionType: "FDH_BANK", dailyLimit: 1000 }] } },
      { adminUserId: 1, adminUser: { name: "Admin", email: "admin@test.com" } } as any
    );

    expect(result.success).toBe(true);
    expect(prisma.transactionTypeLimit.upsert).toHaveBeenCalledTimes(1);
  });
});
```

- [ ] **Step 3: Run tests to verify they fail**

Run: `npx vitest run __tests__/lib/graphql/schema/resolvers/transactionTypeLimit.test.ts`
Expected: FAIL — `Cannot find module '@/lib/graphql/schema/resolvers/transactionTypeLimit'`

- [ ] **Step 4: Write the resolver**

```ts
// lib/graphql/schema/resolvers/transactionTypeLimit.ts
import { GraphQLError } from "graphql";
import { prisma } from "@/lib/db/prisma";
import type { GraphQLContext } from "@/lib/graphql/context";
import { ApprovalRequestType } from "@/lib/approval/types";
import { checkApprovalRequired } from "@/lib/approval/server-guard";

const ALL_LIMIT_TRANSACTION_TYPES = ["FDH_BANK", "EXTERNAL_BANK", "FDH_WALLET", "EXTERNAL_WALLET", "SELF", "BILLERS"] as const;

async function guardTransactionTypeLimitAction(
  payload: unknown,
  context: GraphQLContext
): Promise<void> {
  const approvalCheck = await checkApprovalRequired(
    ApprovalRequestType.TRANSACTION_TYPE_LIMIT_UPDATE,
    payload,
    context.adminUserId!.toString(),
    context.adminUser?.name ?? null,
    context.adminUser?.email ?? "",
    "TransactionTypeLimit"
  );

  if (approvalCheck.approvalRequired) {
    throw new GraphQLError(approvalCheck.message!, {
      extensions: {
        code: "APPROVAL_REQUIRED",
        requestId: approvalCheck.approvalRequest._id.toString(),
      },
    });
  }
}

export const transactionTypeLimitResolvers = {
  Query: {
    transactionTypeLimits: async () => {
      const categories = await prisma.accountCategory.findMany({ orderBy: { category: "asc" } });
      const existing = await prisma.transactionTypeLimit.findMany();
      const existingMap = new Map(existing.map((e: any) => [`${e.categoryId}:${e.transactionType}`, e]));

      const matrix: any[] = [];
      for (const category of categories) {
        for (const transactionType of ALL_LIMIT_TRANSACTION_TYPES) {
          const key = `${category.category}:${transactionType}`;
          const row = existingMap.get(key);
          matrix.push({
            id: row?.id ?? key,
            categoryId: category.category,
            transactionType,
            maxTransactionAmount: row ? Number(row.maxTransactionAmount) : 0,
            dailyLimit: row ? Number(row.dailyLimit) : 0,
            weeklyLimit: row ? Number(row.weeklyLimit) : 0,
            monthlyLimit: row ? Number(row.monthlyLimit) : 0,
          });
        }
      }
      return matrix;
    },
  },
  Mutation: {
    updateTransactionTypeLimits: async (
      _: unknown,
      {
        input,
      }: {
        input: {
          entries: Array<{
            categoryId: string;
            transactionType: string;
            maxTransactionAmount?: number;
            dailyLimit?: number;
            weeklyLimit?: number;
            monthlyLimit?: number;
          }>;
        };
      },
      context: GraphQLContext
    ) => {
      await guardTransactionTypeLimitAction({ input }, context);

      const results = await Promise.all(
        input.entries.map((entry) =>
          prisma.transactionTypeLimit.upsert({
            where: {
              categoryId_transactionType: {
                categoryId: entry.categoryId,
                transactionType: entry.transactionType as any,
              },
            },
            create: {
              categoryId: entry.categoryId,
              transactionType: entry.transactionType as any,
              maxTransactionAmount: entry.maxTransactionAmount ?? 0,
              dailyLimit: entry.dailyLimit ?? 0,
              weeklyLimit: entry.weeklyLimit ?? 0,
              monthlyLimit: entry.monthlyLimit ?? 0,
            },
            update: {
              ...(entry.maxTransactionAmount !== undefined ? { maxTransactionAmount: entry.maxTransactionAmount } : {}),
              ...(entry.dailyLimit !== undefined ? { dailyLimit: entry.dailyLimit } : {}),
              ...(entry.weeklyLimit !== undefined ? { weeklyLimit: entry.weeklyLimit } : {}),
              ...(entry.monthlyLimit !== undefined ? { monthlyLimit: entry.monthlyLimit } : {}),
            },
          })
        )
      );

      return {
        success: true,
        limits: results.map((r: any) => ({
          ...r,
          maxTransactionAmount: Number(r.maxTransactionAmount),
          dailyLimit: Number(r.dailyLimit),
          weeklyLimit: Number(r.weeklyLimit),
          monthlyLimit: Number(r.monthlyLimit),
        })),
      };
    },
  },
};
```

- [ ] **Step 5: Register the resolver in the combined resolver map**

Find where `accountCategoryResolvers` is imported and merged into the schema's combined resolvers object (grep for `accountCategoryResolvers` outside of `accountCategory.ts` itself to find this file — likely `lib/graphql/schema/resolvers/index.ts` or similar). Add `transactionTypeLimitResolvers` alongside it, following the exact same merge pattern (spreading `Query`/`Mutation` keys together).

- [ ] **Step 6: Run tests to verify they pass**

Run: `npx vitest run __tests__/lib/graphql/schema/resolvers/transactionTypeLimit.test.ts`
Expected: all 4 tests PASS.

- [ ] **Step 7: Run the full GraphQL schema validation**

Run: `npx vitest run __tests__/lib/graphql/plugins/`
Expected: PASS — confirms the new typeDefs don't break `validateAuthDirectives()` (every field has an explicit `@auth` directive, which was added in Step 1).

- [ ] **Step 8: Commit**

```bash
git add lib/graphql/schema/resolvers/transactionTypeLimit.ts __tests__/lib/graphql/schema/resolvers/transactionTypeLimit.test.ts lib/graphql/schema/typeDefs/mobileUser.ts lib/graphql/schema/resolvers/index.ts
git commit -m "feat: add transactionTypeLimits query and updateTransactionTypeLimits mutation"
```

---

### Task 13: Admin UI — matrix page

**Files:**
- Create: `app/(dashboard)/mobile-banking/transaction-type-limits/page.tsx`

**Interfaces:**
- Consumes: `useApprovalMutation` from `@/hooks/use-approval-mutation`; `useQuery`/`gql` from `@apollo/client`; the GraphQL operations from Task 12.

- [ ] **Step 1: Write the page**

```tsx
// app/(dashboard)/mobile-banking/transaction-type-limits/page.tsx
"use client";
export const dynamic = "force-dynamic";

import { useQuery, gql } from "@apollo/client";
import { useState, useMemo } from "react";
import { useI18n } from "@/components/providers/i18n-provider";
import { TablePageCard } from "@/components/ui/table-page-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useApprovalMutation } from "@/hooks/use-approval-mutation";

const GET_TRANSACTION_TYPE_LIMITS = gql`
  query GetTransactionTypeLimits {
    transactionTypeLimits {
      id
      categoryId
      transactionType
      maxTransactionAmount
      dailyLimit
      weeklyLimit
      monthlyLimit
    }
  }
`;

const UPDATE_TRANSACTION_TYPE_LIMITS = gql`
  mutation UpdateTransactionTypeLimits($input: UpdateTransactionTypeLimitsInput!) {
    updateTransactionTypeLimits(input: $input) {
      success
      limits {
        id
        categoryId
        transactionType
        maxTransactionAmount
        dailyLimit
        weeklyLimit
        monthlyLimit
      }
    }
  }
`;

const LIMIT_TRANSACTION_TYPES = ["FDH_BANK", "EXTERNAL_BANK", "FDH_WALLET", "EXTERNAL_WALLET", "SELF", "BILLERS"] as const;
const LIMIT_FIELDS = ["maxTransactionAmount", "dailyLimit", "weeklyLimit", "monthlyLimit"] as const;

interface TransactionTypeLimitRow {
  id: string;
  categoryId: string;
  transactionType: string;
  maxTransactionAmount: number;
  dailyLimit: number;
  weeklyLimit: number;
  monthlyLimit: number;
}

export default function TransactionTypeLimitsPage() {
  const { translate } = useI18n();
  const { data, loading, error, refetch } = useQuery(GET_TRANSACTION_TYPE_LIMITS);
  const [edits, setEdits] = useState<Record<string, Partial<TransactionTypeLimitRow>>>({});

  const [updateLimits, { loading: saving }] = useApprovalMutation(UPDATE_TRANSACTION_TYPE_LIMITS, {
    checkSuccess: (d) => !!d?.updateTransactionTypeLimits?.success,
    successMessage: "common.messages.updatedSuccessfully",
    onSuccess: () => {
      setEdits({});
      refetch();
    },
    onApprovalRequired: () => {
      setEdits({});
    },
  });

  const rows: TransactionTypeLimitRow[] = data?.transactionTypeLimits ?? [];

  const categories = useMemo(() => {
    const seen = new Set<string>();
    return rows.filter((r) => {
      if (seen.has(r.categoryId)) return false;
      seen.add(r.categoryId);
      return true;
    }).map((r) => r.categoryId);
  }, [rows]);

  const rowFor = (categoryId: string, transactionType: string) =>
    rows.find((r) => r.categoryId === categoryId && r.transactionType === transactionType);

  const editKey = (categoryId: string, transactionType: string, field: string) => `${categoryId}:${transactionType}:${field}`;

  const handleFieldChange = (categoryId: string, transactionType: string, field: string, value: string) => {
    setEdits((prev) => ({
      ...prev,
      [editKey(categoryId, transactionType, field)]: {
        ...prev[editKey(categoryId, transactionType, field)],
        [field]: parseFloat(value) || 0,
      },
    }));
  };

  const getValue = (categoryId: string, transactionType: string, field: keyof TransactionTypeLimitRow) => {
    const key = editKey(categoryId, transactionType, field as string);
    if (edits[key] && field in edits[key]!) {
      return (edits[key] as any)[field];
    }
    const row = rowFor(categoryId, transactionType);
    return row ? row[field] : 0;
  };

  const handleSave = () => {
    const changedPairs = new Set<string>();
    Object.keys(edits).forEach((key) => {
      const [categoryId, transactionType] = key.split(":");
      changedPairs.add(`${categoryId}:${transactionType}`);
    });

    const entries = Array.from(changedPairs).map((pair) => {
      const [categoryId, transactionType] = pair.split(":");
      return {
        categoryId,
        transactionType,
        maxTransactionAmount: getValue(categoryId, transactionType, "maxTransactionAmount"),
        dailyLimit: getValue(categoryId, transactionType, "dailyLimit"),
        weeklyLimit: getValue(categoryId, transactionType, "weeklyLimit"),
        monthlyLimit: getValue(categoryId, transactionType, "monthlyLimit"),
      };
    });

    updateLimits({ variables: { input: { entries } } });
  };

  return (
    <TablePageCard
      title={
        <div>
          <div>{translate("transactionTypeLimits.title")}</div>
          <p className="mt-1 text-sm text-muted-foreground font-normal">
            {translate("transactionTypeLimits.subtitle")}
          </p>
        </div>
      }
      controls={
        <>
          <Button variant="outline" size="sm" onClick={() => refetch()}>Refresh</Button>
          <Button size="sm" onClick={handleSave} disabled={saving || Object.keys(edits).length === 0}>
            {saving ? "Saving..." : "Save changes"}
          </Button>
        </>
      }
      error={error?.message}
    >
      <div className="overflow-x-auto">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr>
              <th rowSpan={2} className="border p-2 text-left align-bottom">Category</th>
              {LIMIT_TRANSACTION_TYPES.map((type) => (
                <th key={type} colSpan={LIMIT_FIELDS.length} className="border p-2 text-center">{type}</th>
              ))}
            </tr>
            <tr>
              {LIMIT_TRANSACTION_TYPES.map((type) =>
                LIMIT_FIELDS.map((field) => (
                  <th key={`${type}-${field}`} className="border p-1 text-center font-normal text-xs">
                    {field}
                  </th>
                ))
              )}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={1 + LIMIT_TRANSACTION_TYPES.length * LIMIT_FIELDS.length} className="p-4 text-center">Loading...</td></tr>
            ) : (
              categories.map((categoryId) => (
                <tr key={categoryId}>
                  <td className="border p-2 font-medium">{categoryId}</td>
                  {LIMIT_TRANSACTION_TYPES.map((type) =>
                    LIMIT_FIELDS.map((field) => (
                      <td key={`${categoryId}-${type}-${field}`} className="border p-1">
                        <Input
                          type="number"
                          className="w-24 text-right"
                          value={getValue(categoryId, type, field as keyof TransactionTypeLimitRow)}
                          onChange={(e) => handleFieldChange(categoryId, type, field, e.target.value)}
                        />
                      </td>
                    ))
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </TablePageCard>
  );
}
```

- [ ] **Step 2: Add i18n keys**

Add to `lib/i18n/dictionaries/en/*.ts` wherever the page-specific (non-sidebar) dictionary keys live for other admin pages (check how `accountCategories.title`/`accountCategories.subtitle` — referenced in the account-categories page — are defined, and add `transactionTypeLimits.title`/`transactionTypeLimits.subtitle` the same way):

```ts
transactionTypeLimits: {
  title: "Transaction Type Limits",
  subtitle: "Configure daily/weekly/monthly/max-per-transaction limits per account category and transaction type",
},
```

- [ ] **Step 3: Start the dev server and manually verify the page renders**

Run: `npm run dev`
Navigate to `/mobile-banking/transaction-type-limits` as an admin user.
Expected: the grid renders with one row per `AccountCategory`, all cells editable, "Save changes" disabled until an edit is made.

- [ ] **Step 4: Commit**

```bash
git add "app/(dashboard)/mobile-banking/transaction-type-limits/page.tsx" lib/i18n/dictionaries/en/
git commit -m "feat: add transaction type limits admin matrix page"
```

---

### Task 14: Navigation entry

**Files:**
- Modify: `lib/navigation/admin-sidebar-nav.ts`
- Modify: `lib/i18n/dictionaries/en/sidebar.ts`

**Interfaces:**
- Consumes: `SidebarLinkItem` type already defined in `admin-sidebar-nav.ts`.

- [ ] **Step 1: Add the icon import**

In `lib/navigation/admin-sidebar-nav.ts`, add `SlidersHorizontal` to the existing `lucide-react` import block (alongside `Tag`, `Wallet`, etc.):

```ts
import {
  Activity,
  ArrowLeftRight,
  Banknote,
  ClipboardList,
  Clock,
  Database,
  FileText,
  Globe,
  Image as ImageIcon,
  Key,
  Landmark,
  Layers,
  LayoutDashboard,
  HelpCircle,
  MapPin,
  MessageCircle,
  Receipt,
  Save,
  ScrollText,
  Settings,
  Shield,
  ShieldAlert,
  SlidersHorizontal,
  Smartphone,
  Store,
  Tag,
  UserCog,
  UserPlus,
  Users,
  Wallet,
  Wifi,
  Wrench,
  Workflow,
  FileCheck,
  BarChart3,
  type LucideIcon,
} from "lucide-react";
```

- [ ] **Step 2: Add the sidebar entry**

In the `mobileBanking` section's `items` array, add a new entry right after the existing "Account Categories" entry:

```ts
        {
          kind: "link",
          href: "/mobile-banking/account-categories",
          icon: Tag,
          labelKey: "sidebar.accountCategories",
          permission: { resource: "system_config", action: "read" },
        },
        {
          kind: "link",
          href: "/mobile-banking/transaction-type-limits",
          icon: SlidersHorizontal,
          labelKey: "sidebar.transactionTypeLimits",
          permission: { resource: "system_config", action: "read" },
        },
```

- [ ] **Step 3: Add the sidebar label**

In `lib/i18n/dictionaries/en/sidebar.ts`, add right after the existing `accountCategories` key:

```ts
    accountCategories: "Account Categories",
    transactionTypeLimits: "Transaction Type Limits",
```

- [ ] **Step 4: Manually verify the nav entry appears**

With the dev server running (from Task 13), confirm "Transaction Type Limits" appears in the sidebar under "Mobile Banking", right after "Account Categories", and clicking it navigates to the new page.

- [ ] **Step 5: Commit**

```bash
git add lib/navigation/admin-sidebar-nav.ts lib/i18n/dictionaries/en/sidebar.ts
git commit -m "feat: add Transaction Type Limits to the Mobile Banking sidebar section"
```

---

## Self-Review Notes

**Spec coverage:** Section 3 (data model) → Task 1. Section 4 (classification) → Task 3. Section 5 (gate) → Task 4. Section 6 (call sites) → Tasks 5-10. Section 7 (admin config) → Tasks 11-14. Section 8 (breach behavior) → built into Task 4's `valid: false` result shape, surfaced at each call site in Tasks 5-10. Section 9 (testing strategy, including the previously-uncovered workflow paths) → Tasks 7, 8, 10 explicitly add baseline + limit tests together. Section 10 (out of scope) → no tasks touch `WalletTier`, `AccountCategory`, or add a `minTransactionAmount` field, consistent with staying out of scope.

**Type consistency:** `checkTransactionTypeLimit`'s parameter names (`accountNumber`, `categoryId`, `sourceAccountContext`, `transferType`, `isBillerOrAirtime`, `amount`) are identical across Tasks 4-10 everywhere it's called. `LimitField` enum values match the actual Prisma model field names (`maxTransactionAmount`, `dailyLimit`, `weeklyLimit`, `monthlyLimit`) so they can be used directly for display without translation. `LimitTransactionType` enum values are identical between the Prisma schema (Task 1), the GraphQL schema (Task 12), and the TS classifier (Task 3).

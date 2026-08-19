# Beneficiary Lookup Verification — Backend Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make `createBeneficiary`/`updateBeneficiary` perform account-existence verification themselves (for every type that has a lookup available) and require an explicit, cryptographically-bound client confirmation before saving, instead of trusting the client to have called a separate validate step first.

**Architecture:** Two new standalone service modules (`beneficiary-confirmation-token.ts`, `beneficiary-lookup.ts`), each independently unit-testable with mocked dependencies. `createBeneficiary`/`updateBeneficiary` in `lib/graphql/schema/resolvers/beneficiary.ts` call the lookup module after existing validation and, absent a valid token, throw a structured `CONFIRMATION_REQUIRED` GraphQL error instead of saving. `availableBillers` in `lib/graphql/schema/resolvers/billers.ts` gains a derived `supportsAccountLookup` field mobile uses to know which billers this applies to.

**Tech Stack:** Next.js/GraphQL/Prisma, `jsonwebtoken` (already a dependency, used in `lib/auth/jwt.ts`), Vitest (`vi.mock`, `@vitest-environment node` — see `__tests__/lib/graphql/schema/resolvers/billers.test.ts` for the established resolver-test pattern).

## Global Constraints

- Design spec: `docs/superpowers/specs/2026-08-07-beneficiary-lookup-verification-design.md` (commit `3e9b211c`) — every task below implements a specific section of it; read it once before starting if anything here is ambiguous.
- `EXTERNAL_BANK`/`EXTERNAL_WALLET` get no lookup — `resolveBeneficiaryLookup` must return `null` for them (see spec's Known Gaps).
- Confirmation token expiry: 10 minutes (`expiresIn: "10m"`).
- `supportsAccountLookup` must come from a live `BillerEndpoint` query (`endpointType: "LOOKUP"`, `isActive: true`) — never a stored/config flag.
- Run `npx tsc -p tsconfig.json --noEmit 2>&1 | grep <changed-file>` after every task to confirm no new type errors (this repo's `tsc` run is slow — always scope the grep to just-touched files, per this session's established practice).

---

## Task 1: Confirmation token module

**Files:**
- Create: `lib/services/beneficiary-confirmation-token.ts`
- Test: `__tests__/lib/services/beneficiary-confirmation-token.test.ts`

**Interfaces:**
- Produces: `signConfirmationToken(payload: { userId: number; beneficiaryType: string; accountNumber: string; lookedUpName: string | null }): string` and `verifyConfirmationToken(token: string, expected: { userId: number; beneficiaryType: string; accountNumber: string }): { lookedUpName: string | null } | null` — both consumed by Task 4 and Task 5.

- [ ] **Step 1: Write the failing tests**

```ts
// __tests__/lib/services/beneficiary-confirmation-token.test.ts
// @vitest-environment node

import { describe, it, expect } from "vitest";
import {
  signConfirmationToken,
  verifyConfirmationToken,
} from "@/lib/services/beneficiary-confirmation-token";

const basePayload = {
  userId: 42,
  beneficiaryType: "LWB_POSTPAID",
  accountNumber: "1234567",
  lookedUpName: "Jane Banda",
};

describe("beneficiary confirmation token", () => {
  it("round-trips: a token signed for a payload verifies against the same expected fields", () => {
    const token = signConfirmationToken(basePayload);
    const result = verifyConfirmationToken(token, {
      userId: basePayload.userId,
      beneficiaryType: basePayload.beneficiaryType,
      accountNumber: basePayload.accountNumber,
    });
    expect(result).toEqual({ lookedUpName: basePayload.lookedUpName });
  });

  it("returns null when accountNumber does not match", () => {
    const token = signConfirmationToken(basePayload);
    const result = verifyConfirmationToken(token, {
      userId: basePayload.userId,
      beneficiaryType: basePayload.beneficiaryType,
      accountNumber: "9999999",
    });
    expect(result).toBeNull();
  });

  it("returns null when userId does not match", () => {
    const token = signConfirmationToken(basePayload);
    const result = verifyConfirmationToken(token, {
      userId: 99,
      beneficiaryType: basePayload.beneficiaryType,
      accountNumber: basePayload.accountNumber,
    });
    expect(result).toBeNull();
  });

  it("returns null when beneficiaryType does not match", () => {
    const token = signConfirmationToken(basePayload);
    const result = verifyConfirmationToken(token, {
      userId: basePayload.userId,
      beneficiaryType: "BWB_POSTPAID",
      accountNumber: basePayload.accountNumber,
    });
    expect(result).toBeNull();
  });

  it("returns null for a malformed/garbage token", () => {
    const result = verifyConfirmationToken("not-a-real-token", {
      userId: basePayload.userId,
      beneficiaryType: basePayload.beneficiaryType,
      accountNumber: basePayload.accountNumber,
    });
    expect(result).toBeNull();
  });

  it("preserves a null lookedUpName through sign/verify", () => {
    const token = signConfirmationToken({ ...basePayload, lookedUpName: null });
    const result = verifyConfirmationToken(token, {
      userId: basePayload.userId,
      beneficiaryType: basePayload.beneficiaryType,
      accountNumber: basePayload.accountNumber,
    });
    expect(result).toEqual({ lookedUpName: null });
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run __tests__/lib/services/beneficiary-confirmation-token.test.ts`
Expected: FAIL — `Cannot find module '@/lib/services/beneficiary-confirmation-token'`

- [ ] **Step 3: Write the implementation**

```ts
// lib/services/beneficiary-confirmation-token.ts
import jwt from "jsonwebtoken";

const JWT_SECRET = process.env.JWT_SECRET || "your-secret-key-change-in-production";
const CONFIRMATION_PURPOSE = "beneficiary_confirmation";

interface ConfirmationTokenPayload {
  purpose: typeof CONFIRMATION_PURPOSE;
  userId: number;
  beneficiaryType: string;
  accountNumber: string;
  lookedUpName: string | null;
}

export function signConfirmationToken(payload: {
  userId: number;
  beneficiaryType: string;
  accountNumber: string;
  lookedUpName: string | null;
}): string {
  // @ts-ignore - TypeScript overload issue with jwt.sign, same as lib/auth/jwt.ts
  return jwt.sign(
    { purpose: CONFIRMATION_PURPOSE, ...payload },
    JWT_SECRET,
    { expiresIn: "10m" }
  );
}

export function verifyConfirmationToken(
  token: string,
  expected: { userId: number; beneficiaryType: string; accountNumber: string }
): { lookedUpName: string | null } | null {
  try {
    // @ts-ignore - TypeScript overload issue with jwt.verify, same as lib/auth/jwt.ts
    const decoded = jwt.verify(token, JWT_SECRET) as ConfirmationTokenPayload;
    if (
      decoded.purpose !== CONFIRMATION_PURPOSE ||
      decoded.userId !== expected.userId ||
      decoded.beneficiaryType !== expected.beneficiaryType ||
      decoded.accountNumber !== expected.accountNumber
    ) {
      return null;
    }
    return { lookedUpName: decoded.lookedUpName };
  } catch {
    return null;
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run __tests__/lib/services/beneficiary-confirmation-token.test.ts`
Expected: PASS (6/6)

- [ ] **Step 5: Typecheck**

Run: `npx tsc -p tsconfig.json --noEmit 2>&1 | grep beneficiary-confirmation-token`
Expected: no output

- [ ] **Step 6: Commit**

```bash
git add lib/services/beneficiary-confirmation-token.ts __tests__/lib/services/beneficiary-confirmation-token.test.ts
git commit -m "feat(beneficiary): add signed confirmation token for lookup verification"
```

---

## Task 2: Shared lookup resolver

**Files:**
- Create: `lib/services/beneficiary-lookup.ts`
- Modify: `lib/graphql/schema/resolvers/beneficiary.ts:14-34` (remove local `buildPhoneVariants`, import it from the new module instead — it's still used by the untouched `validateBeneficiary` mutation)
- Test: `__tests__/lib/services/beneficiary-lookup.test.ts`

**Interfaces:**
- Consumes: nothing from earlier tasks.
- Produces: `resolveBeneficiaryLookup(input: { beneficiaryType: string; accountNumber?: string | null; externalBankType?: string | null }): Promise<{ found: boolean; lookedUpName: string | null; message?: string } | null>` and `buildPhoneVariants(phoneNumber: string): string[]` — both consumed by Task 4 and Task 5. `BeneficiaryLookupResult` type also produced for Tasks 4/5 to import.

- [ ] **Step 1: Write the failing tests**

```ts
// __tests__/lib/services/beneficiary-lookup.test.ts
// @vitest-environment node

import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    mobileUser: { findFirst: vi.fn() },
    biller: { findUnique: vi.fn() },
  },
}));

vi.mock("@/lib/services/core-banking", () => ({
  getActiveCoreService: vi.fn(),
}));

vi.mock("@/lib/services/billers/biller-service", () => ({
  billerService: { lookupAccount: vi.fn() },
}));

import { prisma } from "@/lib/db/prisma";
import { getActiveCoreService } from "@/lib/services/core-banking";
import { billerService } from "@/lib/services/billers/biller-service";
import {
  resolveBeneficiaryLookup,
  buildPhoneVariants,
} from "@/lib/services/beneficiary-lookup";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("resolveBeneficiaryLookup", () => {
  it("FDH_BANK: returns found with holderName when core service finds the account", async () => {
    const getFormattedDetails = vi.fn().mockResolvedValue({
      ok: true,
      data: { holderName: "John Banda" },
    });
    vi.mocked(getActiveCoreService).mockResolvedValue({ getFormattedDetails } as any);

    const result = await resolveBeneficiaryLookup({
      beneficiaryType: "FDH_BANK",
      accountNumber: "1120000123456",
    });

    expect(result).toEqual({ found: true, lookedUpName: "John Banda" });
    expect(getFormattedDetails).toHaveBeenCalledWith("1120000123456");
  });

  it("FDH_BANK: returns found:false with a message when core service reports not found", async () => {
    const getFormattedDetails = vi.fn().mockResolvedValue({
      ok: false,
      error: "Account not found",
    });
    vi.mocked(getActiveCoreService).mockResolvedValue({ getFormattedDetails } as any);

    const result = await resolveBeneficiaryLookup({
      beneficiaryType: "FDH_BANK",
      accountNumber: "0000000000000",
    });

    expect(result).toEqual({
      found: false,
      lookedUpName: null,
      message: "Account not found",
    });
  });

  it("FDH_WALLET: returns found with the holder's profile name via phone variants", async () => {
    (prisma.mobileUser.findFirst as any).mockResolvedValue({
      isActive: true,
      isBlocked: false,
      username: "jbanda",
      profile: { firstName: "Jane", lastName: "Banda" },
    });

    const result = await resolveBeneficiaryLookup({
      beneficiaryType: "FDH_WALLET",
      accountNumber: "0991234567",
    });

    expect(result).toEqual({ found: true, lookedUpName: "Jane Banda" });
    const whereArg = (prisma.mobileUser.findFirst as any).mock.calls[0][0];
    expect(whereArg.where.phoneNumber.in).toContain("0991234567");
    expect(whereArg.where.phoneNumber.in).toContain("265991234567");
  });

  it("FDH_WALLET: returns found:false when no matching active, unblocked user exists", async () => {
    (prisma.mobileUser.findFirst as any).mockResolvedValue(null);

    const result = await resolveBeneficiaryLookup({
      beneficiaryType: "FDH_WALLET",
      accountNumber: "0991234567",
    });

    expect(result?.found).toBe(false);
    expect(result?.lookedUpName).toBeNull();
  });

  it("EXTERNAL_BANK: returns null (no lookup available)", async () => {
    const result = await resolveBeneficiaryLookup({
      beneficiaryType: "EXTERNAL_BANK",
      accountNumber: "1234567",
    });
    expect(result).toBeNull();
  });

  it("EXTERNAL_WALLET: returns null (no lookup available)", async () => {
    const result = await resolveBeneficiaryLookup({
      beneficiaryType: "EXTERNAL_WALLET",
      accountNumber: "0991234567",
    });
    expect(result).toBeNull();
  });

  it("biller with a LOOKUP endpoint: calls billerService.lookupAccount and returns found", async () => {
    (prisma.biller.findUnique as any).mockResolvedValue({
      id: "biller-1",
      slug: "LWB_POSTPAID",
      endpoints: [{ id: "ep-1" }],
    });
    vi.mocked(billerService.lookupAccount).mockResolvedValue({
      ok: true,
      data: { customerName: "Jane Banda" },
    } as any);

    const result = await resolveBeneficiaryLookup({
      beneficiaryType: "LWB_POSTPAID",
      accountNumber: "1234567",
    });

    expect(result).toEqual({ found: true, lookedUpName: "Jane Banda" });
    expect(billerService.lookupAccount).toHaveBeenCalledWith(
      "LWB_POSTPAID",
      expect.objectContaining({ accountNumber: "1234567" })
    );
  });

  it("biller with no LOOKUP endpoint: returns null without calling lookupAccount", async () => {
    (prisma.biller.findUnique as any).mockResolvedValue({
      id: "biller-2",
      slug: "REGISTER_GENERAL",
      endpoints: [],
    });

    const result = await resolveBeneficiaryLookup({
      beneficiaryType: "REGISTER_GENERAL",
      accountNumber: "12345",
    });

    expect(result).toBeNull();
    expect(billerService.lookupAccount).not.toHaveBeenCalled();
  });

  it("slug not found as a biller at all: returns null", async () => {
    (prisma.biller.findUnique as any).mockResolvedValue(null);

    const result = await resolveBeneficiaryLookup({
      beneficiaryType: "SELF",
      accountNumber: "12345",
    });

    expect(result).toBeNull();
  });
});

describe("buildPhoneVariants", () => {
  it("generates 0/265/+265 forms from a 0-prefixed number", () => {
    const variants = buildPhoneVariants("0991234567");
    expect(variants).toContain("0991234567");
    expect(variants).toContain("265991234567");
    expect(variants).toContain("+265991234567");
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run __tests__/lib/services/beneficiary-lookup.test.ts`
Expected: FAIL — `Cannot find module '@/lib/services/beneficiary-lookup'`

- [ ] **Step 3: Write the implementation**

```ts
// lib/services/beneficiary-lookup.ts
import { prisma } from "@/lib/db/prisma";
import { getActiveCoreService } from "@/lib/services/core-banking";
import { billerService } from "@/lib/services/billers/biller-service";

export interface BeneficiaryLookupResult {
  found: boolean;
  lookedUpName: string | null;
  message?: string;
}

export function buildPhoneVariants(phoneNumber: string): string[] {
  const clean = phoneNumber.trim().replace(/\s+/g, "");
  const variants = new Set<string>([clean]);

  if (clean.startsWith("265")) {
    variants.add("0" + clean.substring(3));
    variants.add("+265" + clean.substring(3));
  } else if (clean.startsWith("+265")) {
    variants.add(clean.substring(1));
    variants.add("0" + clean.substring(4));
  } else if (clean.startsWith("0")) {
    variants.add("265" + clean.substring(1));
    variants.add("+265" + clean.substring(1));
  } else {
    variants.add("0" + clean);
    variants.add("265" + clean);
    variants.add("+265" + clean);
  }

  return Array.from(variants);
}

function getHolderName(walletUser: any): string | null {
  if (walletUser.profile) {
    const fullName = `${walletUser.profile.firstName || ""} ${walletUser.profile.lastName || ""}`.trim();
    if (fullName) return fullName;
  }
  return walletUser.username || null;
}

export async function resolveBeneficiaryLookup(input: {
  beneficiaryType: string;
  accountNumber?: string | null;
  externalBankType?: string | null;
}): Promise<BeneficiaryLookupResult | null> {
  const { beneficiaryType, accountNumber } = input;

  if (beneficiaryType === "FDH_BANK") {
    if (!accountNumber) return { found: false, lookedUpName: null, message: "Account number is required" };
    const result = await (await getActiveCoreService()).getFormattedDetails(accountNumber);
    if (!result.ok || !result.data) {
      return { found: false, lookedUpName: null, message: result.error || "Account not found or invalid" };
    }
    return { found: true, lookedUpName: result.data.holderName || null };
  }

  if (beneficiaryType === "FDH_WALLET") {
    if (!accountNumber) return { found: false, lookedUpName: null, message: "Phone number is required" };
    const phoneVariants = buildPhoneVariants(accountNumber);
    const walletUser = await prisma.mobileUser.findFirst({
      where: {
        context: "WALLET",
        phoneNumber: { in: phoneVariants },
        isActive: true,
        isBlocked: false,
      },
      include: { profile: true },
    });
    if (!walletUser) {
      return { found: false, lookedUpName: null, message: "Wallet account not found or inactive" };
    }
    return { found: true, lookedUpName: getHolderName(walletUser) };
  }

  if (beneficiaryType === "EXTERNAL_BANK" || beneficiaryType === "EXTERNAL_WALLET") {
    // No interbank/inter-provider lookup API exists today. See Known Gaps
    // in docs/superpowers/specs/2026-08-07-beneficiary-lookup-verification-design.md.
    return null;
  }

  // Anything else: check whether it's a biller slug with a live LOOKUP endpoint.
  const biller = await prisma.biller.findUnique({
    where: { slug: beneficiaryType },
    include: { endpoints: { where: { endpointType: "LOOKUP", isActive: true } } },
  });

  if (!biller || biller.endpoints.length === 0) {
    return null;
  }

  const result = await billerService.lookupAccount(beneficiaryType, {
    accountNumber: accountNumber ?? undefined,
  });

  if (!result.ok) {
    return { found: false, lookedUpName: null, message: result.error || "Account not found" };
  }

  return { found: true, lookedUpName: result.data?.customerName || result.data?.name || null };
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run __tests__/lib/services/beneficiary-lookup.test.ts`
Expected: PASS (9/9)

- [ ] **Step 5: Move `buildPhoneVariants` out of `beneficiary.ts`**

In `lib/graphql/schema/resolvers/beneficiary.ts`, delete the local `buildPhoneVariants` function (currently lines 14-34) and its usage inside `validateBeneficiary`'s `FDH_WALLET` branch stays as `buildPhoneVariants(accountNumber)` — just add the import:

```ts
import { buildPhoneVariants } from "@/lib/services/beneficiary-lookup";
```

- [ ] **Step 6: Typecheck**

Run: `npx tsc -p tsconfig.json --noEmit 2>&1 | grep -E "beneficiary-lookup|resolvers/beneficiary.ts"`
Expected: no output

- [ ] **Step 7: Run the full beneficiary resolver test file to confirm the move didn't break `validateBeneficiary`**

Run: `npx vitest run __tests__/lib/graphql/schema/resolvers/beneficiary.test.ts` (does not exist yet until Task 4 — skip this step if the file isn't there yet; otherwise confirm it still passes)

- [ ] **Step 8: Commit**

```bash
git add lib/services/beneficiary-lookup.ts __tests__/lib/services/beneficiary-lookup.test.ts lib/graphql/schema/resolvers/beneficiary.ts
git commit -m "feat(beneficiary): add resolveBeneficiaryLookup, move buildPhoneVariants"
```

---

## Task 3: `availableBillers` gains `supportsAccountLookup`

**Files:**
- Modify: `lib/graphql/schema/resolvers/billers.ts:47-61` (`availableBillers` resolver)
- Modify: `lib/graphql/schema/typeDefs/billers.ts:46` (`BillerInfo` type)
- Test: `__tests__/lib/graphql/schema/resolvers/billers.test.ts` (add a new `describe` block; existing tests untouched)

**Interfaces:**
- Consumes: nothing from earlier tasks (independent of Tasks 1/2).
- Produces: `BillerInfo.supportsAccountLookup: boolean` in the `availableBillers` GraphQL response — consumed by the mobile plan's `BillerInfo` model.

- [ ] **Step 1: Write the failing test**

Add to `__tests__/lib/graphql/schema/resolvers/billers.test.ts` (needs its own `prisma.biller.findMany` mock added to the existing `vi.mock("@/lib/db/prisma", ...)` block at the top of the file — extend the mocked `prisma` object with `biller: { findMany: vi.fn() }`):

```ts
// Add "biller: { findMany: vi.fn() }," to the existing prisma mock object at the top of the file.

describe("availableBillers resolver", () => {
  it("maps supportsAccountLookup to true when the biller has an active LOOKUP endpoint", async () => {
    (prisma.biller.findMany as any).mockResolvedValue([
      {
        slug: "LWB_POSTPAID",
        name: "Lilongwe Water Board",
        displayName: "LWB Water Bill",
        description: null,
        currency: "MWK",
        endpoints: [{ id: "ep-1" }],
      },
    ]);

    const result = await billersResolvers.Query.availableBillers(undefined, {}, {} as any);

    expect(result[0].supportsAccountLookup).toBe(true);
  });

  it("maps supportsAccountLookup to false when the biller has no LOOKUP endpoint", async () => {
    (prisma.biller.findMany as any).mockResolvedValue([
      {
        slug: "REGISTER_GENERAL",
        name: "Register General",
        displayName: "Register General",
        description: null,
        currency: "MWK",
        endpoints: [],
      },
    ]);

    const result = await billersResolvers.Query.availableBillers(undefined, {}, {} as any);

    expect(result[0].supportsAccountLookup).toBe(false);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run __tests__/lib/graphql/schema/resolvers/billers.test.ts`
Expected: FAIL — `TypeError: prisma.biller.findMany is not a function` (mock not yet added) or `supportsAccountLookup` is `undefined`

- [ ] **Step 3: Implement**

In `lib/graphql/schema/resolvers/billers.ts`, replace the `availableBillers` resolver body:

```ts
availableBillers: async (_: unknown, __: unknown, context: GraphQLContext) => {

  const regionCurrency = getRegionCurrency(await ConfigurationService.getRegion());
  const billers = await prisma.biller.findMany({
    orderBy: { name: "asc" },
    take: 100,
    include: {
      endpoints: { where: { endpointType: "LOOKUP", isActive: true }, select: { id: true } },
    },
  });

  return billers.map((b: any) => ({
    type: b.slug, // slug IS the type string (e.g. "LWB_POSTPAID")
    name: b.name,
    displayName: b.displayName || b.name,
    description: b.description || null,
    isActive: true,
    supportedCurrencies: [b.currency || regionCurrency],
    defaultCurrency: b.currency || regionCurrency,
    supportsAccountLookup: b.endpoints.length > 0,
  }));
},
```

In `lib/graphql/schema/typeDefs/billers.ts`, add one field to `BillerInfo` (currently at line 46):

```graphql
type BillerInfo {
  type: String!
  name: String!
  displayName: String!
  description: String
  isActive: Boolean!
  supportedCurrencies: [String!]!
  defaultCurrency: String!
  supportsAccountLookup: Boolean!
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run __tests__/lib/graphql/schema/resolvers/billers.test.ts`
Expected: PASS — all existing tests plus the 2 new ones (5 total)

- [ ] **Step 5: Typecheck**

Run: `npx tsc -p tsconfig.json --noEmit 2>&1 | grep -E "resolvers/billers.ts|typeDefs/billers.ts"`
Expected: no output

- [ ] **Step 6: Commit**

```bash
git add lib/graphql/schema/resolvers/billers.ts lib/graphql/schema/typeDefs/billers.ts __tests__/lib/graphql/schema/resolvers/billers.test.ts
git commit -m "feat(billers): derive supportsAccountLookup from live LOOKUP endpoints"
```

---

## Task 4: `createBeneficiary` requires confirmation

**Files:**
- Modify: `lib/graphql/schema/resolvers/beneficiary.ts` (`createBeneficiary` mutation, currently lines 385-497)
- Modify: `lib/graphql/schema/typeDefs/mobileUser.ts:635-644` (`BeneficiaryInput`)
- Create: `__tests__/lib/graphql/schema/resolvers/beneficiary.test.ts`

**Interfaces:**
- Consumes: `resolveBeneficiaryLookup`, `BeneficiaryLookupResult` (Task 2); `signConfirmationToken`, `verifyConfirmationToken` (Task 1).
- Produces: nothing new consumed elsewhere — this is the mutation itself.

- [ ] **Step 1: Write the failing tests**

```ts
// __tests__/lib/graphql/schema/resolvers/beneficiary.test.ts
// @vitest-environment node

import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    beneficiary: { findFirst: vi.fn(), create: vi.fn() },
  },
}));

vi.mock("@/lib/services/beneficiary-lookup", () => ({
  resolveBeneficiaryLookup: vi.fn(),
  buildPhoneVariants: vi.fn((p: string) => [p]),
}));

vi.mock("@/lib/services/beneficiary-confirmation-token", () => ({
  signConfirmationToken: vi.fn(() => "signed-token"),
  verifyConfirmationToken: vi.fn(),
}));

vi.mock("@/lib/approval/check-lock", () => ({ assertEntityNotLocked: vi.fn() }));
vi.mock("@/lib/approval/server-guard", () => ({ checkApprovalRequired: vi.fn() }));
// beneficiary.ts imports this as "../../publish-beneficiaries-update" (relative
// to its own location, lib/graphql/schema/resolvers/), which resolves to
// lib/graphql/publish-beneficiaries-update. Use the @/ alias here instead of a
// relative path so it resolves to the same module regardless of where this
// test file lives.
vi.mock("@/lib/graphql/publish-beneficiaries-update", () => ({ publishBeneficiariesUpdate: vi.fn() }));

import { prisma } from "@/lib/db/prisma";
import { resolveBeneficiaryLookup } from "@/lib/services/beneficiary-lookup";
import { verifyConfirmationToken, signConfirmationToken } from "@/lib/services/beneficiary-confirmation-token";
import { beneficiaryResolvers } from "@/lib/graphql/schema/resolvers/beneficiary";

const mobileContext = { mobileUser: { id: 42 }, userId: 42 } as any;

beforeEach(() => {
  vi.clearAllMocks();
  (prisma.beneficiary.findFirst as any).mockResolvedValue(null); // no duplicate
  (prisma.beneficiary.create as any).mockImplementation(async (args: any) => ({
    id: 1,
    ...args.data,
  }));
});

describe("createBeneficiary — lookup and confirmation", () => {
  it("throws CONFIRMATION_REQUIRED with the lookup result and a token when no lookup applies yet", async () => {
    vi.mocked(resolveBeneficiaryLookup).mockResolvedValue({
      found: true,
      lookedUpName: "Jane Banda",
    });

    const input = {
      name: "Mom's Water",
      beneficiaryType: "LWB_POSTPAID",
      accountNumber: "1234567",
    };

    await expect(
      beneficiaryResolvers.Mutation.createBeneficiary(undefined, { input }, mobileContext)
    ).rejects.toMatchObject({
      extensions: expect.objectContaining({
        code: "CONFIRMATION_REQUIRED",
        lookedUpName: "Jane Banda",
        accountNumber: "1234567",
        confirmationToken: "signed-token",
      }),
    });
    expect(prisma.beneficiary.create).not.toHaveBeenCalled();
    expect(signConfirmationToken).toHaveBeenCalledWith({
      userId: 42,
      beneficiaryType: "LWB_POSTPAID",
      accountNumber: "1234567",
      lookedUpName: "Jane Banda",
    });
  });

  it("throws BAD_USER_INPUT (not CONFIRMATION_REQUIRED) when the lookup says the account was not found", async () => {
    vi.mocked(resolveBeneficiaryLookup).mockResolvedValue({
      found: false,
      lookedUpName: null,
      message: "Account not found",
    });

    const input = { name: "X", beneficiaryType: "LWB_POSTPAID", accountNumber: "0000000" };

    await expect(
      beneficiaryResolvers.Mutation.createBeneficiary(undefined, { input }, mobileContext)
    ).rejects.toMatchObject({
      extensions: expect.objectContaining({ code: "BAD_USER_INPUT" }),
    });
    expect(prisma.beneficiary.create).not.toHaveBeenCalled();
  });

  it("saves immediately with a valid matching confirmation token", async () => {
    vi.mocked(resolveBeneficiaryLookup).mockResolvedValue({
      found: true,
      lookedUpName: "Jane Banda",
    });
    vi.mocked(verifyConfirmationToken).mockReturnValue({ lookedUpName: "Jane Banda" });

    const input = {
      name: "Mom's Water",
      beneficiaryType: "LWB_POSTPAID",
      accountNumber: "1234567",
      confirmationToken: "a-valid-token",
    };

    await beneficiaryResolvers.Mutation.createBeneficiary(undefined, { input }, mobileContext);

    expect(prisma.beneficiary.create).toHaveBeenCalledTimes(1);
    const createArgs = (prisma.beneficiary.create as any).mock.calls[0][0];
    expect(createArgs.data.name).toBe("Mom's Water");
  });

  it("saves immediately with no confirmation step when resolveBeneficiaryLookup returns null", async () => {
    vi.mocked(resolveBeneficiaryLookup).mockResolvedValue(null);

    const input = { name: "Someone", beneficiaryType: "EXTERNAL_BANK", accountNumber: "1234567", externalBankType: "BANK" };

    await beneficiaryResolvers.Mutation.createBeneficiary(undefined, { input }, mobileContext);

    expect(prisma.beneficiary.create).toHaveBeenCalledTimes(1);
  });

  it("re-runs the lookup and issues a fresh CONFIRMATION_REQUIRED when the token doesn't verify", async () => {
    vi.mocked(resolveBeneficiaryLookup).mockResolvedValue({
      found: true,
      lookedUpName: "Jane Banda",
    });
    vi.mocked(verifyConfirmationToken).mockReturnValue(null); // expired/mismatched

    const input = {
      name: "Mom's Water",
      beneficiaryType: "LWB_POSTPAID",
      accountNumber: "1234567",
      confirmationToken: "a-stale-token",
    };

    await expect(
      beneficiaryResolvers.Mutation.createBeneficiary(undefined, { input }, mobileContext)
    ).rejects.toMatchObject({
      extensions: expect.objectContaining({ code: "CONFIRMATION_REQUIRED" }),
    });
    expect(prisma.beneficiary.create).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run __tests__/lib/graphql/schema/resolvers/beneficiary.test.ts`
Expected: FAIL on every case — the resolver doesn't call `resolveBeneficiaryLookup` yet, so `prisma.beneficiary.create` is always invoked and no `CONFIRMATION_REQUIRED`/`BAD_USER_INPUT` errors are thrown.

- [ ] **Step 3: Implement**

In `lib/graphql/schema/resolvers/beneficiary.ts`, add the import:

```ts
import { resolveBeneficiaryLookup, BeneficiaryLookupResult } from "@/lib/services/beneficiary-lookup";
import { signConfirmationToken, verifyConfirmationToken } from "@/lib/services/beneficiary-confirmation-token";
```

Insert this block in `createBeneficiary`, after the existing duplicate check (`if (existing) { throw ... }`) and before `try { const beneficiary = await prisma.beneficiary.create(...`:

```ts
      const lookup = await resolveBeneficiaryLookup({
        beneficiaryType: actualInput.beneficiaryType,
        accountNumber: actualInput.accountNumber,
        externalBankType: actualInput.externalBankType,
      });

      if (lookup) {
        const confirmed = actualInput.confirmationToken
          ? verifyConfirmationToken(actualInput.confirmationToken, {
              userId: actualUserId,
              beneficiaryType: actualInput.beneficiaryType,
              accountNumber: actualInput.accountNumber,
            })
          : null;

        if (!confirmed) {
          if (!lookup.found) {
            throw new GraphQLError(lookup.message || "Account not found", {
              extensions: { code: "BAD_USER_INPUT" },
            });
          }
          throw new GraphQLError("Please confirm the account details", {
            extensions: {
              code: "CONFIRMATION_REQUIRED",
              lookedUpName: lookup.lookedUpName,
              accountNumber: actualInput.accountNumber,
              confirmationToken: signConfirmationToken({
                userId: actualUserId,
                beneficiaryType: actualInput.beneficiaryType,
                accountNumber: actualInput.accountNumber,
                lookedUpName: lookup.lookedUpName,
              }),
            },
          });
        }
      }

```

Add `confirmationToken: String` to `BeneficiaryInput` in `lib/graphql/schema/typeDefs/mobileUser.ts:635-644`:

```graphql
input BeneficiaryInput {
  userId: Int
  name: String!
  beneficiaryType: String!
  accountNumber: String
  externalBankId: String
  externalBankType: ExternalBankType
  description: String
  isActive: Boolean
  confirmationToken: String
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run __tests__/lib/graphql/schema/resolvers/beneficiary.test.ts`
Expected: PASS (5/5)

- [ ] **Step 5: Typecheck**

Run: `npx tsc -p tsconfig.json --noEmit 2>&1 | grep -E "resolvers/beneficiary.ts|typeDefs/mobileUser.ts"`
Expected: no output

- [ ] **Step 6: Commit**

```bash
git add lib/graphql/schema/resolvers/beneficiary.ts lib/graphql/schema/typeDefs/mobileUser.ts __tests__/lib/graphql/schema/resolvers/beneficiary.test.ts
git commit -m "feat(beneficiary): require lookup confirmation on createBeneficiary"
```

---

## Task 5: `updateBeneficiary` requires confirmation (with account-unchanged skip)

**Files:**
- Modify: `lib/graphql/schema/resolvers/beneficiary.ts` (`updateBeneficiary` mutation, currently lines 499-581)
- Modify: `__tests__/lib/graphql/schema/resolvers/beneficiary.test.ts` (add a new `describe` block)

**Interfaces:**
- Consumes: same as Task 4 (`resolveBeneficiaryLookup`, `signConfirmationToken`, `verifyConfirmationToken`).
- Produces: nothing new.

- [ ] **Step 1: Write the failing tests**

Add to `__tests__/lib/graphql/schema/resolvers/beneficiary.test.ts` (extend the top-of-file `prisma` mock to add `beneficiary: { findFirst: vi.fn(), create: vi.fn(), findUnique: vi.fn(), update: vi.fn() }`):

```ts
describe("updateBeneficiary — lookup and confirmation", () => {
  const existingBeneficiary = {
    id: 7,
    userId: 42,
    name: "Old Name",
    beneficiaryType: "LWB_POSTPAID",
    accountNumber: "1234567",
    externalBankType: null,
  };

  beforeEach(() => {
    (prisma.beneficiary.findUnique as any).mockResolvedValue(existingBeneficiary);
    (prisma.beneficiary.update as any).mockImplementation(async (args: any) => ({
      ...existingBeneficiary,
      ...args.data,
    }));
  });

  it("skips the lookup entirely when accountNumber is unchanged", async () => {
    const input = { name: "New Nickname" }; // no accountNumber field at all

    await beneficiaryResolvers.Mutation.updateBeneficiary(
      undefined,
      { id: "7", input },
      mobileContext
    );

    expect(resolveBeneficiaryLookup).not.toHaveBeenCalled();
    expect(prisma.beneficiary.update).toHaveBeenCalledTimes(1);
  });

  it("requires confirmation when accountNumber changes to a different, verifiable value", async () => {
    vi.mocked(resolveBeneficiaryLookup).mockResolvedValue({
      found: true,
      lookedUpName: "Someone Else",
    });

    const input = { accountNumber: "7654321" };

    await expect(
      beneficiaryResolvers.Mutation.updateBeneficiary(undefined, { id: "7", input }, mobileContext)
    ).rejects.toMatchObject({
      extensions: expect.objectContaining({ code: "CONFIRMATION_REQUIRED" }),
    });
    expect(resolveBeneficiaryLookup).toHaveBeenCalledWith(
      expect.objectContaining({ beneficiaryType: "LWB_POSTPAID", accountNumber: "7654321" })
    );
    expect(prisma.beneficiary.update).not.toHaveBeenCalled();
  });

  it("saves with a valid matching token after an accountNumber change", async () => {
    vi.mocked(resolveBeneficiaryLookup).mockResolvedValue({
      found: true,
      lookedUpName: "Someone Else",
    });
    vi.mocked(verifyConfirmationToken).mockReturnValue({ lookedUpName: "Someone Else" });

    const input = { accountNumber: "7654321", confirmationToken: "valid" };

    await beneficiaryResolvers.Mutation.updateBeneficiary(undefined, { id: "7", input }, mobileContext);

    expect(prisma.beneficiary.update).toHaveBeenCalledTimes(1);
  });

  it("still blocks with BAD_USER_INPUT when a valid token is presented but the fresh lookup now says not-found", async () => {
    // Regression test for the bug caught in Task 4's review: a token signed
    // while the account WAS found must not let it through if the account
    // has since become not-found - the fresh lookup result for THIS
    // request must always win over an old (but still cryptographically
    // valid) token's implicit "was found" history.
    vi.mocked(resolveBeneficiaryLookup).mockResolvedValue({
      found: false,
      lookedUpName: null,
      message: "Account not found",
    });
    vi.mocked(verifyConfirmationToken).mockReturnValue({ lookedUpName: "Someone Else" });

    const input = { accountNumber: "7654321", confirmationToken: "stale-but-valid" };

    await expect(
      beneficiaryResolvers.Mutation.updateBeneficiary(undefined, { id: "7", input }, mobileContext)
    ).rejects.toMatchObject({
      extensions: expect.objectContaining({ code: "BAD_USER_INPUT" }),
    });
    expect(prisma.beneficiary.update).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run __tests__/lib/graphql/schema/resolvers/beneficiary.test.ts`
Expected: FAIL on the new `updateBeneficiary` cases — `resolveBeneficiaryLookup` isn't wired in yet, so nothing is skipped/confirmed as expected.

- [ ] **Step 3: Implement**

Insert this block in `updateBeneficiary`, after the existing `validation` check (`if (!validation.valid) { throw ... }`) and before `const beneficiary = await prisma.beneficiary.update(...`:

```ts
      const effectiveBeneficiaryType = input.beneficiaryType ?? existing.beneficiaryType;
      // Whenever accountNumberChanged is true below (the only case where
      // effectiveAccountNumber is actually read), it's true because
      // input.accountNumber !== undefined, which means effectiveAccountNumber
      // resolves to input.accountNumber - always a real string in that branch,
      // never null/undefined. The `?? ""` at the signConfirmationToken call
      // further down exists only to satisfy that function's stricter `string`
      // (not `string | null`) parameter type, not because this can be null.
      const effectiveAccountNumber =
        input.accountNumber !== undefined ? input.accountNumber : existing.accountNumber;
      const accountNumberChanged =
        input.accountNumber !== undefined &&
        (input.accountNumber ?? "").trim() !== (existing.accountNumber ?? "").trim();

      const lookup = accountNumberChanged
        ? await resolveBeneficiaryLookup({
            beneficiaryType: effectiveBeneficiaryType,
            accountNumber: effectiveAccountNumber,
            externalBankType: input.externalBankType ?? existing.externalBankType,
          })
        : null;

      if (lookup) {
        // Not-found must hard-block regardless of any token presented - a
        // stale-but-still-cryptographically-valid token from an earlier
        // request (where the account WAS found) must never let a
        // since-become-not-found account slip through. This check runs on
        // the lookup result from THIS request, not from whenever the token
        // was originally issued, so it can never be bypassed by replaying
        // an old token. (Found via task review during Task 4 - the
        // original nested structure let a valid token skip this check
        // entirely; fixed here and in Task 4 to check not-found first,
        // unconditionally.)
        if (!lookup.found) {
          throw new GraphQLError(lookup.message || "Account not found", {
            extensions: { code: "BAD_USER_INPUT" },
          });
        }

        const confirmed = input.confirmationToken
          ? verifyConfirmationToken(input.confirmationToken, {
              userId: existing.userId,
              beneficiaryType: effectiveBeneficiaryType,
              accountNumber: effectiveAccountNumber,
            })
          : null;

        if (!confirmed) {
          throw new GraphQLError("Please confirm the account details", {
            extensions: {
              code: "CONFIRMATION_REQUIRED",
              lookedUpName: lookup.lookedUpName,
              accountNumber: effectiveAccountNumber,
              confirmationToken: signConfirmationToken({
                userId: existing.userId,
                beneficiaryType: effectiveBeneficiaryType,
                accountNumber: effectiveAccountNumber ?? "",
                lookedUpName: lookup.lookedUpName,
              }),
            },
          });
        }
      }

```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run __tests__/lib/graphql/schema/resolvers/beneficiary.test.ts`
Expected: PASS (9/9 total across both `describe` blocks: 5 from Task 4's `createBeneficiary` block + 4 from this task's `updateBeneficiary` block)

- [ ] **Step 5: Typecheck**

Run: `npx tsc -p tsconfig.json --noEmit 2>&1 | grep "resolvers/beneficiary.ts"`
Expected: no output

- [ ] **Step 6: Full targeted test run for the whole feature**

Run: `npx vitest run __tests__/lib/services/beneficiary-confirmation-token.test.ts __tests__/lib/services/beneficiary-lookup.test.ts __tests__/lib/graphql/schema/resolvers/beneficiary.test.ts __tests__/lib/graphql/schema/resolvers/billers.test.ts`
Expected: PASS, all files

- [ ] **Step 7: Commit**

```bash
git add lib/graphql/schema/resolvers/beneficiary.ts __tests__/lib/graphql/schema/resolvers/beneficiary.test.ts
git commit -m "feat(beneficiary): require lookup confirmation on updateBeneficiary"
```

---

## Plan Self-Review Notes

- **Spec coverage:** Confirmation token (Task 1) ✓, shared lookup resolver incl. the `EXTERNAL_BANK`/`EXTERNAL_WALLET` null case and `buildPhoneVariants` move (Task 2) ✓, `BillerInfo.supportsAccountLookup` derived from `BillerEndpoint` (Task 3) ✓, `createBeneficiary` confirmation flow incl. `BeneficiaryInput.confirmationToken` (Task 4) ✓, `updateBeneficiary` confirmation flow incl. account-unchanged skip (Task 5) ✓. Not covered here (per spec's Out of Scope): refactoring `validateBeneficiary` to use the new helper, any admin UI change, any change to `SelectBeneficiaryScreen`-equivalent read paths.
- **Type consistency:** `BeneficiaryLookupResult` (Task 2) is the same shape consumed in Tasks 4 and 5. `signConfirmationToken`/`verifyConfirmationToken` (Task 1) signatures match exactly between their definition and every call site in Tasks 4/5.

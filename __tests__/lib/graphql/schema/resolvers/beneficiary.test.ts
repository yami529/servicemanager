// @vitest-environment node

import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    beneficiary: { findFirst: vi.fn(), create: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
    // validateBeneficiaryInput (unrelated to this task, untouched) falls back
    // to a biller-slug lookup for any beneficiaryType it doesn't recognize as
    // a built-in case — e.g. "LWB_POSTPAID" used throughout these tests.
    biller: { findUnique: vi.fn() },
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
// beneficiary.ts unconditionally imports the Redis-backed pubsub (used only
// by unrelated subscription resolvers in the same file) as "../../pubsub",
// which resolves to lib/graphql/pubsub. Mock it so importing the resolvers
// module under test doesn't open a real Redis connection / print connection
// logs.
vi.mock("@/lib/graphql/pubsub", () => ({
  pubsub: { publish: vi.fn(), asyncIterator: vi.fn() },
  EVENTS: { BENEFICIARIES_UPDATED: "BENEFICIARIES_UPDATED" },
}));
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
  vi.resetAllMocks();
  (prisma.beneficiary.findFirst as any).mockResolvedValue(null); // no duplicate
  (prisma.beneficiary.create as any).mockImplementation(async (args: any) => ({
    id: 1,
    ...args.data,
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    updatedAt: new Date("2026-01-01T00:00:00.000Z"),
  }));
  // Satisfies validateBeneficiaryInput's default-case biller-slug lookup for
  // beneficiaryType values (e.g. "LWB_POSTPAID") that aren't one of its
  // built-in switch cases.
  (prisma.biller.findUnique as any).mockResolvedValue({ id: 1, slug: "LWB_POSTPAID" });
});

describe("createBeneficiary — lookup and confirmation", () => {
  it("throws CONFIRMATION_REQUIRED with the lookup result and a token when no token is present yet", async () => {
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

  it("still blocks with BAD_USER_INPUT when a valid token is presented but the fresh lookup now says not-found", async () => {
    vi.mocked(resolveBeneficiaryLookup).mockResolvedValue({
      found: false,
      lookedUpName: null,
      message: "Account not found",
    });
    vi.mocked(verifyConfirmationToken).mockReturnValue({ lookedUpName: "Someone Else" });

    const input = {
      name: "Mom's Water",
      beneficiaryType: "LWB_POSTPAID",
      accountNumber: "1234567",
      confirmationToken: "stale-but-valid",
    };

    await expect(
      beneficiaryResolvers.Mutation.createBeneficiary(undefined, { input }, mobileContext)
    ).rejects.toMatchObject({
      extensions: expect.objectContaining({ code: "BAD_USER_INPUT" }),
    });
    expect(prisma.beneficiary.create).not.toHaveBeenCalled();
  });
});

describe("updateBeneficiary — lookup and confirmation", () => {
  const existingBeneficiary = {
    id: 7,
    userId: 42,
    name: "Old Name",
    beneficiaryType: "LWB_POSTPAID",
    accountNumber: "1234567",
    externalBankType: null,
    // Mirrors the createdAt/updatedAt Date fields already present in the
    // top-of-file `create` mock fixture: the resolver's return mapping
    // unconditionally calls .toISOString() on these, so the mocked
    // prisma.beneficiary.update() result (below) must carry real Dates,
    // not undefined.
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    updatedAt: new Date("2026-01-01T00:00:00.000Z"),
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

  it("does not null out omitted fields (e.g. accountNumber) on a partial update", async () => {
    // Regression test: prisma.beneficiary.update's data payload used to write
    // every field unconditionally, so a nickname-only update (accountNumber
    // omitted from input) silently wiped the stored accountNumber to null.
    // The fix uses conditional spreads so an omitted field is left untouched.
    const input = { name: "New Nickname" }; // no accountNumber field at all

    await beneficiaryResolvers.Mutation.updateBeneficiary(
      undefined,
      { id: "7", input },
      mobileContext
    );

    const updateArgs = (prisma.beneficiary.update as any).mock.calls[0][0];
    expect(updateArgs.data).not.toHaveProperty("accountNumber");
    expect(updateArgs.data.name).toBe("New Nickname");
  });

  it("triggers the lookup when only beneficiaryType changes and accountNumber is unchanged", async () => {
    // Regression test: previously the lookup-skip condition only checked
    // accountNumberChanged, so changing beneficiaryType alone (e.g. from an
    // unverifiable EXTERNAL_BANK to a verifiable FDH_BANK) with the same
    // accountNumber silently skipped verification entirely.
    vi.mocked(resolveBeneficiaryLookup).mockResolvedValue({
      found: true,
      lookedUpName: "Someone",
    });

    const input = { beneficiaryType: "FDH_BANK" }; // accountNumber not included -> unchanged

    await expect(
      beneficiaryResolvers.Mutation.updateBeneficiary(undefined, { id: "7", input }, mobileContext)
    ).rejects.toMatchObject({
      extensions: expect.objectContaining({ code: "CONFIRMATION_REQUIRED" }),
    });

    expect(resolveBeneficiaryLookup).toHaveBeenCalledWith(
      expect.objectContaining({ beneficiaryType: "FDH_BANK", accountNumber: "1234567" })
    );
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
    const updateArgs = (prisma.beneficiary.update as any).mock.calls[0][0];
    expect(updateArgs.data.accountNumber).toBe("7654321");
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

  it("does not crash when accountNumber is explicitly set to null, and ends up as a clean BAD_USER_INPUT rather than a TypeError", async () => {
    // Regression test for a null-guard bug found in review: BeneficiaryInput.accountNumber
    // is a nullable GraphQL String, so a client can legally send `accountNumber: null`
    // (not just omit the field entirely). `accountNumberChanged` used to call
    // `input.accountNumber.trim()` directly - since `null !== undefined`, that reached
    // `null.trim()` and threw an unhandled TypeError (500) instead of a clean GraphQL
    // error. Confirmed by direct repro: for a beneficiaryType that doesn't require an
    // account number (e.g. SELF/REGISTER_GENERAL), this crash was reachable and real.
    // For LWB_POSTPAID (this suite's fixture type, which DOES require an account
    // number), validateBeneficiaryInput's merged-input check already rejects a null
    // accountNumber before accountNumberChanged is ever evaluated, so
    // resolveBeneficiaryLookup's own falsy-accountNumber guard is never reached for
    // this particular type - this test locks in that earlier, still-clean BAD_USER_INPUT
    // outcome (no crash either way) for the type used throughout this file.
    const input = { accountNumber: null };

    await expect(
      beneficiaryResolvers.Mutation.updateBeneficiary(undefined, { id: "7", input }, mobileContext)
    ).rejects.toMatchObject({
      extensions: expect.objectContaining({ code: "BAD_USER_INPUT" }),
    });
    expect(resolveBeneficiaryLookup).not.toHaveBeenCalled();
    expect(prisma.beneficiary.update).not.toHaveBeenCalled();
  });

  it("genuinely exercises the null-guarded accountNumberChanged comparison for a type with no account number requirement", async () => {
    // Regression coverage gap: the "does not crash" test above passes for an
    // unrelated reason (validateBeneficiaryInput rejects LWB_POSTPAID with a
    // null accountNumber before accountNumberChanged is ever evaluated), so
    // it never actually reaches the `(input.accountNumber ?? "").trim()`
    // null-guard line from Task 5's fix. Use a SELF beneficiary (no account
    // number requirement) with a real existing accountNumber, and explicitly
    // null it out in the update - this makes accountNumberChanged genuinely
    // become true (and reach the null-guard) without crashing or being
    // blocked by validation first.
    const selfBeneficiary = {
      ...existingBeneficiary,
      beneficiaryType: "SELF",
      accountNumber: "OLD-ACC",
    };
    (prisma.beneficiary.findUnique as any).mockResolvedValue(selfBeneficiary);
    (prisma.beneficiary.update as any).mockImplementation(async (args: any) => ({
      ...selfBeneficiary,
      ...args.data,
    }));
    vi.mocked(resolveBeneficiaryLookup).mockResolvedValue(null);

    const input = { accountNumber: null };

    await beneficiaryResolvers.Mutation.updateBeneficiary(undefined, { id: "7", input }, mobileContext);

    expect(resolveBeneficiaryLookup).toHaveBeenCalledWith(
      expect.objectContaining({ beneficiaryType: "SELF", accountNumber: null })
    );
    expect(prisma.beneficiary.update).toHaveBeenCalledTimes(1);
  });
});

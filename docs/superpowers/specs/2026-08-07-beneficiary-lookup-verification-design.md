# Beneficiary Lookup Verification (Server-Enforced, All Types) Design

## Goal

Extend account/beneficiary existence verification to every beneficiary type
that has a lookup available (FDH Bank, FDH Wallet, and every dynamic biller
that supports it — see Known Gaps for External Bank/External Wallet, which
currently have no lookup to verify against), and move enforcement from the
mobile client to the server, so a client can no longer skip verification by
simply not calling a separate validate step. When verification is available
for a type, the server performs the lookup on
`createBeneficiary`/`updateBeneficiary` itself and requires the client to
show the user what it found and get an explicit confirm before the record
is actually saved. The name the user typed always wins for what gets
stored — the confirmation just makes sure they're knowingly attaching that
name to a verified account, not a typo.

This supersedes the FDH-Bank/FDH-Wallet-only, client-side-only design in
`2026-05-26-beneficiary-add-validation-design.md` (fhdmobile repo). That
design's `BeneficiaryConfirmationDialog` and general flow shape are kept —
this spec generalizes them to all types and relocates the trust boundary to
the server.

## Architecture

Two repos change:

- **`service_manager`** (backend): `createBeneficiary`/`updateBeneficiary`
  gain a lookup-and-confirm step. A new shared helper resolves which lookup
  applies to a given beneficiary type and runs it. A new signed,
  short-lived confirmation token binds a specific lookup result to a
  specific input so a resubmitted request can be trusted without re-running
  the lookup. `BillerInfo` gains a `supportsAccountLookup` field so mobile
  (and the admin form builder, already wired to `availableBillers` from the
  earlier billers-dynamic work) knows which billers this applies to.
- **`fhdmobile`** (mobile): `saveBeneficiary()` drops its current
  `isInternal` type-branching — every type just calls create/update. The
  GraphQL error handler learns to recognize the new
  `CONFIRMATION_REQUIRED` error and hands it to the controller instead of
  treating it as a failure. `BeneficiaryConfirmationDialog` is generalized
  to every type and to the "save as" phrasing described below.

No changes to the transaction-success-screen "Save as Beneficiary" flow —
that path already proved the account is valid via a completed transaction,
same as the superseded design left it out of scope.

## Tech Stack

- Backend: existing Next.js/GraphQL/Prisma stack. Reuses the existing
  `coreService.getFormattedDetails()` (FDH Bank) and `mobileUser` lookup +
  `buildPhoneVariants()` (FDH Wallet) — the same underlying calls already
  used by `bankAccountLookup`/`walletAccountLookup` respectively, both of
  which also only cover FDH's own accounts, not other institutions — and
  `billerAccountLookup` (billers). No new lookup integrations. The
  confirmation token reuses the `jsonwebtoken` library and `JWT_SECRET`
  already used in `lib/auth/jwt.ts`, with a distinct `purpose` claim rather
  than a new secret to provision/rotate.
- Mobile: existing Flutter/Dart/GetX stack, existing
  `BeneficiaryConfirmationDialog` widget, existing GraphQL error-parsing
  path (`ApiError.fromGraphQLResponse`).

---

## Backend Design

### New shared lookup resolver

New file: `lib/services/beneficiary-lookup.ts`

```ts
export interface BeneficiaryLookupResult {
  found: boolean;
  lookedUpName: string | null;
  message?: string; // populated when found === false
}

// Returns null when no lookup applies to this type (server should save
// immediately with no confirmation step).
export async function resolveBeneficiaryLookup(input: {
  beneficiaryType: string;
  accountNumber?: string | null;
  externalBankType?: string | null;
}): Promise<BeneficiaryLookupResult | null>
```

Branches on `beneficiaryType`:

| Type | Lookup used |
|---|---|
| `FDH_BANK` | `coreService.getFormattedDetails(accountNumber)` |
| `FDH_WALLET` | `prisma.mobileUser` lookup via `buildPhoneVariants()` (moved from `beneficiary.ts` into the new helper) |
| `EXTERNAL_BANK` | `null` — no external lookup API exists today (see Known Gaps) |
| `EXTERNAL_WALLET` | `null` — no external lookup API exists today (see Known Gaps) |
| any other value | look up `prisma.biller.findUnique({ where: { slug: beneficiaryType } })`; if found **and** it has a `BillerEndpoint` row with `endpointType: "LOOKUP"`, call `billerService.lookupAccount()` (the same call `billerAccountLookup` already uses); otherwise return `null` (no lookup) |
| `SELF`, `REGISTER_GENERAL` (biller row with no `LOOKUP` endpoint), or slug not found as a biller | `null` (no lookup) |

`validateBeneficiaryInput()` (existing presence/shape check) is untouched
and still runs first, unchanged — this helper only decides whether an
*existence* check also applies.

The existing standalone `validateBeneficiary` mutation is left as-is (not
refactored to use this helper) — see Out of Scope.

### Confirmation token

```ts
// lib/services/beneficiary-confirmation-token.ts
interface ConfirmationTokenPayload {
  purpose: "beneficiary_confirmation";
  userId: number;
  beneficiaryType: string;
  accountNumber: string;
  lookedUpName: string | null;
}

function signConfirmationToken(payload: Omit<ConfirmationTokenPayload, "purpose">): string;
// jwt.sign({ purpose: "beneficiary_confirmation", ...payload }, JWT_SECRET, { expiresIn: "10m" })

function verifyConfirmationToken(
  token: string,
  expected: { userId: number; beneficiaryType: string; accountNumber: string }
): { lookedUpName: string | null } | null;
// jwt.verify(...); returns null (treat as absent) on any mismatch, expiry, or
// verification failure — including purpose !== "beneficiary_confirmation",
// userId/beneficiaryType/accountNumber not matching the current request.
```

Binding the token to the exact `userId` + `beneficiaryType` + `accountNumber`
being submitted means a token can't be replayed against a different account,
and expiry means a stale confirmation (user sat on the dialog for an hour)
just triggers a fresh lookup rather than either failing confusingly or
trusting old data.

### `createBeneficiary` / `updateBeneficiary` changes

After the existing `validateBeneficiaryInput()` shape check and (for
`createBeneficiary`) the existing duplicate check, both resolvers add:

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

// lookup === null (no verification available), or confirmed !== null
// (valid matching token) — proceed to prisma.beneficiary.create/update as today.
```

`updateBeneficiary` gets the identical block, using `existing.userId` in
place of `actualUserId` and skipping the lookup entirely when
`accountNumber` is unchanged from `existing.accountNumber` (mirrors the
"account unchanged" skip already present in the mobile controller today —
moved server-side so it applies uniformly).

If `resolveBeneficiaryLookup` itself throws (ESB/core-banking service
unreachable, not a clean "not found" response), the error propagates as an
`internal()` error, same as other resolver failures today — no confirmation
step, no save, matches current behavior when `validateBeneficiary` fails on
the client.

### Schema changes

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
  confirmationToken: String   # NEW
}

type BillerInfo {
  type: String!
  name: String!
  displayName: String!
  description: String
  isActive: Boolean!
  supportedCurrencies: [String!]!
  defaultCurrency: String!
  supportsAccountLookup: Boolean!   # NEW
}
```

`supportsAccountLookup` is derived, not stored: `true` iff the biller has a
`BillerEndpoint` row with `endpointType: "LOOKUP"` — the same endpoint type
`billerService.lookupAccount()` (which backs the existing
`billerAccountLookup` query, used today during bill payment) already
requires and falls back to a `notConfigured` result when missing. The
`availableBillers` resolver's Prisma query includes
`endpoints: { where: { endpointType: "LOOKUP" }, select: { id: true } }`
and maps `supportsAccountLookup: b.endpoints.length > 0`. No new field is
stored on `Biller`, and no admin UI change is needed — this reuses whatever
endpoints are already configured via the existing per-biller endpoint
manager (`app/(dashboard)/mobile-banking/billers/[id]/endpoint-dialog.tsx`).

---

## Mobile Design

### `BeneficiaryRepository` changes

`createBeneficiary`/`updateBeneficiary` gain an optional `confirmationToken`
parameter forwarded into the `input` map when present. No new exception
type or error-parsing plumbing is needed: `mutate()`
(`base_repository.dart:80`) already rethrows whatever
`FlutterGraphqlClient.runMutation()` throws, and that path already throws
`ApiError` for any GraphQL error response, with `ApiError.code` and
`ApiError.extensions` already populated generically from
`extensions.code`/`extensions` on the first error entry
(`api_error.dart:246`, confirmed already in place). So `CONFIRMATION_REQUIRED`
just needs to be caught as a specific `ApiError.code` value where it's
handled — no changes to `api_error.dart` or `base_repository.dart` at all.

### `DynamicAddBeneficiaryController` changes

`saveBeneficiary()` simplifies to a single path for every type:

```dart
Future<void> saveBeneficiary() async {
  if (!(formKey.currentState?.validate() ?? false)) return;
  await _doSave(overrideName: null, confirmationToken: null);
}
```

`_doSave()` gains a `confirmationToken` parameter, passed straight through
to the repository call, and catches `ApiError` to check for the
`CONFIRMATION_REQUIRED` code:

```dart
Future<void> _doSave({
  required String? overrideName,
  required String? confirmationToken,
}) async {
  try {
    setLoading(true);
    // ... existing name resolution unchanged ...
    // ... call createBeneficiary/updateBeneficiary with confirmationToken ...

    Get.back(result: true);
    CustomSnackBar.success(...);
  } on ApiError catch (e) {
    setLoading(false);
    if (e.code == 'CONFIRMATION_REQUIRED') {
      final lookedUpName = e.extensions?['lookedUpName'] as String?;
      final accountNumber = e.extensions?['accountNumber'] as String;
      final token = e.extensions?['confirmationToken'] as String;
      final chosenName = nameController.text.trim().isNotEmpty
          ? nameController.text.trim()
          : (lookedUpName ?? '');
      unawaited(
        Get.dialog(
          BeneficiaryConfirmationDialog(
            found: lookedUpName != null,
            accountNumber: accountNumber,
            type: selectedType.value,
            accountName: lookedUpName,
            nickname: chosenName,
            onConfirm: () {
              Get.back();
              unawaited(_doSave(
                overrideName: lookedUpName,
                confirmationToken: token,
              ));
            },
          ),
        ),
      );
      return;
    }
    // ... existing error handling unchanged for every other ApiError ...
  } catch (e) {
    // ... existing error handling unchanged ...
  } finally {
    setLoading(false);
  }
}
```

The `isInternal` branch, the standalone `_validateAndConfirm()` method, and
the "account unchanged on edit" client-side check are all removed — the
server now owns that decision (see "account unchanged" note above).

### `BeneficiaryConfirmationDialog` changes

The dialog already carries `accountName` and `nickname` as separate fields
(from the superseded design). Its copy changes from the current
bank/wallet-specific wording to a type-agnostic **"Save `[accountName]`
(`[accountNumber]`) as `[nickname]`?"**, falling back to just
**"Save `[accountName]` (`[accountNumber]`)?"** when `nickname == accountName`
(i.e. the user didn't type a custom name, so there's nothing to
distinguish). The not-found state is unchanged from the superseded design
(red icon, "Account Not Found", account number shown, close-only) —
reachable now for every type instead of just bank/wallet, since the server
throws a plain `BAD_USER_INPUT` error for "not found" rather than
`CONFIRMATION_REQUIRED`, which the existing generic error handling already
surfaces as a snackbar; **no dialog is shown for not-found under this
design** (this is a behavior change from the superseded spec — see Error
Handling below).

---

## Data Flow

Example: saving a new `LWB_POSTPAID` biller beneficiary with account
`1234567` and a custom nickname `"Mom's Water"`.

```
Mobile: createBeneficiary(input: {
  beneficiaryType: "LWB_POSTPAID", accountNumber: "1234567",
  name: "Mom's Water", ...
})  // no confirmationToken
  ↓
Backend: shape check passes → resolveBeneficiaryLookup finds LWB_POSTPAID
  has supportsAccountLookup=true → calls billerAccountLookup →
  { found: true, lookedUpName: "Jane Banda" }
  ↓
No token in request → throws CONFIRMATION_REQUIRED with
  { lookedUpName: "Jane Banda", accountNumber: "1234567", confirmationToken }
  (nothing saved)
  ↓
Mobile: mutate() rethrows ApiError(code: "CONFIRMATION_REQUIRED", ...) →
  controller catches it, shows dialog: "Save Jane Banda (1234567) as
  Mom's Water?"
  ↓
  ┌─ User taps Confirm ──────────────┐   ┌─ User taps Cancel ─────┐
  │ Mobile resubmits createBeneficiary│   │ Dialog closes, nothing │
  │ with the same input +             │   │ else happens — user is │
  │ confirmationToken                 │   │ back on the form       │
  │  ↓                                │   └────────────────────────┘
  │ Backend: verifyConfirmationToken  │
  │ matches userId+type+accountNumber,│
  │ not expired → skip lookup → save  │
  │ with name = "Mom's Water"         │
  │  (user's typed name wins)         │
  └────────────────────────────────────┘
```

---

## Files Changed

| Repo | File | Change |
|---|---|---|
| service_manager | `lib/services/beneficiary-lookup.ts` | **Create** — shared `resolveBeneficiaryLookup()` |
| service_manager | `lib/services/beneficiary-confirmation-token.ts` | **Create** — sign/verify confirmation token |
| service_manager | `lib/graphql/schema/resolvers/beneficiary.ts` | Add lookup+confirm block to `createBeneficiary`/`updateBeneficiary` |
| service_manager | `lib/graphql/schema/resolvers/billers.ts` | Add `supportsAccountLookup` to `availableBillers` mapping |
| service_manager | `lib/graphql/schema/typeDefs/mobileUser.ts` | Add `confirmationToken` to `BeneficiaryInput` |
| service_manager | `lib/graphql/schema/typeDefs/billers.ts` | Add `supportsAccountLookup: Boolean!` to `BillerInfo` |
| fhdmobile | `lib/dynamic/repositories/beneficiary_repository.dart` | Add `confirmationToken` param to create/update |
| fhdmobile | `lib/dynamic/controllers/beneficiaries/dynamic_add_beneficiary_controller.dart` | Simplify `saveBeneficiary()`, remove `_validateAndConfirm()`/`isInternal` branch, catch `ApiError` with `code == 'CONFIRMATION_REQUIRED'` in `_doSave()` |
| fhdmobile | `lib/dynamic/components/dialogs/beneficiary_confirmation_dialog.dart` | Generalize copy to "save as" phrasing for all types |

---

## Error Handling

- **Not found** (lookup ran, account doesn't exist): server throws
  `BAD_USER_INPUT` directly, no `CONFIRMATION_REQUIRED`, no token. Mobile's
  existing generic error handling shows this as a snackbar/error message —
  no confirmation dialog, no override, matching the no-override precedent
  from the superseded design (its not-found dialog state had no confirm
  button either; this design just skips straight to the equivalent
  end-state without a modal).
- **Lookup service unreachable/errors** (ESB timeout, core banking down):
  propagates as `internal()`, same as any other resolver failure today —
  hard block, "try again" message, no save. Matches today's client-side
  behavior when `validateBeneficiary` throws.
- **No lookup available for this type** (`EXTERNAL_BANK`, `EXTERNAL_WALLET`,
  `SELF`, `REGISTER_GENERAL`, or a biller with `supportsAccountLookup !==
  true`): `resolveBeneficiaryLookup` returns `null`, save proceeds
  immediately with no confirmation step — unchanged from today's behavior
  for those types.
- **Expired / mismatched / missing token on a resubmit**:
  `verifyConfirmationToken` returns `null`, treated identically to "no
  token was sent" — server re-runs the lookup and throws a fresh
  `CONFIRMATION_REQUIRED` rather than a hard error. A user who sits on the
  dialog past the 10-minute expiry just sees the same confirmation prompt
  again on next confirm, not a confusing failure.
- **`updateBeneficiary` with unchanged account number**: lookup skipped
  entirely (server-side equivalent of the "account unchanged" optimization
  the mobile controller has today), save proceeds directly.

---

## Known Gaps

**External Bank / External Wallet have no verification today.** FDH has no
integration into other banks' or other mobile-money providers' systems —
`bankAccountLookup`/`walletAccountLookup` (which the mobile UI's naming
might suggest cover this) actually both verify FDH's *own* accounts, not
external ones. So `EXTERNAL_BANK`/`EXTERNAL_WALLET` beneficiaries continue
to save directly with no confirmation step under this design, identical to
today's actual behavior — this spec closes the gap for every type that
*can* be verified (FDH bank/wallet, lookup-capable billers), not every type
that exists. Closing this one would require a new interbank/RTGS or
inter-provider lookup integration — out of scope here (see Out of Scope).

Biller lookup coverage itself has no equivalent gap: since
`supportsAccountLookup` is derived from existing `BillerEndpoint` rows
rather than a new flag, any biller that already has a working `LOOKUP`
endpoint (confirmed today for at least the water boards and MASM, via
their use in bill payment) gets verification automatically, with no
rollout step required.

---

## Out of Scope

- Building a new interbank/RTGS or inter-provider lookup integration to
  verify `EXTERNAL_BANK`/`EXTERNAL_WALLET` beneficiaries — see Known Gaps.
  Those types keep saving unverified, same as today.
- Refactoring the existing standalone `validateBeneficiary` mutation to use
  the new `resolveBeneficiaryLookup()` helper — left as-is, still available
  for any other caller; only `createBeneficiary`/`updateBeneficiary` use
  the new helper.
- Transaction-success-screen "Save as Beneficiary" — unchanged, out of
  scope, same as the superseded design.
- `SelectBeneficiaryScreen`, `BeneficiaryPickerDialog`, or any other screen
  that reads beneficiaries — unchanged, this spec only touches the
  create/update write path.

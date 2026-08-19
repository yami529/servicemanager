# T15 — QA Test Plan: `IspService.resolveProvider()` Edge Cases

**Status**: Ready for execution
**Date**: 2026-07-01
**Owner**: qa-reviewer
**Parent plan**: `docs/exec-plans/active/isp-provider-module.md` (T15, depends on T3, T4)
**Design reference**: `docs/implementation-plans/isp-provider-module.md` — "Edge cases & error
handling" section (items 3, 4, 6, 7 map directly to `resolveProvider()`; items 1/2/5 belong
to `BillerService.executeEndpoint()`/admin data entry and are out of scope for this plan,
noted only where they intersect)

## Scope

Unit/integration tests for `IspService.resolveProvider(msisdn, region?)`
(`lib/services/isp/isp-service.ts`), its interaction with `ProviderCacheService`
(`lib/services/isp/provider-cache-service.ts`), and the underlying `normalizePhoneNumber`
(`lib/utils/phone.ts`). Out of scope: `AirtimeService.validateNumber()` rewiring (T7),
`availableProviders` GraphQL resolver (T6), admin CRUD (follow-up).

## Test data assumptions

Tests assume seed data equivalent to T11 (AIRTEL_MW, TNM_MW) plus additional
fixture rows created per-test as noted. Where a test requires data not in the
default seed (e.g. an inactive provider, overlapping prefixes), the test's
"Setup" section creates it directly via Prisma in a transaction/rollback or a
dedicated test DB, and cleans up after.

---

## 1. Happy path — resolved

### TC-01 — Active provider, active prefix, in-region match
- **Setup/Preconditions**: `Provider` AIRTEL_MW (`region: "malawi"`, `isActive: true`,
  `sortOrder: 0`) with `ProviderPrefix { prefix: "99", minLength: 9, maxLength: 9,
  isActive: true }`.
- **Steps**: Call `IspService.resolveProvider("0991234567", "malawi")`.
- **Expected Result**: `{ status: "resolved", provider: <AIRTEL_MW row>, normalized:
  "+265991234567" }`. `provider.prefixes` only contains active prefixes (per the
  `where: { isActive: true }` include).
- **Priority**: P0

### TC-02 — Already-E.164-formatted input
- **Setup**: Same as TC-01.
- **Steps**: Call `resolveProvider("+265991234567", "malawi")`.
- **Expected Result**: Same `resolved` result as TC-01 — `normalizePhoneNumber` is a no-op
  when the input already starts with `+`.
- **Priority**: P1

---

## 2. Provider inactive — the primary bug fix under test

### TC-03 — Prefix matches, but parent `Provider.isActive: false`
- **Setup**: `Provider` TNM_MW (`region: "malawi"`, `isActive: false`) with
  `ProviderPrefix { prefix: "88", minLength: 9, maxLength: 9, isActive: true }`.
- **Steps**: Call `resolveProvider("0881234567", "malawi")`.
- **Expected Result**: `{ status: "provider_inactive", provider: <TNM_MW row>, normalized:
  "+265881234567" }`. Critically:
  - `status` is `"provider_inactive"`, NOT `"resolved"` and NOT `"unrecognized"`.
  - `provider` is populated (not `null`/`undefined`) — the caller (e.g.
    `AirtimeService.validateNumber()`) needs `provider.displayName`/`provider.mno` to build
    a specific message like `"TNM is temporarily unavailable"` rather than a generic
    "invalid number" error.
  - This is the regression test for the bug this module replaces: assert the result is
    NOT the old `AirtimeService.validateNumber()` behavior of `isValid: true` with an
    undefined provider.
- **Priority**: P0 (this is the headline fix — any regression here is a shippability
  blocker for T15/T4)

### TC-04 — Inactive provider takes precedence over a later active provider's overlapping prefix
- **Setup**: TNM_MW (`isActive: false`, `sortOrder: 0`, prefix `"88"`) and a second
  fixture provider (`isActive: true`, `sortOrder: 1`, prefix `"8"`, `minLength: 9,
  maxLength: 9`) — i.e. a shorter, active prefix from a different provider that would
  also match the same digits if the inactive one weren't checked first.
- **Steps**: Call `resolveProvider("0881234567", "malawi")`.
- **Expected Result**: `provider_inactive` for TNM_MW — `sortOrder` ordering means the
  first matching prefix wins regardless of the matched provider's `isActive` state; the
  loop does not "fall through" to the next provider on an inactive match. Confirms the
  code path at `isp-service.ts:64-71` (returns immediately on first prefix match, branches
  on `provider.isActive`, does not `continue` to try other providers).
- **Priority**: P1 — this is real behavior worth pinning down explicitly since it's not
  obvious from reading the design doc alone; if this is not the desired behavior it
  should be a product decision, not an accidental consequence of loop order.

---

## 3. Unrecognized — no prefix match at all

### TC-05 — Digits don't match any provider's prefix in-region
- **Setup**: Seed data as in TC-01/TC-03 (AIRTEL `"99"`, TNM `"88"`).
- **Steps**: Call `resolveProvider("0771234567", "malawi")` (prefix `"77"`, unseeded).
- **Expected Result**: `{ status: "unrecognized", normalized: "+265771234567" }`. No
  `provider` key present (or `undefined`) — assert the shape matches the discriminated
  union exactly (no leftover `provider: null` from a prior implementation).
- **Priority**: P0

---

## 4. Prefix boundary conditions (`minLength`/`maxLength`)

### TC-06 — Local digits exactly at `minLength`
- **Setup**: `ProviderPrefix { prefix: "99", minLength: 9, maxLength: 9 }`.
- **Steps**: Local digits = 9 digits starting with `99` (e.g. `991234567`).
- **Expected Result**: `resolved` (inclusive boundary — `matchesPrefix` uses `<`, not
  `<=`, for the min check, so length === minLength passes).
- **Priority**: P1

### TC-07 — Local digits one digit under `minLength`
- **Steps**: 8-digit local digits starting with `99` (e.g. `99123456`).
- **Expected Result**: `unrecognized` (assuming no other prefix/length combination
  matches 8-digit numbers) — `matchesPrefix` returns `false` since `8 < 9`.
- **Priority**: P1

### TC-08 — Local digits exactly at `maxLength`
- **Setup**: Same prefix, `maxLength: 9`.
- **Steps**: 9-digit local digits starting with `99`.
- **Expected Result**: `resolved` (inclusive boundary, same digits as TC-06 when
  min===max — if testing a prefix with a genuine min/max range, e.g. `minLength: 9,
  maxLength: 10`, use a distinct 10-digit case here).
- **Priority**: P1

### TC-09 — Local digits one digit over `maxLength`
- **Steps**: 10-digit local digits starting with `99` against `maxLength: 9`.
- **Expected Result**: `unrecognized` — `matchesPrefix` returns `false` since `10 > 9`.
- **Priority**: P1

### TC-10 — `minLength`/`maxLength` both `null`
- **Setup**: `ProviderPrefix { prefix: "99", minLength: null, maxLength: null }`.
- **Steps**: Any digit count starting with `99` (e.g. `9`, `9912345678901`).
- **Expected Result**: `resolved` in both cases — confirms `matchesPrefix`'s `!= null`
  guards correctly treat unset bounds as "no constraint," per design (prefix-only rows
  are legal per the nullable schema columns).
- **Priority**: P2 — worth confirming since an unbounded prefix is a plausible admin
  data-entry state (min/max left blank) and a bug here would silently over-match.

---

## 5. Overlapping prefixes / `sortOrder` precedence (data-integrity risk)

### TC-11 — Prefix substring across two providers, same region — `sortOrder` decides
- **Setup**: Provider A (`sortOrder: 0`, prefix `"9"`, no length bounds), Provider B
  (`sortOrder: 1`, prefix `"99"`, `minLength/maxLength: 9`) — B's prefix is a strict
  superset-match of digits that A's shorter prefix also matches.
- **Steps**: Call `resolveProvider` with a 9-digit number starting `99...`.
- **Expected Result**: Resolves to Provider A (lower `sortOrder` wins, since the loop
  iterates `providers` ordered by `sortOrder asc` and returns on first match — Provider
  B is never reached even though its prefix is arguably the more specific match).
- **Priority**: P0 — flag as a **data-integrity risk**: prefix specificity does not
  drive precedence, only `sortOrder` (an arbitrary admin-set field) does. A more specific
  prefix (`"99"`) losing to a less specific one (`"9"`) purely because of `sortOrder`
  is a plausible real-world misconfiguration (e.g. seed/admin adds providers in the
  wrong order, or reorders one provider without checking prefix overlap). Recommend:
  (a) a seed-time/admin-save-time validation that warns on overlapping active prefixes
  across providers in the same region (this is explicitly called out as unresolved in
  the design doc's edge case #6 — "not DB-enforceable... handle at the admin-form
  level" — but no such validation exists in the codebase yet, only documented intent),
  or (b) change matching to prefer longest-prefix-match regardless of `sortOrder`. Either
  is a product decision outside this test plan's authority to make, but it should not
  ship unflagged.

### TC-12 — Reversed `sortOrder` — confirm precedence is genuinely order-driven, not
  prefix-length-driven
- **Setup**: Same as TC-11 but swap `sortOrder` (A: `1`, B: `0`).
- **Steps**: Same input as TC-11.
- **Expected Result**: Resolves to Provider B this time — proves the precedence rule is
  purely `sortOrder`, confirming TC-11's risk is real and not a false positive from
  incidental prefix-length tie-breaking elsewhere in the code.
- **Priority**: P1 (paired with TC-11 as proof, not a separate risk)

---

## 6. Cross-region ambiguity / region parameter handling

### TC-13 — Same local digits valid in one region, not the other
- **Setup**: AIRTEL_MW (`region: "malawi"`, prefix `"99"`). No `mozambique`-region
  provider seeded with prefix `"99"`.
- **Steps**: Call `resolveProvider("991234567", "mozambique")` (explicit region param).
- **Expected Result**: `unrecognized` (or `resolved`/`provider_inactive` against
  whatever genuinely-seeded Mozambique provider matches `"99"`, if one exists) — the
  `malawi` AIRTEL row must NOT leak into a `mozambique`-region lookup. Assert the
  Prisma query's `where: { region: resolvedRegion }` is actually scoping correctly (this
  is the most basic region-isolation guarantee and should never silently cross regions).
- **Priority**: P0

### TC-14 — Explicit `region` param overrides configured default
- **Setup**: `ConfigurationService.getRegion()` mocked/configured to return `"malawi"`.
- **Steps**: Call `resolveProvider("821234567", "mozambique")` (explicit override).
- **Expected Result**: Resolution runs against `mozambique` data/country code (`+258`),
  not `malawi` — confirms the `region ?? await ConfigurationService.getRegion()` fallback
  in `isp-service.ts:54` only applies when `region` is omitted, and an explicit
  `undefined`/omitted call is required to trigger the fallback (verify the boundary:
  passing `region` as `undefined` explicitly vs. simply not passing the argument should
  behave identically).
- **Priority**: P1

### TC-15 — Omitted `region` falls back to `ConfigurationService.getRegion()`
- **Setup**: Mock `ConfigurationService.getRegion()` to return `"mozambique"`.
- **Steps**: Call `resolveProvider("821234567")` (no region argument).
- **Expected Result**: Resolves against Mozambique data — confirms the fallback path is
  actually exercised, not just present in code.
- **Priority**: P1

### TC-16 — `getRegion()` DB lookup failure silently defaults to `malawi` (known risk,
  not a bug to fix here)
- **Setup**: Simulate `ConfigurationService.get("region")` throwing (e.g. DB
  unavailable). Confirm `process.env.APP_REGION` is unset in the test environment.
- **Steps**: Call `resolveProvider("821234567")` (no explicit region) while the
  underlying settings lookup fails.
- **Expected Result**: Per `configuration-service.ts:126-140`, `getRegion()` catches the
  error, logs `"...may be misrouted"`, and returns `DEFAULT_REGION` (`"malawi"`) unless
  `APP_REGION` env is set. `resolveProvider` therefore silently resolves the number
  against **Malawi** prefixes/country-code stripping even if the deployment is actually
  Mozambique. **Flag as a known consistency/config risk, not a regression to fix in
  T15** — the fallback behavior is intentional and pre-existing (shared with
  `normalizePhoneNumberAsync`), but a production Mozambique deployment with a transient
  settings-DB outage and no `APP_REGION` env var set would silently misresolve every
  number during the outage window. Recommend confirming `APP_REGION` is set as a
  required env var in the Mozambique deployment's runbook/`.env.example`, since this
  module makes the existing risk more consequential (previously only affected core-
  banking routing; now also affects provider/MNO resolution).
- **Priority**: P2 (operational/deployment-config risk, not a code defect)

---

## 7. Prefix-level `isActive: false` (partial deactivation)

### TC-17 — One prefix row inactive, sibling prefix (same provider) active
- **Setup**: AIRTEL_MW (`isActive: true`) with two prefixes: `{ prefix: "99", isActive:
  true }` and `{ prefix: "31", isActive: false }` (e.g. a ported/retired range).
- **Steps**: Call `resolveProvider` with digits starting `31...`.
- **Expected Result**: `unrecognized` — the inactive prefix must be excluded by the
  `include: { prefixes: { where: { isActive: true } } }` filter (`isp-service.ts:60`),
  so it never reaches `matchesPrefix` at all, even though the parent `Provider` is
  active. Confirm this is NOT conflated with `provider_inactive` (that status is
  reserved for provider-level deactivation, per TC-03).
- **Priority**: P0 — this is a distinct code path (query-level filter) from TC-03
  (application-level `provider.isActive` branch) and both need independent coverage.

### TC-18 — Same provider, active prefix, still resolves normally
- **Setup**: Same as TC-17.
- **Steps**: Call `resolveProvider` with digits starting `99...`.
- **Expected Result**: `resolved` against AIRTEL_MW, with `provider.prefixes` containing
  only the `"99"` row (the inactive `"31"` row must not appear in the returned
  `provider.prefixes` array either, since the Prisma `include` filters it at the query
  level, not just at match time) — assert on the shape of `provider.prefixes`, not just
  the top-level `status`.
- **Priority**: P1

---

## 8. Cache / live-data consistency (known consistency-window risk, not a bug)

### TC-19 — `resolveProvider()` sees a provider deactivation immediately; cache does not
- **Setup**: AIRTEL_MW `isActive: true`. Prime `ProviderCacheService.getByRegion("malawi")`
  so the active-provider list is cached (TTL 600s per `PROVIDER_TTL`). Then flip
  AIRTEL_MW to `isActive: false` directly via Prisma (simulating an admin-UI edit) without
  calling `ProviderCacheService.invalidate("malawi")`.
- **Steps**:
  1. Call `ProviderCacheService.getByRegion("malawi")` — assert AIRTEL_MW is present
     (still cached as active).
  2. Call `IspService.resolveProvider("0991234567", "malawi")` — assert result is
     `provider_inactive` (bypasses cache, reads Prisma directly, per the doc comment at
     `isp-service.ts:46-48`).
- **Expected Result**: The two calls disagree during the TTL window — this is
  **expected, documented behavior**, not a bug. **Flag explicitly** as a known
  consistency-window risk for whoever builds T6 (`availableProviders` GraphQL query,
  in parallel): a caller that lists providers via `availableProviders` (cache-backed)
  and then attempts to resolve/act on one via `resolveProvider` (cache-bypassing) could
  see a provider offered as available that then reports `provider_inactive` moments
  later, for up to `PROVIDER_TTL` (600s) after an admin deactivates it. Recommend T6/T9
  either (a) call `ProviderCacheService.invalidate(region)` from whatever admin mutation
  flips `Provider.isActive`, or (b) document the up-to-10-minute propagation delay as
  acceptable UX (a brief "provider unavailable" error after selection is a much smaller
  problem than the `provider_inactive` bug this whole module fixes, but it should be a
  conscious choice, not an oversight).
- **Priority**: P2 (risk flag / cross-task coordination note for T6, not blocking T15)

### TC-20 — Cache invalidation clears stale entry
- **Setup**: Same priming as TC-19.
- **Steps**: Call `ProviderCacheService.invalidate("malawi")`, then
  `ProviderCacheService.getByRegion("malawi")` again.
- **Expected Result**: Second call misses cache, re-queries Prisma, and correctly omits
  the now-inactive AIRTEL_MW (cache's Prisma query has `where: { isActive: true }` at
  `provider-cache-service.ts:20`). Confirms the invalidation path works when a future
  admin mutation does call it (supports the TC-19 recommendation).
- **Priority**: P2

### TC-21 — Redis unavailable — cache falls back to Prisma without throwing
- **Setup**: Point `redis` client at an unreachable host, or mock `redis.get`/`redis.setex`
  to throw.
- **Steps**: Call `ProviderCacheService.getByRegion("malawi")`.
- **Expected Result**: Both `try/catch` blocks in `getByRegion` swallow the Redis error
  and the call still returns live Prisma data — confirms Redis is a non-fatal
  optimization layer, not a hard dependency, for the caching path (distinct from
  `resolveProvider`, which never touches Redis at all).
- **Priority**: P1 — this is an availability concern (if Redis errors were NOT swallowed,
  a Redis outage would break `availableProviders` entirely, not just degrade performance).

---

## 9. Malformed / international-format input to `normalizePhoneNumber`

Reference: `lib/utils/phone.ts`. `resolveProvider` calls `normalizePhoneNumber(msisdn,
resolvedRegion)` synchronously before prefix matching, so any gap here directly affects
`toLocalDigits`'s country-code stripping and, downstream, prefix matching correctness.

### TC-22 — Leading zero, local format (baseline, already covered above but restated for
  completeness)
- **Steps**: `resolveProvider("0991234567", "malawi")`.
- **Expected Result**: Normalizes to `+265991234567` (leading `0` stripped, `265`
  prepended). Covered by TC-01.
- **Priority**: P1

### TC-23 — Double leading zero — normalization bug risk
- **Steps**: `resolveProvider("00991234567", "malawi")`.
- **Expected Result to verify**: `normalizePhoneNumber` only strips a single leading `0`
  (`cleaned.startsWith("0") ? "+265" + cleaned.slice(1) : ...`), so `"00991234567"`
  becomes `"+2650991234567"` — an 11-digit local-digit string with a spurious leading
  `0`, which will not match any real prefix and resolve to `unrecognized` even though a
  human would read this as a data-entry typo for a valid number. **This is a real gap**:
  assert the actual (buggy) output equals `"+2650991234567"` to pin down current
  behavior, then flag as a LOW-priority input-validation improvement (either reject
  numbers with unexpected leading-zero counts before normalization, or strip all
  leading zeros) — not a `resolveProvider` bug per se, but a `normalizePhoneNumber`
  gap this module now depends on more heavily than before.
- **Priority**: P2 (correctness gap in a shared dependency, low blast radius — worst
  case is an incorrectly `unrecognized` result, not a misrouted/wrong-provider match)

### TC-24 — `+` prefix already present, with spaces
- **Steps**: `resolveProvider("+265 99 123 4567", "malawi")`.
- **Expected Result**: `cleaned = phone.trim().replace(/\s+/g, "")` strips all internal
  whitespace before the `+`-check, so this normalizes identically to TC-01/TC-02
  (`+265991234567`) and resolves the same way.
- **Priority**: P1

### TC-25 — Wrong-country-code input for the requested region (no cross-check)
- **Steps**: `resolveProvider("+258991234567", "malawi")` (a Mozambique-formatted
  E.164 number, but region param says `"malawi"`).
- **Expected Result to verify**: Because `cleaned.startsWith("+")` short-circuits in
  `normalizePhoneNumber`, the number is returned as-is (`+258991234567`) with no
  country-code correction. Then `toLocalDigits` strips `"265"` (the `malawi`
  country code) — which this string does NOT start with — so `localDigits` becomes the
  full string `"258991234567"` (12 digits) unchanged. This will not match any
  Malawi prefix (`minLength`/`maxLength` on real prefixes, e.g. 9, will exclude a
  12-digit string) and correctly falls through to `unrecognized` **by accident of
  length mismatch, not by explicit validation**. **Flag as a data-integrity/input-
  validation gap**: there's no explicit check that an E.164 input's country code
  matches the requested/configured region; today it happens to fail closed (produces
  `unrecognized` rather than a false match) only because Malawi and Mozambique country
  codes/lengths differ enough that a collision is unlikely, not because of a designed
  safeguard. Recommend a follow-up: validate `+<countryCode>` against
  `resolvedRegion` explicitly and return a distinct error (e.g. a fourth-ish
  `"region_mismatch"`-style outcome, or at minimum log a warning) rather than relying on
  incidental non-match. Not blocking for T15 sign-off, but should be tracked.
- **Priority**: P2

### TC-26 — Empty / null / undefined input
- **Steps**: `resolveProvider("", "malawi")`, `resolveProvider(null as any, "malawi")`.
- **Expected Result**: `normalizePhoneNumber` returns `""` for falsy input
  (`if (!phone) return ""`); `toLocalDigits("", "malawi")` returns `""`; no prefix's
  `startsWith("")` — actually **every** prefix's `"".startsWith(prefix.prefix)` is
  `false` for any non-empty `prefix.prefix`, so this correctly falls through to
  `unrecognized`. Confirm no exception is thrown for empty/null/undefined input (GraphQL
  layer should ideally reject this before it reaches `IspService`, but `resolveProvider`
  itself should not crash).
- **Priority**: P1 — a thrown exception here (rather than a clean `unrecognized`) would
  be a availability/robustness issue for any caller that doesn't pre-validate input.

### TC-27 — Non-numeric characters embedded in input
- **Steps**: `resolveProvider("099-123-4567", "malawi")` or `resolveProvider("099abc4567",
  "malawi")`.
- **Expected Result to verify**: `normalizePhoneNumber` only strips whitespace, not
  hyphens/letters/other punctuation — `"099-123-4567"` normalizes to
  `"+265099-123-4567"` (hyphens preserved), which will not match any prefix's numeric
  `startsWith` check and falls through to `unrecognized`. Confirm this is the actual
  behavior (fails closed, no crash) — flag as a LOW input-sanitization gap since a
  caller could get an unhelpful `unrecognized` for what's arguably a formatting typo
  rather than a genuinely unrecognized network, but this doesn't reach the severity of
  the `provider_inactive` bug this module fixes.
- **Priority**: P3

---

## 10. Related pre-existing data-integrity gap (context, not directly `resolveProvider`)

### Note — T10's `endpointId` audit findings as a parallel "silent misconfiguration" class
Per `docs/exec-plans/active/t10-audit-findings.md`, 6 live `WorkflowStep` rows are
`HARD_BROKEN` today due to a missing `config.parameterMapping.endpointId`, and 9 more are
in a `DEGRADED_FALLBACK` state — both are *admin-data-entry gaps* that fail silently (or
degrade silently) rather than being caught at save time. This is not a `resolveProvider()`
defect, but it is the same *category* of risk this test plan repeatedly flags for the
`Provider`/`ProviderPrefix` tables: **nothing currently prevents an admin from saving a
`Provider` row with `hasAirtimeApi: true` but a null `billerId`/`postEndpointId`** (design
doc edge case #5), or with overlapping active prefixes across providers (TC-11/TC-12),
the same way nothing prevented the `endpointId`-less `WorkflowStep` rows from being
saved. Recommend, as a cross-cutting follow-up (not scoped to T15 itself): a shared
admin-form-validation pattern (or a periodic audit script mirroring
`scripts/audit-workflow-step-endpoints.ts`) that checks `Provider`/`ProviderPrefix`
data-integrity invariants (no null FK when `hasAirtimeApi: true`; no overlapping active
prefixes in the same region) the same way T10 did retroactively for workflow steps —
better to catch this class of gap before rollout than to need a T10-style forensic audit
after providers are live in production.
- **Priority**: P2 (process/tooling recommendation, not a test case with a pass/fail
  verdict)

---

## Summary — Priority Rollup

| Priority | Count | Test Case IDs |
|---|---|---|
| P0 | 6 | TC-01, TC-03, TC-05, TC-11, TC-13, TC-17 |
| P1 | 13 | TC-02, TC-04, TC-06, TC-07, TC-08, TC-09, TC-12, TC-14, TC-15, TC-18, TC-21, TC-22, TC-24, TC-26 |
| P2 | 7 | TC-10, TC-16, TC-19, TC-20, TC-23, TC-25, T10-cross-reference note |
| P3 | 1 | TC-27 |

## Highest-priority risk

The single highest-priority finding is **TC-11/TC-12: `sortOrder`, not prefix
specificity, determines which provider wins an overlapping-prefix match**, and there is
currently no DB constraint, seed-time check, or admin-save-time validation preventing two
providers in the same region from having genuinely ambiguous active prefixes (the design
doc's own edge case #6 acknowledges this is "not DB-enforceable" and punts to an
admin-form warning that does not yet exist in the codebase). Combined with TC-19/TC-20's
cache-vs-live consistency window and the T10 precedent of silent admin-data-entry gaps
going undetected until a forensic audit, this points to a broader pattern worth
addressing before production rollout: nothing currently validates `Provider`/
`ProviderPrefix` data integrity at write time, so a single admin mistake (wrong
`sortOrder`, overlapping prefix, or a `hasAirtimeApi: true` row with no `postEndpointId`)
would silently and correctly resolve to the *wrong* provider rather than erroring —
functionally worse than today's `unrecognized`/`provider_inactive` cases because it would
be found by users, not tests. Recommend prioritizing either a longest-prefix-match
fallback rule or a hard admin-form-level validation before this module is used for live
airtime purchases (T8).

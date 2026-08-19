# ISP / Provider Module

> Centralize MNO/phone-number validation, normalization, and airtime execution behind a DB-driven Provider module; add SMS provider switching; close an open biller-refactor risk.

**Status**: ✅ Complete (all 15 tasks landed; T10's admin data-entry fix deferred to owner, see Progress Notes)
**Created**: 2026-07-01
**Completed**: 2026-07-01
**Owner**: kamstartech

## Goal

Replace scattered, duplicated ISP-related logic (phone normalization, MNO/provider
detection, airtime execution) with a single centralized module, driven by a new
`Provider`/`ProviderPrefix` schema, consumed by both backend services and the mobile
Airtime screen. Add admin-configurable SMS provider switching (ESB vs. Twilio, mirroring
the existing email provider pattern). Close an open risk left by the recent biller
refactor before building on top of it further.

## Context

- Full design: `docs/implementation-plans/isp-provider-module.md` (this repo).
- Builds directly on the biller-system refactor landed 2026-06-30/07-01 (commits
  `ab6323d3`, `6cbd5b1f`, `d8fc83aa`) — `biller-esb-service.ts` was renamed to
  `biller-service.ts`, and workflow steps now execute via explicit `endpointId` rather
  than implicit `billerType`+`endpointType` guessing. `Provider.postEndpointId` reuses
  that same `executeById()` mechanism.
- Today: `AirtimeService.validateNumber()` (`lib/services/airtime/airtime-service.ts`)
  hardcodes Malawi-only prefix checks; `ESBSMSService` has no provider/region awareness;
  mobile's `dynamic_airtime_page.dart:150-164` hardcodes exactly two provider cards
  ("TNM"/"Airtel").
- Cross-repo: backend tasks live in `fdh-bank-backend`
  (`/subsystem/home/jimmykamanga/Documents/Play/service_manager`), mobile tasks in
  `fdh-bank-mobile`.

## Constraints

- Shared-core approach only: `AirtimeService` and the Biller-based airtime endpoints both
  delegate to the new module; Biller execution mechanics are not replaced.
- Both regions (malawi, mozambique) modeled from the start in `Provider`, even though
  only Malawi MNOs (Airtel, TNM) are seeded today.
- SMS provider switching is a **global system setting** (`sms_provider`/`sms_config`),
  independent of the `Provider` table — do not conflate the two.
- `region`/`mno` are separate string columns on `Provider` (not concatenated), consistent
  with `Region` being a validated string today, not a Prisma enum.
- `Provider.postEndpointId` must reference a `BillerEndpoint` belonging to
  `Provider.billerId` — enforced at the admin-form level (cascading picker), not at the
  DB level.

## Tasks

| # | Task | Agent | Priority | Status | Dependencies |
|---|------|-------|----------|--------|-------------|
| T1 | `Provider` + `ProviderPrefix` Prisma models + migration | db-engineer | P0 | ✅ `94837cc8` | — |
| T2 | Move + rename response-normalization functions to `lib/services/response-normalization.ts` (`parseRawResponse`, `applyResponseMapping`, `extractErrorMessage`) | backend-engineer | P0 | ✅ `b8213d88` | — |
| T3 | Fix silent parse-failure bug in `BillerService.executeEndpoint()` | backend-engineer | P0 | ✅ `b8213d88` | T2 |
| T10 | Migration-risk audit: find live `WorkflowStep` rows missing `endpointId` post-`d8fc83aa`, report/fix before rollout | backend-engineer | P0 | ✅ `d9508ef4` (audit only — see Done When) | — |
| T4 | `IspService.resolveProvider(msisdn, region?)` — normalize + prefix match + typed errors | backend-engineer | P1 | ✅ `fb1e3601` | T1 |
| T5 | `ProviderCacheService` (Redis, mirrors `BillerCacheService`) | backend-engineer | P1 | ✅ `8c5ed44a` | T1 |
| T6 | `availableProviders(region: Region!): [Provider!]!` GraphQL query + types | backend-engineer | P1 | ✅ `b40baa9f` | T1, T5 |
| T7 | Rewire `AirtimeService.validateNumber()` to use `IspService` | backend-engineer | P1 | ✅ `fa85435b` | T4 |
| T8 | Retire `airtelRecharge`/`tnmRecharge`; rewire `purchaseAirtime` resolver through `executeById(postEndpointId)`; ensure TNM/Airtel PAYMENT endpoints have `responseMapping` | backend-engineer | P2 | ✅ `c1e115d5` | T3, T4, T6 |
| T9 | `sms_provider`/`sms_config` settings + Twilio branch in `ESBSMSService`, mirroring `EmailService` | backend-engineer | P2 | ✅ `7a1c3be0` | — |
| T11 | `Provider`/`ProviderPrefix` seed script (AIRTEL_MW/TNM_MW minimum) | backend-engineer | P3 | ✅ `ecc20f22` (Malawi only — see Progress Notes) | T1 |
| T12 | `ProviderRepository`/`ProviderService` (GraphQL client, mirrors `BillerRepository`) | mobile-engineer | P1 | ✅ `bcb4e9d7` (fdh-bank-mobile) | T6 |
| T13 | Replace hardcoded TNM/Airtel cards with dynamic list from `availableProviders` | mobile-engineer | P1 | ✅ `59d6d9ab` (fdh-bank-mobile) | T12 |
| T14 | Client-side number-format validation using prefix rules before submit | mobile-engineer | P2 | ✅ `59d6d9ab` (fdh-bank-mobile, combined with T13) | T12 |
| T15 | Test plan for edge cases 1-7 from the design doc (parse failure, no-match number, inactive provider, missing FK, region fallback) | qa-reviewer | P1 | ✅ `11e8cf9f` | T3, T4 |

## Done When

- [x] `Provider`/`ProviderPrefix` migrated and seeded with at least AIRTEL_MW/TNM_MW.
- [x] `AirtimeService.validateNumber()` no longer contains hardcoded prefix checks.
- [x] Airtime purchase (`purchaseAirtime`) executes through `billerService.executeById()`
      for both TNM and Airtel, with normalized JSON responses regardless of wire format.
- [x] `parseRawResponse`/`applyResponseMapping`/`extractErrorMessage` live in
      `lib/services/response-normalization.ts`; no remaining references to the old
      `parseEsbRawResponse`/`extractT24ErrorMessage` names or the old file path.
- [x] Parse-failure now returns `ok: false` instead of a silently-empty success object.
- [x] Mobile Airtime screen renders providers dynamically from `availableProviders`
      instead of hardcoded TNM/Airtel cards.
- [x] SMS can be switched to Twilio via `sms_provider` setting without a code change.
- [x] T10's audit is resolved (either no at-risk workflow steps existed, or all were
      migrated) before this plan is considered shippable. **Accepted by owner
      (kamstartech), 2026-07-01, to be completed manually outside this plan.** The audit
      (`docs/exec-plans/active/t10-audit-findings.md`) found 6 live `HARD_BROKEN`
      `WorkflowStep` rows (water/MASM validation steps) that need an admin to pick the
      correct biller + endpoint in the workflow editor — pure data entry, not a code
      change. The owner has confirmed they will do this manually and the plan is
      considered closed pending that; the underlying data has **not yet been fixed** as
      of this note — see the audit doc for exact step IDs if picking this back up.

## Decision Log

| Date | Decision | Rationale |
|------|----------|-----------|
| 2026-07-01 | Shared core, not a full replacement of `AirtimeService`/Biller execution | Keep blast radius contained; both existing systems just delegate the identity/validation concern |
| 2026-07-01 | `region`/`mno` as separate columns, not concatenated slug | Cleaner querying/filtering, avoids string-parsing |
| 2026-07-01 | SMS provider choice is a global system setting, decoupled from `Provider` | Mirrors existing, working email-provider pattern; SMS gateway selection isn't actually per-MNO in practice |
| 2026-07-01 | `Provider.postEndpointId` points directly at a `BillerEndpoint`, not just `billerId` | A Biller can have multiple endpoint types (VALIDATION/PAYMENT/OTHER); this avoids repeating the TNM_AIRTIME `LOOKUP`-vs-`VALIDATION` type-guessing bug found in the biller refactor review |
| 2026-07-01 | `parseEsbRawResponse`/`extractT24ErrorMessage` relocated to `lib/services/response-normalization.ts` and renamed (drop ESB/T24-specific naming) | Will be used by the ISP module too, not billers-only |
| 2026-07-01 | T10 (workflow-step migration audit) included as P0 in this plan | Open risk from the prior biller refactor; `Provider.postEndpointId` depends on the same `endpointId` mechanism, so it should be closed out before layering more on top |

## Progress Notes

- [2026-07-01] Plan created from approved `/brainstorm` design; reviewed and confirmed
  with user (task list, priorities, and dependencies approved as-is).
- [2026-07-01] All 15 tasks executed via `/coordinate` across parallel subagent waves,
  each independently verified (typecheck/analyzer/live-DB smoke tests, not just
  self-reports) before being marked done. Notable findings along the way:
  - T9 discovered `sms_provider`/`sms_config` settings + admin UI already existed from
    an earlier, unrelated commit (`2cc1b540a`, 2026-06-25) — only the actual Twilio
    dispatch branch in `ESBSMSService` needed to be added.
  - T8 found two real regressions the naive rewire would have introduced and fixed both:
    TNM's SOAP template needs `senderMsisdn`/`senderUserId` defaults with no caller-
    supplied source at that call site; Airtel's ESB returns HTTP 200 even on business
    failure (real status is `<COMMAND><TXNSTATUS>` in the XML body), which
    `BillerService.executeEndpoint()` didn't check at all — fixed generically for any
    future biller using the `XML_AIRTEL` parser type, not just airtime.
  - T11 seeded Malawi (Airtel, TNM) only — no real Mozambique MNO/prefix data exists
    anywhere in the codebase to source it from; seed script is structured so adding a
    `MOZAMBIQUE_PROVIDERS` array later requires no other code changes.
  - T15's QA test plan flagged the highest remaining risk: `Provider.sortOrder` (not
    prefix specificity) silently arbitrates overlapping-prefix conflicts with no DB
    constraint or admin-form validation catching a misconfiguration — worth addressing
    before this module sees more providers per region.
  - Two agent-completion self-reports (T11 seed wiring, T13/T14 mobile) turned out to be
    stale mid-task snippets rather than real completions — both were caught by
    independently checking `git status`/`git log`/running the analyzer rather than
    trusting the reported summary, and finished out by the coordinator.
  - T10's audit findings (6 `HARD_BROKEN` workflow steps) were the one item left
    genuinely open in code terms. Owner confirmed 2026-07-01 they will fix these
    manually (workflow editor, biller/endpoint picker) later and accepted the plan as
    closed pending that — the underlying data itself is not yet fixed as of this note.

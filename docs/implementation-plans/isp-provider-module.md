# Centralized ISP / Provider Module — Design

## Problem

ISP-related logic (phone normalization, MNO/provider detection, airtime execution) is
currently scattered and duplicated:

- `lib/utils/phone.ts` normalizes numbers per region (malawi/mozambique), but isn't used
  consistently — `AirtimeService` does its own ad-hoc `.replace(/^\+/, "")`, and
  `ESBSMSService.sendSMS()` does no normalization at all.
- Provider/network detection exists in exactly one place, `AirtimeService.validateNumber()`
  (`lib/services/airtime/airtime-service.ts`), as hardcoded Malawi-only prefix checks
  (`99`/`98` → AIRTEL, `88`/`31` → TNM), disconnected from the `Region` type.
- Airtime purchase is duplicated across two systems: the dedicated `AirtimeService` class
  (hand-built XML/SOAP requests) and the DB-driven Biller system (`TNM_AIRTIME`/
  `AIRTEL_AIRTIME` as `Biller` rows with `BillerEndpoint` children).
- Regions are a bare `"malawi" | "mozambique"` union with no modeling of which
  networks/providers exist per region.
- SMS has zero provider/region awareness — one hardcoded ESB gateway for everyone.

## Scope decisions

- **Shared core, not a replacement.** `AirtimeService` and the Biller-based airtime
  endpoints both delegate phone validation/normalization/provider-detection to the new
  module, but keep (well — see "Airtime execution" below) their own execution paths.
- **Both regions modeled now** (malawi + mozambique), not just Malawi, since more
  providers/regions are expected.
- **SMS provider switching is in scope**, but as a **global system setting** (mirrors the
  existing email provider pattern: `ConfigurationService.getEmailProvider()` /
  `getEmailConfig()`), completely decoupled from the per-MNO `Provider` table below — it's
  a deployment-wide choice of gateway (ESB vs. Twilio, etc.), not per-recipient-network
  routing.

## Architecture

```
Prisma:
  Provider        — one row per MNO per region
  ProviderPrefix  — 1:many child of Provider — the validation rule(s) for that provider

Backend services:
  lib/services/isp/isp-service.ts            — IspService
  lib/services/isp/provider-cache-service.ts — Redis cache, same shape as BillerCacheService
  lib/services/response-normalization.ts     — parseRawResponse, applyResponseMapping,
                                                extractErrorMessage (moved here — used by
                                                billers AND the ISP/airtime module, not
                                                billers-only)

GraphQL:
  Query.availableProviders(region: Region): [Provider!]!   — mirrors availableBillers

Consumers:
  AirtimeService.validateNumber()  → IspService.resolveProvider()
  Airtime execution                → billerService.executeById(provider.postEndpointId, params)
  ESBSMSService.sendSMS()          → new sms_provider / sms_config switch (independent of Provider)
  Biller VALIDATION endpoints      → unaffected; keep their own execution
```

## Schema

```
Provider
  id
  region          — "malawi" | "mozambique" (separate column)
  mno             — "AIRTEL" | "TNM" | "VODACOM" | "MOVITEL" etc. (separate column)
  displayName
  hasAirtimeApi   — checkbox; controls visibility on the mobile Airtime screen
  billerId        — FK → Biller — which biller executes the topup
  postEndpointId  — FK → BillerEndpoint — the specific endpoint that executes the topup
                    POST (a Biller can have multiple endpoints of different types —
                    e.g. TNM_AIRTIME has VALIDATION, OTHER (bundles), and PAYMENT — so
                    billerId alone is ambiguous)
  isActive
  sortOrder
  @@unique([region, mno])

ProviderPrefix
  providerId  — FK → Provider
  prefix      — e.g. "99", "88"
  minLength
  maxLength
  isActive
```

Admin UX: picking `billerId` filters the endpoint picker to only that biller's
`BillerEndpoint` rows — same cascading biller→endpoint pattern already built for the
workflow step editor in `d8fc83aa` (BILL_TRANSACTION/VALIDATION steps parsing
`bodyTemplate` for param mapping).

## Response normalization (relocated, generalized)

`lib/services/workflow/utils/response-formatter.ts` currently has `parseEsbRawResponse()`
and `applyResponseMapping()`, imported directly by `BillerService` even though there's no
actual workflow-engine involvement — a backwards dependency for a future microservice
split (a standalone biller-execution service shouldn't need to depend on the workflow
module). Move to `lib/services/response-normalization.ts`, and rename to drop the
now-inaccurate ESB/T24-specific naming since this will be used beyond billers:

- `parseEsbRawResponse` → `parseRawResponse(raw, data, parserType)`
- `applyResponseMapping` — unchanged
- `extractT24ErrorMessage` → `extractErrorMessage`

`workflow/utils/response-formatter.ts` keeps only what's actually workflow-specific
(`formatForDisplay`).

## Airtime execution — retiring the hardcoded builders

Delete `AirtimeService.airtelRecharge()` / `tnmRecharge()`'s hand-built XML/SOAP
templates. Airtime purchase becomes: resolve `Provider` → `billerService.executeById
(provider.postEndpointId, params)` → the same dynamic parse-by-type +
`responseMapping`-driven normalization every other biller already gets. Requires the
TNM/Airtel `PAYMENT` `BillerEndpoint` rows (already seeded with `bodyTemplate` /
`responseParserType: SOAP_TNM` / `XML_AIRTEL`) to have `responseMapping` configured, since
there's no longer a hardcoded fallback to catch missing normalization.

## SMS provider switching

Mirrors the existing email pattern exactly (`lib/services/email/index.ts` +
`ConfigurationService.getEmailProvider()`/`getEmailConfig()`):

- New system settings: `sms_provider` (`"esb"` | `"twilio"`, default `"esb"`) and
  `sms_config` (JSON — e.g. Twilio Account SID/Auth Token/From number).
- `ESBSMSService.sendSMS()` gets an if/else branch matching `EmailService.sendEmail()`'s
  shape: read `sms_provider`, dispatch to a Twilio client or the existing ESB gateway call.

## Integration points

- `AirtimeService.validateNumber()` → `IspService.resolveProvider(msisdn, region)`
  instead of hardcoded `startsWith` prefix checks.
- New GraphQL `availableProviders(region)` resolver — reads `Provider` (active,
  ordered by `sortOrder`) joined with `ProviderPrefix`, mirrors `availableBillers`
  (`resolvers/billers.ts:64`).
- Mobile `dynamic_airtime_*` pages query `availableProviders` to build the provider
  list (only `hasAirtimeApi: true`), and get client-side number-format validation from
  the returned prefix rules before submit.
- Beneficiary type inference (`transaction_success_screen.dart`, currently string-matching
  `billerType` against `"AIRTEL_AIRTIME"`/`"TNM_AIRTIME"`) can eventually key off
  `Provider.mno` instead — nice-to-have cleanup, not required for this to function.

## Edge cases & error handling

1. **Silent parse failure.** `executeEndpoint()` doesn't currently check for parse
   failure — if `responseMapping` is configured but `parseRawResponse()` returns `null`
   (malformed XML/SOAP fault), `applyResponseMapping(null, mapping)` silently produces a
   mostly-empty object while `result.ok` stays `true`. Fix: flip to `ok: false` with an
   explicit "response could not be parsed" error when this happens.
2. **Missing `responseMapping`.** Falls through to raw parsed data today (backward
   compatible for existing billers), but for airtime specifically, once the hardcoded
   builders are gone there's no fallback normalization — should be required at
   seed/admin-save time for airtime endpoints.
3. **Number matches no `ProviderPrefix`.** `resolveProvider()` must return a typed
   "unrecognized number for this region" result, not a silent `provider: null` — this is
   the actual bug in today's `AirtimeService.validateNumber()`, where an unmatched prefix
   leaves `detectedProvider` undefined while `isValid` still reports `true` based on
   length alone.
4. **Prefix matches but provider `isActive: false`.** Distinct error from "invalid
   number" — e.g. "network temporarily unavailable" — so mobile shows the right message.
5. **`hasAirtimeApi: true` with `billerId`/`postEndpointId` null.** Admin data-entry gap;
   should fail loudly with a clear config error at resolution time, not silently go
   nowhere.
6. **Overlapping `ProviderPrefix` ranges** across providers in the same region — not
   DB-enforceable. Handle at the admin-form level: warn if a prefix being saved already
   matches an existing active prefix for a different provider in the same region.
7. **Region determination.** `resolveProvider(msisdn, region?)` defaults to
   `ConfigurationService.getRegion()` when `region` isn't passed explicitly, consistent
   with `normalizePhoneNumberAsync()`'s existing behavior.

## Long-term direction

Explicit goal from stakeholder: eventually split these concerns into microservices.
Design implication carried throughout: keep `IspService` (provider/prefix resolution)
and the biller execution/normalization layer decoupled, talking only through plain data
(a resolved `Provider` record, an `endpointId` reference) — no deep cross-imports. The
response-normalization relocation above is a direct, low-cost step toward that.

## Out of scope / follow-ups

- Mobile number portability (a ported number keeps its prefix-implied "home" network
  even after switching carriers) — not solved by prefix-based detection; flagged as a
  known limitation, not addressed here.
- Admin CRUD UI for `Provider`/`ProviderPrefix` — this design covers the schema and
  service contracts; seed data + minimal admin form follow the same pattern as
  `prisma/seed/biller-endpoints.ts`.

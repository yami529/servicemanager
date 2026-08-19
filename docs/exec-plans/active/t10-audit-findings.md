# T10 — Workflow-step `endpointId` migration-risk audit findings

**Status**: DONE — audit executed against the live dev database, real risk confirmed.
**Date**: 2026-07-01
**Script**: `scripts/audit-workflow-step-endpoints.ts`
**Database queried**: `fdh_service_manager` on `localhost:55432` (dev/local Postgres,
container `service_manager_db`, reachable and containing real seeded/authored workflow
data — verified live, not fabricated).

## How to reproduce

```bash
set -a && source .env && set +a && npx tsx scripts/audit-workflow-step-endpoints.ts
```

Note: plain `npx tsx` does **not** auto-load `.env` the way Next.js does, so
`DATABASE_URL` must be exported into the shell first (as above) or the Prisma pool will
time out against an undefined connection string. This applies to all one-off scripts
in `scripts/`, not just this one.

## Result summary

- 18 `WorkflowStep` rows scanned (`type IN (VALIDATION, BILL_TRANSACTION)`).
- **6 rows are `HARD_BROKEN`** — `VALIDATION` steps with `config.serviceId === "billers"`
  and no `config.parameterMapping.endpointId`. Per `d8fc83aa`,
  `ValidationServiceDispatcher.handleBillerService()` hard-requires this value with no
  fallback — every execution of these steps will fail with
  `"No biller endpoint configured for method: <methodId>"`.
- **9 rows are `DEGRADED_FALLBACK`** — `BILL_TRANSACTION` steps with no
  `config.endpointId`. These still work today: `handleDirectBillerTransaction()` falls
  back to `billerService.processPayment(billerType, ...)`, which is still DB-driven
  (`dynamicCall(billerType, BillerEndpointType.PAYMENT, ...)`) and was **not** deleted by
  `d8fc83aa`. Lower priority, but should be backfilled to remove the remaining
  `billerType`-inference dependency.
- `triggerConfig.endpointId`: 0 occurrences across all scanned steps — confirmed this
  field is unrelated to this risk (`triggerConfig` drives `WorkflowExecutor.makeAPICall()`,
  a plain outbound `fetch()` to `step.triggerEndpoint`, never `billerService`).

**This is an actual, live risk, not theoretical.** All 6 `HARD_BROKEN` workflows are
marked `isActive: true` in the database today.

## HARD_BROKEN — fix before/at rollout of this plan (P0)

| Step ID | Workflow ID | Workflow name | Step label | methodId |
|---|---|---|---|---|
| `cmnoll1gn000zmpnqa5noumhy` | `cmk3xyf9m0024o228tikf2o00` | Lilongwe Water Board Postpaid | verification | `water_lookup` |
| `cmnivl4mk0001mp2xk9rsge8j` | `cmk3y0rsu0029o228c7iivijw` | Blantyre Water Board Postpaid | Validation | `water_lookup` |
| `cmnqijcsm002jqs2xogy5klz7` | `cmk3y2rpb002eo228cjfn613k` | Southern Region Water Board Postpaid | validate | `water_lookup` |
| `cmnrwo5h4003fqs2x77q78wh3` | `cmko215pw0041o22ehe2xkb3p` | Masm Payment | validation | `masm_lookup` |
| `cmnqiqq2b002tqs2x70zfocx8` | `cmnqipmcr002pqs2xewy40pms` | Lilongwe Water Board Prepaid | validate | `water_lookup` |
| `cmnryc74l004lqs2xjrxvn4oy` | `cmnryawbv004hqs2xzff2embf` | Southern Region Water Board Prepaid | Validate | `water_lookup` |

**Remediation**: an admin needs to open each workflow above in the workflow editor
(`/system/workflows/[id]`), select the correct Biller + `BillerEndpoint` for that
step's VALIDATION lookup (water lookup / MASM lookup), and save — this populates
`config.parameterMapping.endpointId` via the cascading picker added in `d8fc83aa`. No
code change required; this is pure admin data entry. Note the account/invoice-lookup
methods mentioned in the original `d8fc83aa` commit message (`account_lookup`,
`invoice_lookup`) did not appear among the currently-seeded steps — only
`water_lookup` and `masm_lookup` are actually affected in this database.

## DEGRADED_FALLBACK — backfill recommended, not blocking (P2/P3)

| Step ID | Workflow ID | Workflow name | Step label | billerType |
|---|---|---|---|---|
| `cmjzqlm600005o22824lw4p7s` | `cmjykbhdf001fo228jwyrlj3n` | Airtel airtime purchase | Verifying detials | `AIRTEL_AIRTIME` |
| `cmjzqoy7p000go2282hfcsoyx` | `cmjzqmxh5000ao228oaatfj1s` | TNM airtime purchase | Verifying detials | `TNM_AIRTIME` |
| `cmnolnkmh0013mpnqfrcjd0e7` | `cmk3xyf9m0024o228tikf2o00` | Lilongwe Water Board Postpaid | Pay | `LWB_POSTPAID` |
| `cmnqiatso0022qs2xmvvgqz2n` | `cmk3y0rsu0029o228c7iivijw` | Blantyre Water Board Postpaid | Payment | `BWB_POSTPAID` |
| `cmnqilgyw002lqs2xmacq19ue` | `cmk3y2rpb002eo228cjfn613k` | Southern Region Water Board Postpaid | Payment | `SRWB_POSTPAID` |
| `cmko3kbr80060o22ete42714k` | `cmko215pw0041o22ehe2xkb3p` | Masm Payment | Verifying Details | `MASM` |
| `cmko3mdn00062o22ecut6yn5b` | `cmko32gbc0051o22eqqm5vm5d` | Registrar General | Verifying Details | `REGISTER_GENERAL` |
| `cmnqislvn002xqs2xan61qp3a` | `cmnqipmcr002pqs2xewy40pms` | Lilongwe Water Board Prepaid | Pay | `LWB_PREPAID` |
| `cmnryf8t7004pqs2xhwayhh22` | `cmnryawbv004hqs2xzff2embf` | Southern Region Water Board Prepaid | payment | `SRWB_PREPAID` |

The Airtel/TNM airtime rows here are also directly relevant to **T8** in this plan
(retiring `airtelRecharge`/`tnmRecharge` and rewiring `purchaseAirtime` through
`executeById(postEndpointId)`) — once T8 lands, these two `BILL_TRANSACTION` steps'
`billerType`-inference fallback path may no longer apply the same way, so whoever picks
up T8 should re-check these two specific steps (`cmjzqlm600005o22824lw4p7s` and
`cmjzqoy7p000go2282hfcsoyx`) rather than assume `DEGRADED_FALLBACK` still holds after
that change.

## Recommendation for this plan's "Done When" checklist

- [x] Audit executed against real data (not schema-only/skipped).
- [ ] **Data fix still outstanding.** The 6 `HARD_BROKEN` rows above must be fixed by an
      admin (endpointId picked in the workflow editor). This audit does not perform that
      fix itself — it is a read-only diagnostic script, out of scope for T10 to also
      mutate production workflow data without an explicit admin decision on which
      endpoint each step should point to (the script has no way to infer the *correct*
      endpoint choice; that's a judgment call for whoever owns the water/MASM biller
      configuration). **Owner (kamstartech) confirmed 2026-07-01 they will do this
      manually and accepted the parent plan as closed pending it** — this checklist item
      itself remains unchecked until the 6 rows are actually fixed; re-run
      `scripts/audit-workflow-step-endpoints.ts` to confirm when done.
- [ ] The 9 `DEGRADED_FALLBACK` rows should be backfilled opportunistically (no urgency,
      no functional break today) — flagged so they aren't missed in a later cleanup pass.

## Scope note

This audit only covers `VALIDATION` and `BILL_TRANSACTION` step types, which are the
only two execution paths in `lib/services/workflow/workflow-executor.ts` that route
through `billerService`/`ValidationServiceDispatcher`. Other `WorkflowStepType` values
(`FORM`, `API_CALL`, `CONFIRMATION`, `DISPLAY`, `REDIRECT`, `OTP`, `POST_TRANSACTION`)
do not reference `endpointId` and were excluded as out of scope for this specific risk.

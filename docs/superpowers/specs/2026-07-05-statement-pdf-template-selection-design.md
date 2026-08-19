# Statement PDF Template Selection Design

**Date:** 2026-07-05
**Status:** Approved

## Problem

Account statements are generated with a single hardcoded PDF layout
(`lib/services/pdf/statement-generator.ts`). The admin has no way to choose a
different visual design. We want to add a second layout (inspired by a real
bank statement sample the user provided — a Millennium BIM Mozambique
statement — but rendered with FDH's own branding, not Millennium's) and let
an admin pick which one is actually sent to customers, from a dedicated
Configuration submenu page with a live preview per template.

## Scope

### In scope
- A second statement PDF generator implementing the existing
  `(options: StatementPDFOptions) => Promise<Buffer>` signature
- A small registry mapping a template id to `{ label, generate }`
- A new `statement_pdf_template` system configuration key + typed
  `ConfigurationService` getter
- `requestStatement` (`lib/graphql/schema/resolvers/statement.ts`) reading the
  configured template id from the registry instead of calling
  `generateStatementPDF` directly
- New admin nav item + page under **Configuration** for picking the template,
  with a per-template **Preview** button (generates/serves a cached sample
  PDF in an inline viewer — no download)
- A new MinIO bucket for cached template previews

### Out of scope
- Any new data sourcing (NIB, IBAN, SWIFT code) — the new template only uses
  fields we already have (account number, holder name, currency, opening /
  closing balance, transaction table). Fields the sample has that we don't
  have are omitted entirely, not shown blank.
- Report-export PDFs (`lib/reports/export/pdf.ts`) — unaffected, out of scope
  for this change.
- Any per-region restriction — both regions can select either template; the
  setting is a single global config value, same as `region` itself.
- Real encryption/password protection of statements — unrelated, already
  removed in a prior change.

## Naming

Per explicit direction: template names must not reveal which real bank
inspired the design. Templates are named `mal` and `moz` for now (`mal` =
existing current design, `moz` = new design), both internally as registry
keys and in the admin UI labels ("MAL" / "MOZ"). Renaming later is a
one-line change to the registry's `label` field.

## Approach

Direct registry, not a plugin system or DB-driven layout — there are exactly
two known designs and no stated need for more. Building a generic
template-authoring system would be speculative complexity with no current
use.

```
lib/services/pdf/
  statement-generator.ts        (existing, unchanged — becomes registry entry "mal")
  statement-generator-moz.ts    (new — "moz" template)
  statement-templates.ts        (new — registry + shared types)
```

```ts
// statement-templates.ts
export type StatementPdfTemplateId = "mal" | "moz";

export const STATEMENT_PDF_TEMPLATES: Record<StatementPdfTemplateId, {
  label: string;
  generate: (options: StatementPDFOptions) => Promise<Buffer>;
}> = {
  mal: { label: "MAL", generate: generateStatementPDF },
  moz: { label: "MOZ", generate: generateMozStatementPDF },
};
```

### `moz` template layout

Modeled on the sample's structure, not its branding:
- Two-column header block: left = customer data (name, account holder),
  right = account data (account number, currency) — using
  `drawBrandHeader`/FDH logo/brand-blue from `lib/services/pdf/pdf-document.ts`,
  not Millennium's own logo or teal/pink brand colors.
- Opening / closing / available-balance summary, styled consistently with
  the existing `mal` template's balance boxes (reuse `BRAND_COLORS`).
- Transaction table: Date | Value Date | Description | Debit | Credit |
  Balance — same running-balance table convention as the sample, styled with
  the shared blue-900 header/alternating-row treatment already established
  in `pdf-document.ts`/`mal`'s table.
- Same shared footer (`drawBrandFooter`) as the existing template.

## Configuration

New key `statement_pdf_template`, values `"mal"` (default) | `"moz"`.

```ts
// lib/services/configuration-service.ts
static async getStatementPdfTemplate(): Promise<StatementPdfTemplateId> {
  const val = await this.get("statement_pdf_template");
  return val === "moz" ? "moz" : "mal";
}
```

## Resolver change

`lib/graphql/schema/resolvers/statement.ts`, `Mutation.requestStatement`:

```ts
// Before
const fileBuffer = await generateStatementPDF({ ... });

// After
const templateId = await ConfigurationService.getStatementPdfTemplate();
const fileBuffer = await STATEMENT_PDF_TEMPLATES[templateId].generate({ ... });
```

No other call site changes — this is the only place `generateStatementPDF`
is invoked in production code.

## Admin UI

### Navigation
`lib/navigation/admin-sidebar-nav.ts` — add a `{ kind: "link", href:
"/system/statement-templates", ... }` item to the existing `"configuration"`
section's `items`, and `"/system/statement-templates"` to that section's
`activePrefixes`. New i18n key for the label (e.g. `sidebar.statementTemplates`).

### Page
`app/(dashboard)/system/statement-templates/page.tsx` (server component,
`force-dynamic`) reads the current `ConfigurationService.getStatementPdfTemplate()`
value, renders a client form with one card per registry entry (MAL / MOZ):
radio-style selection + a **Preview** button per card. Saving follows the
exact existing pattern in `app/(dashboard)/system/settings/actions.ts`
(`updateEmailSettings` etc.): `checkApprovalRequired` maker-checker gate,
read old value for audit, `ConfigurationService.set(...)`, `auditLogger.log(...)`,
`revalidatePath(...)`.

### Preview mechanism

**Cache key is derived from the generator function's own code**, not a
manually-maintained version number:

```ts
const codeHash = crypto.createHash('sha256')
  .update(STATEMENT_PDF_TEMPLATES[id].generate.toString())
  .digest('hex')
  .slice(0, 16);
const cacheKey = `${id}-${codeHash}.pdf`;
```

JS functions retain their source via `.toString()` even in a bundled/
compiled build, so this invalidates automatically whenever a template's
actual generator code changes — no developer has to remember to bump a
version number. A bundler-output-only change with no logic change would
cause a harmless unnecessary regeneration; a real logic change with no
cache-bust (the failure mode that actually matters) cannot happen.

Flow (server action, triggered by the Preview button):
1. Compute `cacheKey` for the requested template id.
2. Check `BUCKETS.TEMPLATE_PREVIEWS` (new bucket, added to the registry in
   `lib/storage/minio.ts`) for an object at that key via existing
   `getFileMetadata`/`downloadFile` helpers.
3. If missing: generate the PDF using fixed sample data (fake account
   number, fake holder name, fake transaction rows — never real customer
   data) via the template's `generate()`, then `uploadFile(BUCKETS.TEMPLATE_PREVIEWS, cacheKey, buffer)`.
4. Return the URL `/api/files/template-previews/${cacheKey}`, opened in a
   new tab.

No new viewer code is needed: the existing
`app/api/files/[bucket]/[filename]/route.ts` already detects `.pdf` files
requested without `?raw=true` and serves `createPdfViewerResponse(...)` — a
canvas-based `pdf.js` inline viewer with no download link or native browser
PDF-viewer chrome. Reusing this exactly satisfies "preview in a viewer, not
allow download."

## File Changes

1. **`lib/services/pdf/statement-generator-moz.ts`** (new) — `moz` template
   generator, same `StatementPDFOptions` signature as the existing file.
2. **`lib/services/pdf/statement-templates.ts`** (new) — registry + exported
   `StatementPdfTemplateId` type.
3. **`lib/services/configuration-service.ts`** — add
   `getStatementPdfTemplate()`.
4. **`lib/graphql/schema/resolvers/statement.ts`** — branch via the registry
   instead of calling `generateStatementPDF` directly.
5. **`lib/storage/minio.ts`** — add `TEMPLATE_PREVIEWS: "template-previews"`
   to `BUCKETS`.
6. **`lib/navigation/admin-sidebar-nav.ts`** — new nav item under
   `"configuration"`.
7. **`app/(dashboard)/system/statement-templates/page.tsx`** (new) — server
   component, fetches current setting.
8. **`app/(dashboard)/system/statement-templates/statement-templates-form.tsx`**
   (new) — client form: template cards, Preview buttons, save action.
9. **`app/(dashboard)/system/statement-templates/actions.ts`** (new) —
   `updateStatementPdfTemplate` (save, maker-checker + audit) and
   `previewStatementTemplate` (cache-or-generate + upload, returns viewer URL).
10. i18n: new `sidebar.statementTemplates` (+ related page-copy) keys in the
    locale dictionaries.

## Verification

- `tsc --noEmit` clean.
- Generate both templates directly via a script with sample data, inspect
  the resulting PDFs visually (as done earlier this session for the existing
  `mal` template and the report exporter).
- Confirm `requestStatement` picks up a changed `statement_pdf_template`
  config value end-to-end against the local dev DB.
- Confirm the preview flow: first click generates and uploads to
  `template-previews`, second click for the same template (no code change)
  reuses the cached object (no regeneration — verify via a log line or
  MinIO object timestamp), and editing the generator's source changes the
  computed `cacheHash` (verify by calling the hash computation before/after
  a trivial edit).
- Full `vitest` suite at the existing known baseline (528/534).

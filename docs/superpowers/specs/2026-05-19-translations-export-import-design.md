# Translations Export / Import — Design Spec

**Date:** 2026-05-19
**Status:** Approved

---

## Goal

Add Excel (XLSX) export and import functionality to the translations admin page so that translators can work offline in a spreadsheet and bulk-import their work back into the system.

---

## Scope

- Export is **scoped to the currently selected language** on the translations page
- Export includes **only missing translations** (keys where the locale has no override)
- Import updates the system DB via the existing `updateTranslationOverride` mutation
- All new API routes are authenticated via `withAuth`

---

## Architecture

### Split: Server export, client import

| Operation | Where | Reason |
|-----------|-------|--------|
| Export | Server API route | Direct DB access, no client data transfer, streams file |
| Import | Client-side | Parse → preview → fire existing GraphQL mutations |

---

## XLSX File Format

| Column | Header | Content |
|--------|--------|---------|
| A | `key` | Translation key (e.g. `common.actions.save`) |
| B | `English` | English default value — guidance only, never imported |
| C | `[locale code]` | Target locale value — blank on export, filled by translator |

- Header row is bold
- File named: `translations-[locale]-[YYYY-MM-DD].xlsx`
- Only missing translations are included in the export (rows where no DB override exists or value is empty)

---

## New Files

| Action | Path |
|--------|------|
| **Create** | `app/api/i18n/export/route.ts` |
| **Create** | `components/translations/export-import-dialog.tsx` |
| **Modify** | `app/(dashboard)/system/translations/page.tsx` |

---

## Export Flow

### API Route: `GET /api/i18n/export?locale=[locale]`

1. Authenticate via `withAuth`
2. Read `locale` from query params — return 400 if missing
3. Flatten the English dictionary: `flattenObject(getDictionary("en"))` → all known keys + English values
4. Fetch existing overrides for the locale: `i18nService.getOverrides(locale)`
5. Filter to missing keys: keys where override map has no entry or empty string
6. Build XLSX workbook using `xlsx-js-style`:
   - Row 1: bold headers — `key`, `English`, `[locale]`
   - Rows 2+: one row per missing key
7. Return as file download:
   ```
   Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet
   Content-Disposition: attachment; filename="translations-[locale]-[YYYY-MM-DD].xlsx"
   ```

### Client trigger

```tsx
// Simple link — no client-side file handling
window.location.href = `/api/i18n/export?locale=${locale}`;
```

---

## Import Flow

### Step 1 — File selection
- Dialog Import tab shows a file input: `accept=".xlsx"`
- User selects file

### Step 2 — Client-side parse
Using `xlsx-js-style` in the browser:
1. Read file as ArrayBuffer
2. Parse workbook, take first sheet
3. Extract rows as `{ key, value }` from columns A and C (skip header row, skip rows where column C is empty)
4. Validate keys against the full known-keys list (all keys from `getDictionary("en")` flattened)

### Step 3 — Preview
Dialog shows a summary before applying:

```
✓ 42 translations will be updated
⚠ 3 unknown keys will be skipped:
  - some.unknown.key
  - another.bad.key
  - typo.key
↩ 12 empty rows skipped

[Cancel]  [Apply X translations]
```

- If unknown keys exist, a warning banner is shown but the user can still proceed
- Unknown keys are silently skipped during apply

### Step 4 — Apply
1. For each valid row (known key + non-empty value):
   - Fire `updateTranslationOverride(key, locale, value)` mutation
2. Mutations run sequentially to avoid overwhelming the server
3. On completion: success toast + dialog closes
4. Existing real-time subscription on the page automatically refreshes the translation list

---

## UI Changes: Translations Page

Add a single **"Export / Import"** button next to the language selector. Clicking opens `ExportImportDialog`.

```tsx
<ExportImportDialog locale={selectedLocale} allKeys={flattenedEnglishKeys} />
```

Props passed to the dialog:
- `locale` — currently selected locale code
- `allKeys` — flat map of all English keys (`Record<string, string>`) for import validation

### Dialog structure

```
┌─ Export / Import Translations ──────────────────────┐
│  [Export] [Import]  ← tabs                          │
│                                                      │
│  Export tab:                                         │
│    "42 keys are missing translations for [locale]"  │
│    [Download XLSX]                                   │
│                                                      │
│  Import tab:                                         │
│    [Choose file (.xlsx)]                             │
│    → after file selected: preview summary            │
│    [Cancel] [Apply N translations]                   │
└──────────────────────────────────────────────────────┘
```

---

## Error Handling

| Scenario | Behaviour |
|----------|-----------|
| No locale provided to export | 400 response |
| Export with no missing keys | 200 with empty sheet (just headers) |
| Wrong file format on import | Client shows: "Please upload an .xlsx file" |
| File missing expected columns | Client shows: "File format not recognized — expected columns: key, [locale]" |
| Unknown keys in import | Warning shown in preview; keys skipped on apply |
| Individual mutation fails | Toast error with key name; continue applying remaining rows |
| Unauthenticated export request | `withAuth` returns 401 |

---

## Dependencies

No new packages required. `xlsx-js-style` (already installed at `^1.2.0`) handles both server-side generation and client-side parsing.

---

## Out of Scope

- Exporting all translations (not just missing ones)
- Importing multiple locales in one file
- Approval workflow for bulk imports (uses existing `updateTranslationOverride` which has no approval gate)
- Progress bar for large imports (translation files are small; sequential mutations are fast enough)

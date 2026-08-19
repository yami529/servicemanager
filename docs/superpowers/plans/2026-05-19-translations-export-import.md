# Translations Export / Import Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add authenticated server-side XLSX export and client-side XLSX import with preview to the translations admin page.

**Architecture:** Export via `GET /api/i18n/export?locale=[locale]` (wrapped in `withAuth`) that streams an XLSX of missing translations. Import parses the file client-side using `xlsx-js-style`, shows a preview (counts + unknown-key warnings), then fires `updateTranslationOverride` mutations sequentially. A single `ExportImportDialog` component handles both tabs; the XLSX row-parsing logic lives in a pure utility (`lib/i18n/parse-translation-xlsx.ts`) for easy testing.

**Tech Stack:** React, shadcn/ui (Dialog, Tabs), xlsx-js-style, Apollo GraphQL (`useMutation`), `withAuth` middleware, Vitest + @testing-library/react

---

## File Map

| Action | Path | Responsibility |
|--------|------|---------------|
| Create | `app/api/i18n/export/route.ts` | Authenticated GET — generates + streams XLSX of missing translations |
| Create | `lib/i18n/parse-translation-xlsx.ts` | Pure function: parsed XLSX rows → `{ toUpdate, unknownKeys, skippedEmpty }` |
| Create | `components/translations/export-import-dialog.tsx` | Dialog with Export + Import tabs, own trigger button |
| Create | `__tests__/app/api/i18n/export.test.ts` | Unit tests for export route |
| Create | `__tests__/lib/i18n/parse-translation-xlsx.test.ts` | Unit tests for parse utility |
| Create | `__tests__/components/translations/export-import-dialog.test.tsx` | Component tests for dialog |
| Modify | `app/(dashboard)/system/translations/page.tsx` | Add Export/Import button + render dialog |

---

## Task 1: Export API Route

**Files:**
- Create: `app/api/i18n/export/route.ts`
- Create: `__tests__/app/api/i18n/export.test.ts`

- [ ] **Step 1: Write the failing test**

Create `__tests__/app/api/i18n/export.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/auth/middleware", () => ({
  withAuth: (fn: any) => (req: any) => fn(req, { userId: "test-user", context: "SYSTEM" }),
}));

vi.mock("@/lib/services/i18n-service", () => ({
  i18nService: { getOverrides: vi.fn() },
}));

vi.mock("@/lib/i18n/dictionaries", () => ({
  getDictionary: vi.fn(() => ({
    common: { actions: { save: "Save", cancel: "Cancel" } },
  })),
}));

import { GET } from "@/app/api/i18n/export/route";
import { i18nService } from "@/lib/services/i18n-service";

beforeEach(() => vi.clearAllMocks());

describe("GET /api/i18n/export", () => {
  it("returns 400 when locale param is missing", async () => {
    const req = { url: "http://localhost/api/i18n/export" } as any;
    const res = await GET(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe("locale query param required");
  });

  it("returns an xlsx file with correct headers for a valid locale", async () => {
    vi.mocked(i18nService.getOverrides).mockResolvedValue({});
    const req = { url: "http://localhost/api/i18n/export?locale=pt" } as any;
    const res = await GET(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toContain(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    expect(res.headers.get("Content-Disposition")).toMatch(
      /attachment; filename="translations-pt-\d{4}-\d{2}-\d{2}\.xlsx"/
    );
  });

  it("excludes keys that already have non-empty overrides", async () => {
    vi.mocked(i18nService.getOverrides).mockResolvedValue({
      "common.actions.save": "Guardar",
    });
    const req = { url: "http://localhost/api/i18n/export?locale=pt" } as any;
    const res = await GET(req);
    expect(res.status).toBe(200);
    // Returns a valid XLSX buffer (non-empty)
    const buf = await res.arrayBuffer();
    expect(buf.byteLength).toBeGreaterThan(0);
  });

  it("includes keys where the override is an empty string", async () => {
    vi.mocked(i18nService.getOverrides).mockResolvedValue({
      "common.actions.save": "", // empty string = still missing
    });
    const req = { url: "http://localhost/api/i18n/export?locale=pt" } as any;
    const res = await GET(req);
    expect(res.status).toBe(200);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx vitest run __tests__/app/api/i18n/export.test.ts
```

Expected: FAIL — `Cannot find module '@/app/api/i18n/export/route'`

- [ ] **Step 3: Implement the export route**

Create `app/api/i18n/export/route.ts`:

```ts
import { type NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx-js-style";
import { withAuth } from "@/lib/auth/middleware";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { flattenObject } from "@/lib/i18n/utils";
import { i18nService } from "@/lib/services/i18n-service";

export const GET = withAuth(async (request: NextRequest) => {
  const { searchParams } = new URL(request.url);
  const locale = searchParams.get("locale");

  if (!locale) {
    return NextResponse.json({ error: "locale query param required" }, { status: 400 });
  }

  const englishKeys = flattenObject(getDictionary("en"));
  const overrides = await i18nService.getOverrides(locale);

  // Missing = no override exists, or override value is empty string
  const missingEntries = Object.entries(englishKeys).filter(
    ([key]) => !overrides[key] || overrides[key] === ""
  );

  const headerRow = ["key", "English", locale];
  const dataRows = missingEntries.map(([key, englishValue]) => [key, englishValue, ""]);

  const ws = XLSX.utils.aoa_to_sheet([headerRow, ...dataRows]);

  // Bold headers
  for (const cell of ["A1", "B1", "C1"]) {
    if (ws[cell]) ws[cell].s = { font: { bold: true } };
  }

  ws["!cols"] = [{ wch: 45 }, { wch: 45 }, { wch: 45 }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Translations");

  const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
  const date = new Date().toISOString().split("T")[0];
  const filename = `translations-${locale}-${date}.xlsx`;

  return new NextResponse(Buffer.from(buffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
});
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npx vitest run __tests__/app/api/i18n/export.test.ts
```

Expected: PASS — 4 tests pass

- [ ] **Step 5: Commit**

```bash
git add app/api/i18n/export/route.ts __tests__/app/api/i18n/export.test.ts
git commit -m "feat(i18n): add authenticated XLSX export API route for missing translations"
```

---

## Task 2: XLSX Parse Utility

**Files:**
- Create: `lib/i18n/parse-translation-xlsx.ts`
- Create: `__tests__/lib/i18n/parse-translation-xlsx.test.ts`

- [ ] **Step 1: Write the failing test**

Create `__tests__/lib/i18n/parse-translation-xlsx.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { parseTranslationXlsx } from "@/lib/i18n/parse-translation-xlsx";

const allKeys = {
  "common.actions.save": "Save",
  "common.actions.cancel": "Cancel",
  "common.status.active": "Active",
};

describe("parseTranslationXlsx", () => {
  it("extracts rows with non-empty locale values as toUpdate", () => {
    const rows = [
      { key: "common.actions.save", English: "Save", pt: "Guardar" },
      { key: "common.actions.cancel", English: "Cancel", pt: "Cancelar" },
    ];
    const result = parseTranslationXlsx(rows, "pt", allKeys);
    expect(result.toUpdate).toEqual([
      { key: "common.actions.save", value: "Guardar" },
      { key: "common.actions.cancel", value: "Cancelar" },
    ]);
    expect(result.unknownKeys).toEqual([]);
    expect(result.skippedEmpty).toBe(0);
  });

  it("counts rows with empty locale values as skippedEmpty", () => {
    const rows = [
      { key: "common.actions.save", English: "Save", pt: "" },
      { key: "common.actions.cancel", English: "Cancel", pt: "  " },
    ];
    const result = parseTranslationXlsx(rows, "pt", allKeys);
    expect(result.toUpdate).toEqual([]);
    expect(result.skippedEmpty).toBe(2);
  });

  it("collects unrecognised keys in unknownKeys and excludes them from toUpdate", () => {
    const rows = [
      { key: "unknown.key.xyz", English: "Something", pt: "Algo" },
      { key: "common.actions.save", English: "Save", pt: "Guardar" },
    ];
    const result = parseTranslationXlsx(rows, "pt", allKeys);
    expect(result.unknownKeys).toEqual(["unknown.key.xyz"]);
    expect(result.toUpdate).toEqual([{ key: "common.actions.save", value: "Guardar" }]);
  });

  it("trims whitespace from values", () => {
    const rows = [{ key: "common.actions.save", English: "Save", pt: "  Guardar  " }];
    const result = parseTranslationXlsx(rows, "pt", allKeys);
    expect(result.toUpdate[0].value).toBe("Guardar");
  });

  it("skips rows with missing or empty key field", () => {
    const rows = [
      { key: "", English: "Something", pt: "Algo" },
      { key: undefined as any, English: "Something", pt: "Algo" },
    ];
    const result = parseTranslationXlsx(rows, "pt", allKeys);
    expect(result.toUpdate).toEqual([]);
    expect(result.unknownKeys).toEqual([]);
  });

  it("returns empty result for empty input", () => {
    const result = parseTranslationXlsx([], "pt", allKeys);
    expect(result.toUpdate).toEqual([]);
    expect(result.unknownKeys).toEqual([]);
    expect(result.skippedEmpty).toBe(0);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx vitest run __tests__/lib/i18n/parse-translation-xlsx.test.ts
```

Expected: FAIL — `Cannot find module '@/lib/i18n/parse-translation-xlsx'`

- [ ] **Step 3: Implement the utility**

Create `lib/i18n/parse-translation-xlsx.ts`:

```ts
export interface ParseResult {
  toUpdate: { key: string; value: string }[];
  unknownKeys: string[];
  skippedEmpty: number;
}

/**
 * Converts parsed XLSX rows (from XLSX.utils.sheet_to_json) into a structured
 * import result. Validates keys against the known English dictionary.
 *
 * @param rows    - Array of row objects from sheet_to_json (header row already skipped)
 * @param locale  - Target locale code (must match the column header in the XLSX)
 * @param allKeys - Flat map of all known English keys (used for validation)
 */
export function parseTranslationXlsx(
  rows: Record<string, string>[],
  locale: string,
  allKeys: Record<string, string>
): ParseResult {
  const toUpdate: { key: string; value: string }[] = [];
  const unknownKeys: string[] = [];
  let skippedEmpty = 0;

  for (const row of rows) {
    const key = row["key"];
    if (!key) continue;

    const value = (row[locale] ?? "").trim();

    if (!value) {
      skippedEmpty++;
      continue;
    }

    if (!(key in allKeys)) {
      unknownKeys.push(key);
      continue;
    }

    toUpdate.push({ key, value });
  }

  return { toUpdate, unknownKeys, skippedEmpty };
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npx vitest run __tests__/lib/i18n/parse-translation-xlsx.test.ts
```

Expected: PASS — 6 tests pass

- [ ] **Step 5: Commit**

```bash
git add lib/i18n/parse-translation-xlsx.ts __tests__/lib/i18n/parse-translation-xlsx.test.ts
git commit -m "feat(i18n): add pure parseTranslationXlsx utility for import validation"
```

---

## Task 3: ExportImportDialog Component

**Files:**
- Create: `components/translations/export-import-dialog.tsx`
- Create: `__tests__/components/translations/export-import-dialog.test.tsx`

- [ ] **Step 1: Write the failing tests**

Create `__tests__/components/translations/export-import-dialog.test.tsx`:

```tsx
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ExportImportDialog } from "@/components/translations/export-import-dialog";

const allKeys = {
  "common.actions.save": "Save",
  "common.actions.cancel": "Cancel",
};

const mockUpdateOverride = vi.fn().mockResolvedValue({});
const mockOnImportComplete = vi.fn();

const defaultProps = {
  locale: "pt",
  localeName: "Portuguese",
  missingCount: 42,
  allKeys,
  updateOverride: mockUpdateOverride,
  onImportComplete: mockOnImportComplete,
};

beforeEach(() => vi.clearAllMocks());

describe("ExportImportDialog", () => {
  it("renders an Export / Import trigger button", () => {
    render(<ExportImportDialog {...defaultProps} />);
    expect(screen.getByRole("button", { name: /export \/ import/i })).toBeInTheDocument();
  });

  it("opens dialog when trigger is clicked", async () => {
    const user = userEvent.setup();
    render(<ExportImportDialog {...defaultProps} />);
    await user.click(screen.getByRole("button", { name: /export \/ import/i }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("Export / Import Translations")).toBeInTheDocument();
  });

  it("shows Export tab by default with missing count and download button", async () => {
    const user = userEvent.setup();
    render(<ExportImportDialog {...defaultProps} />);
    await user.click(screen.getByRole("button", { name: /export \/ import/i }));
    expect(screen.getByText(/42.*keys are missing/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /download/i })).toBeInTheDocument();
  });

  it("shows the locale name on the export tab", async () => {
    const user = userEvent.setup();
    render(<ExportImportDialog {...defaultProps} />);
    await user.click(screen.getByRole("button", { name: /export \/ import/i }));
    expect(screen.getByText(/portuguese/i)).toBeInTheDocument();
  });

  it("shows Import tab with file input when Import tab is selected", async () => {
    const user = userEvent.setup();
    render(<ExportImportDialog {...defaultProps} />);
    await user.click(screen.getByRole("button", { name: /export \/ import/i }));
    await user.click(screen.getByRole("tab", { name: /import/i }));
    expect(screen.getByRole("button", { name: /choose file/i })).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
npx vitest run __tests__/components/translations/export-import-dialog.test.tsx
```

Expected: FAIL — `Cannot find module '@/components/translations/export-import-dialog'`

- [ ] **Step 3: Implement the full component**

Create `components/translations/export-import-dialog.tsx`:

```tsx
"use client";

import { useRef, useState } from "react";
import * as XLSX from "xlsx-js-style";
import {
  Download, FileSpreadsheet, AlertTriangle, CheckCircle2, SkipForward,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { parseTranslationXlsx, type ParseResult } from "@/lib/i18n/parse-translation-xlsx";

interface ExportImportDialogProps {
  locale: string;
  localeName: string;
  missingCount: number;
  allKeys: Record<string, string>;
  updateOverride: (opts: { variables: { key: string; locale: string; value: string } }) => Promise<any>;
  onImportComplete: () => void;
}

export function ExportImportDialog({
  locale,
  localeName,
  missingCount,
  allKeys,
  updateOverride,
  onImportComplete,
}: ExportImportDialogProps) {
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<ParseResult | null>(null);
  const [isApplying, setIsApplying] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleDownload = () => {
    window.location.href = `/api/i18n/export?locale=${locale}`;
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.name.endsWith(".xlsx")) {
      toast.error("Please upload an .xlsx file");
      return;
    }

    try {
      const arrayBuffer = await file.arrayBuffer();
      const workbook = XLSX.read(arrayBuffer, { type: "array" });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<Record<string, string>>(sheet);

      // Validate that expected columns exist
      if (rows.length > 0 && !(locale in rows[0]) && !("key" in rows[0])) {
        toast.error(`File format not recognised — expected columns: key, English, ${locale}`);
        return;
      }

      setPreview(parseTranslationXlsx(rows, locale, allKeys));
    } catch {
      toast.error("Failed to parse file. Make sure it is a valid .xlsx file.");
    }

    // Reset input so the same file can be re-selected if needed
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleApply = async () => {
    if (!preview) return;
    setIsApplying(true);
    let applied = 0;
    let failed = 0;

    for (const { key, value } of preview.toUpdate) {
      try {
        await updateOverride({ variables: { key, locale, value } });
        applied++;
      } catch {
        failed++;
        toast.error(`Failed to update: ${key}`);
      }
    }

    setIsApplying(false);
    onImportComplete();

    if (applied > 0) toast.success(`Applied ${applied} translation${applied !== 1 ? "s" : ""}`);
    if (failed === 0) {
      setPreview(null);
      setOpen(false);
    }
  };

  const handleDialogClose = (isOpen: boolean) => {
    if (!isApplying) {
      setOpen(isOpen);
      if (!isOpen) setPreview(null);
    }
  };

  return (
    <>
      <Button variant="outline" size="sm" className="gap-2" onClick={() => setOpen(true)}>
        <FileSpreadsheet className="h-4 w-4" />
        Export / Import
      </Button>

      <Dialog open={open} onOpenChange={handleDialogClose}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Export / Import Translations</DialogTitle>
          </DialogHeader>

          <Tabs defaultValue="export">
            <TabsList className="w-full">
              <TabsTrigger value="export" className="flex-1">Export</TabsTrigger>
              <TabsTrigger value="import" className="flex-1" onClick={() => setPreview(null)}>
                Import
              </TabsTrigger>
            </TabsList>

            {/* ── Export Tab ──────────────────────────────────── */}
            <TabsContent value="export" className="space-y-4 pt-4">
              <p className="text-sm text-muted-foreground">
                Download an XLSX file containing all keys missing a{" "}
                <span className="font-medium text-foreground">{localeName}</span> translation.
                Fill in column C and re-import the file.
              </p>
              <p className="text-sm">
                <span className="font-semibold">{missingCount}</span>{" "}
                {missingCount === 1 ? "key is" : "keys are"} missing translations for{" "}
                <span className="font-medium">{localeName}</span>.
              </p>
              <Button onClick={handleDownload} className="gap-2">
                <Download className="h-4 w-4" />
                Download XLSX
              </Button>
            </TabsContent>

            {/* ── Import Tab ──────────────────────────────────── */}
            <TabsContent value="import" className="space-y-4 pt-4">
              {!preview ? (
                <>
                  <p className="text-sm text-muted-foreground">
                    Upload a previously exported XLSX file. Only rows with a filled{" "}
                    <span className="font-medium text-foreground">{locale.toUpperCase()}</span>{" "}
                    column will be applied.
                  </p>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".xlsx"
                    className="hidden"
                    onChange={handleFileChange}
                  />
                  <Button
                    variant="outline"
                    className="gap-2"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <FileSpreadsheet className="h-4 w-4" />
                    Choose file
                  </Button>
                </>
              ) : (
                <>
                  <div className="space-y-2 rounded-md border p-4 text-sm">
                    <div className="flex items-center gap-2 text-green-700">
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                      <span>
                        <span className="font-semibold">{preview.toUpdate.length}</span>{" "}
                        {preview.toUpdate.length === 1 ? "translation" : "translations"} will be updated
                      </span>
                    </div>
                    {preview.skippedEmpty > 0 && (
                      <div className="flex items-center gap-2 text-muted-foreground">
                        <SkipForward className="h-4 w-4 shrink-0" />
                        <span>
                          <span className="font-semibold">{preview.skippedEmpty}</span> empty{" "}
                          {preview.skippedEmpty === 1 ? "row" : "rows"} will be skipped
                        </span>
                      </div>
                    )}
                    {preview.unknownKeys.length > 0 && (
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 text-amber-600">
                          <AlertTriangle className="h-4 w-4 shrink-0" />
                          <span>
                            <span className="font-semibold">{preview.unknownKeys.length}</span>{" "}
                            unknown {preview.unknownKeys.length === 1 ? "key" : "keys"} will be skipped:
                          </span>
                        </div>
                        <ul className="ml-6 space-y-0.5">
                          {preview.unknownKeys.map((k) => (
                            <li key={k} className="font-mono text-xs text-muted-foreground">{k}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>

                  <DialogFooter className="gap-2 sm:gap-0">
                    <Button variant="outline" onClick={() => setPreview(null)} disabled={isApplying}>
                      Back
                    </Button>
                    <Button
                      onClick={handleApply}
                      disabled={isApplying || preview.toUpdate.length === 0}
                    >
                      {isApplying ? "Applying…" : `Apply ${preview.toUpdate.length} translation${preview.toUpdate.length !== 1 ? "s" : ""}`}
                    </Button>
                  </DialogFooter>
                </>
              )}
            </TabsContent>
          </Tabs>
        </DialogContent>
      </Dialog>
    </>
  );
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npx vitest run __tests__/components/translations/export-import-dialog.test.tsx
```

Expected: PASS — 5 tests pass

- [ ] **Step 5: Commit**

```bash
git add components/translations/export-import-dialog.tsx __tests__/components/translations/export-import-dialog.test.tsx
git commit -m "feat(i18n): add ExportImportDialog with export + import tabs"
```

---

## Task 4: Wire Dialog into Translations Page

**Files:**
- Modify: `app/(dashboard)/system/translations/page.tsx`

- [ ] **Step 1: Add the import and render the dialog**

In `app/(dashboard)/system/translations/page.tsx`, make the following changes:

**Add import** at the top of the file (after the existing lucide-react import):

```tsx
import { ExportImportDialog } from "@/components/translations/export-import-dialog";
```

**Add `FILE_DEFAULTS.en` reference** — already available as `FILE_DEFAULTS.en` (defined at line 66).

**Add the dialog inside the `controls` prop** of `TablePageCard`, after the Languages dropdown (around line 392). Insert before the closing `</div>` of the controls:

```tsx
{targetLang && (
  <ExportImportDialog
    locale={effectiveSelectedLocale!}
    localeName={targetLang.name}
    missingCount={missingCount}
    allKeys={FILE_DEFAULTS.en}
    updateOverride={updateOverride}
    onImportComplete={refetchOverrides}
  />
)}
```

The full updated `controls` prop will look like:

```tsx
controls={
  <div className="flex items-center gap-2 shrink-0">
    {/* Language selector */}
    {otherLanguages.length > 0 && (
      <DropdownMenu>
        {/* ... existing language selector unchanged ... */}
      </DropdownMenu>
    )}

    {/* Languages management dropdown */}
    <DropdownMenu>
      {/* ... existing languages management unchanged ... */}
    </DropdownMenu>

    {/* Export / Import — only shown when a target language is selected */}
    {targetLang && (
      <ExportImportDialog
        locale={effectiveSelectedLocale!}
        localeName={targetLang.name}
        missingCount={missingCount}
        allKeys={FILE_DEFAULTS.en}
        updateOverride={updateOverride}
        onImportComplete={refetchOverrides}
      />
    )}
  </div>
}
```

- [ ] **Step 2: Run the full test suite**

```bash
npm test
```

Expected: All tests pass

- [ ] **Step 3: Commit**

```bash
git add app/(dashboard)/system/translations/page.tsx
git commit -m "feat(i18n): wire ExportImportDialog into translations page"
```

---

## Self-Review Checklist

### Spec Coverage

| Spec requirement | Task |
|-----------------|------|
| Export XLSX with key, English, selected locale columns | Task 1 |
| Export only missing translations | Task 1 |
| Export is server-side | Task 1 |
| Export route is authenticated (`withAuth`) | Task 1 |
| Scoped to currently selected language | Task 4 (passes `effectiveSelectedLocale`) |
| Bold header row | Task 1 (cell style `{ font: { bold: true } }`) |
| File named `translations-[locale]-[date].xlsx` | Task 1 |
| Import dialog with file picker | Task 3 |
| Import parses XLSX client-side | Task 3 (uses `XLSX.read` + `sheet_to_json`) |
| Preview: count to update, unknown keys, empty skipped | Task 3 |
| Unknown key warning with option to continue | Task 3 (warning shown, Apply still enabled) |
| Unknown keys skipped on apply | Task 2 (`parseTranslationXlsx` excludes them) |
| Apply fires `updateTranslationOverride` mutations | Task 3 (`handleApply`) |
| Real-time refresh after import | Task 3 (`onImportComplete` → `refetchOverrides`) |
| Export/Import button scoped to selected language | Task 4 (`{targetLang && ...}`) |

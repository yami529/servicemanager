"use client";

import { useRef, useState } from "react";
import * as XLSX from "xlsx-js-style";
import {
  Download, FileSpreadsheet, AlertTriangle, CheckCircle2, SkipForward, Loader2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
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
  const [isParsing, setIsParsing] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [applyProgress, setApplyProgress] = useState<{ current: number; total: number } | null>(null);
  const [selectedFileName, setSelectedFileName] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const resetImport = () => {
    setPreview(null);
    setSelectedFileName(null);
  };

  const handleDownload = () => {
    setIsDownloading(true);
    window.location.href = `/api/i18n/export?locale=${locale}`;
    setTimeout(() => setIsDownloading(false), 2000);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.name.endsWith(".xlsx")) {
      toast.error("Please upload an .xlsx file");
      return;
    }

    setSelectedFileName(file.name);
    setIsParsing(true);
    try {
      const arrayBuffer = await file.arrayBuffer();
      const workbook = XLSX.read(arrayBuffer, { type: "array" });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<Record<string, string>>(sheet);

      // Validate that expected columns exist
      if (rows.length > 0 && (!(locale in rows[0]) || !("key" in rows[0]))) {
        toast.error(`File format not recognised — expected columns: key, English, ${locale}`);
        return;
      }

      setPreview(parseTranslationXlsx(rows, locale, allKeys));
    } catch {
      toast.error("Failed to parse file. Make sure it is a valid .xlsx file.");
    } finally {
      setIsParsing(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleApply = async () => {
    if (!preview) return;
    setIsApplying(true);
    const appliedKeys = new Set<string>();
    let failed = 0;

    setApplyProgress({ current: 0, total: preview.toUpdate.length });

    for (const { key, value } of preview.toUpdate) {
      try {
        await updateOverride({ variables: { key, locale, value } });
        appliedKeys.add(key);
      } catch {
        failed++;
        toast.error(`Failed to update: ${key}`);
      }
      setApplyProgress((p) => p ? { ...p, current: p.current + 1 } : null);
    }

    setIsApplying(false);
    setApplyProgress(null);

    if (appliedKeys.size > 0) {
      onImportComplete();
      toast.success(`Applied ${appliedKeys.size} translation${appliedKeys.size !== 1 ? "s" : ""}`);
    }

    if (failed === 0) {
      resetImport();
      setOpen(false);
    } else {
      setPreview((prev) =>
        prev ? { ...prev, toUpdate: prev.toUpdate.filter(({ key }) => !appliedKeys.has(key)) } : null
      );
    }
  };

  const handleDialogClose = (isOpen: boolean) => {
    if (!isApplying) {
      setOpen(isOpen);
      if (!isOpen) resetImport();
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
            <DialogDescription className="sr-only">
              Export missing {localeName} translations to XLSX or import a completed file to update the system.
            </DialogDescription>
          </DialogHeader>

          <Tabs defaultValue="export">
            <TabsList className="w-full">
              <TabsTrigger value="export" className="flex-1">Export</TabsTrigger>
              <TabsTrigger value="import" className="flex-1" onClick={resetImport}>
                Import
              </TabsTrigger>
            </TabsList>

            {/* Export Tab */}
            <TabsContent value="export" className="space-y-4 pt-4">
              <p className="text-sm text-muted-foreground">
                Download an XLSX file containing all keys missing a translation for{" "}
                <span className="font-medium text-foreground">{localeName}</span>.
                Fill in the <span className="font-medium text-foreground">{locale.toUpperCase()}</span> column and re-import.
              </p>
              <p className="text-sm">
                {missingCount} {missingCount === 1 ? "key is" : "keys are"} missing translations.
              </p>
              <Button onClick={handleDownload} className="gap-2" disabled={isDownloading}>
                {isDownloading ? (
                  <><Loader2 className="h-4 w-4 animate-spin" />Downloading…</>
                ) : (
                  <><Download className="h-4 w-4" />Download XLSX</>
                )}
              </Button>
            </TabsContent>

            {/* Import Tab */}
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
                    disabled={isParsing}
                  >
                    {isParsing ? (
                      <><Loader2 className="h-4 w-4 animate-spin" />Parsing…</>
                    ) : (
                      <><FileSpreadsheet className="h-4 w-4" />Choose file</>
                    )}
                  </Button>
                </>
              ) : (
                <>
                  {selectedFileName && (
                    <p className="text-xs text-muted-foreground truncate">
                      <span className="font-medium text-foreground">File:</span> {selectedFileName}
                    </p>
                  )}
                  <div className="space-y-2 rounded-md border p-4 text-sm">
                    <div className="flex items-center gap-2 text-green-600 dark:text-green-400">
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
                        <ul className="ml-6 space-y-0.5 max-h-32 overflow-y-auto">
                          {preview.unknownKeys.map((k) => (
                            <li key={k} className="font-mono text-xs text-muted-foreground">{k}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>

                  {preview.toUpdate.length === 0 && (
                    <p className="text-xs text-muted-foreground">
                      No rows with translations found in this file.
                    </p>
                  )}

                  <DialogFooter>
                    <Button variant="outline" onClick={resetImport} disabled={isApplying}>
                      Back
                    </Button>
                    <Button
                      onClick={handleApply}
                      disabled={isApplying || preview.toUpdate.length === 0}
                    >
                      {isApplying
                        ? applyProgress
                          ? `Applying… (${applyProgress.current}/${applyProgress.total})`
                          : "Applying…"
                        : `Apply ${preview.toUpdate.length} translation${preview.toUpdate.length !== 1 ? "s" : ""}`}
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

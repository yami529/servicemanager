"use client";

import { useMemo, useState } from "react";
import { gql, useMutation, useQuery } from "@apollo/client";
import { TablePageCard } from "@/components/ui/table-page-card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/data-table";
import type { DataTableColumn } from "@/components/data-table";
import { flattenObject } from "@/lib/i18n/utils";
import { en } from "@/lib/i18n/dictionaries/en";
import { pt } from "@/lib/i18n/dictionaries/pt";
import {
  RotateCcw, Globe, Lock, Plus, Loader2,
  AlertCircle, ChevronDown, Trash2, Check,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import { ExportImportDialog } from "@/components/translations/export-import-dialog";

const GET_LANGUAGES = gql`
  query GetLanguages {
    languages { id code name isSystem isDefault isActive }
  }
`;

const GET_ALL_OVERRIDES = gql`
  query GetAllTranslationOverrides {
    allTranslationOverrides { id key locale value isSystem }
  }
`;

const UPDATE_OVERRIDE = gql`
  mutation UpdateTranslationOverride($key: String!, $locale: String!, $value: String!) {
    updateTranslationOverride(key: $key, locale: $locale, value: $value) {
      id key locale value isSystem
    }
  }
`;

const RESET_OVERRIDE = gql`
  mutation ResetTranslationOverride($key: String!, $locale: String!) {
    resetTranslationOverride(key: $key, locale: $locale)
  }
`;

const ADD_LANGUAGE = gql`
  mutation AddLanguage($code: String!, $name: String!) {
    addLanguage(code: $code, name: $name) { id code name isSystem isDefault isActive }
  }
`;

const DELETE_LANGUAGE = gql`
  mutation DeleteLanguage($code: String!) {
    deleteLanguage(code: $code)
  }
`;

const FILE_DEFAULTS: Record<string, Record<string, string>> = {
  en: flattenObject(en),
  pt: flattenObject(pt),
};

const getFileDefault = (locale: string, key: string) => {
  return FILE_DEFAULTS[locale]?.[key] || FILE_DEFAULTS.en?.[key] || "";
};

type Language = {
  id: string; code: string; name: string;
  isSystem: boolean; isDefault: boolean; isActive: boolean;
};

type TranslationRow = {
  key: string;
  isSystem: boolean;
  localeValues: Record<string, string>;
  localePresent: Record<string, boolean>;
};

// Read-only reference cell for the default language
function DefaultCell({ row, lang }: { row: TranslationRow; lang: Language }) {
  const value = row.localeValues[lang.code] ?? FILE_DEFAULTS[lang.code]?.[row.key] ?? "";
  return (
    <div className="py-2 min-w-[220px]">
      <p className="text-sm text-foreground leading-snug">{value || <span className="text-muted-foreground italic">—</span>}</p>
    </div>
  );
}

// Editable cell for the target language
function EditableCell({
  row, lang, onUpdate, onReset,
}: {
  row: TranslationRow;
  lang: Language;
  onUpdate: (key: string, locale: string, value: string) => Promise<void>;
  onReset: (key: string, locale: string) => Promise<void>;
}) {
  const storedValue = row.localeValues[lang.code] ?? "";
  const fileDefault = FILE_DEFAULTS[lang.code]?.[row.key] ?? "";
  const isMissing = !row.localePresent[lang.code] || storedValue === "";
  const isCustomised = storedValue !== "" && storedValue !== fileDefault;

  return (
    <div className="space-y-1 py-2 min-w-[240px]">
      {isMissing && (
        <div className="flex items-center gap-1 text-[10px] text-amber-600">
          <AlertCircle className="h-3 w-3" /> Missing translation
        </div>
      )}
      <div className="flex gap-1">
        <Input
          key={`${row.key}-${lang.code}-${storedValue}`}
          className="h-8 text-sm"
          defaultValue={storedValue}
          placeholder={fileDefault || "Enter translation…"}
          onBlur={(e) => {
            const val = e.target.value.trim();
            if (val !== storedValue) onUpdate(row.key, lang.code, val);
          }}
        />
        {isCustomised && (
          <Button
            variant="ghost" size="icon"
            className="h-8 w-8 shrink-0 text-muted-foreground"
            onClick={() => onReset(row.key, lang.code)}
            title={row.isSystem ? "Reset to default" : "Clear override"}
          >
            <RotateCcw className="h-3 w-3" />
          </Button>
        )}
      </div>
    </div>
  );
}

export default function TranslationsPage() {
  const [showMissingOnly, setShowMissingOnly] = useState(false);
  const [addLangOpen, setAddLangOpen] = useState(false);
  const [newLangCode, setNewLangCode] = useState("");
  const [newLangName, setNewLangName] = useState("");
  const [selectedLocale, setSelectedLocale] = useState<string | null>(null);

  const { data: langData, loading: langLoading, error: langError, refetch: refetchLanguages } = useQuery(GET_LANGUAGES);
  const { data: overrideData, loading: overrideLoading, refetch: refetchOverrides } = useQuery(GET_ALL_OVERRIDES);

  const languages: Language[] = langData?.languages ?? [];
  const defaultLang = languages.find((l) => l.isDefault) ?? languages[0] ?? null;
  const otherLanguages = languages.filter((l) => l.isActive && !l.isDefault);

  // Auto-select first non-default language once languages load
  const effectiveSelectedLocale = selectedLocale ?? otherLanguages[0]?.code ?? null;
  const targetLang = languages.find((l) => l.code === effectiveSelectedLocale) ?? null;

  const allOverrides: any[] = overrideData?.allTranslationOverrides ?? [];

  const [updateOverride] = useMutation(UPDATE_OVERRIDE);
  const [resetOverride] = useMutation(RESET_OVERRIDE);
  const [addLanguage, { loading: addingLang }] = useMutation(ADD_LANGUAGE);
  const [deleteLanguage] = useMutation(DELETE_LANGUAGE);

  const rows = useMemo<TranslationRow[]>(() => {
    const overrideIndex: Record<string, Record<string, string>> = {};
    const presentIndex: Record<string, Record<string, boolean>> = {};

    for (const o of allOverrides) {
      if (!overrideIndex[o.key]) overrideIndex[o.key] = {};
      if (!presentIndex[o.key]) presentIndex[o.key] = {};
      overrideIndex[o.key][o.locale] = o.value;
      presentIndex[o.key][o.locale] = true;
    }

    const allKeys = new Set<string>([
      ...Object.values(FILE_DEFAULTS).flatMap((d) => Object.keys(d)),
      ...Object.keys(overrideIndex),
    ]);

    return Array.from(allKeys).sort().map((key) => ({
      key,
      isSystem: Object.values(FILE_DEFAULTS).some((flat) => key in flat),
      localeValues: overrideIndex[key] ?? {},
      localePresent: Object.fromEntries(
        languages.map((l) => [l.code, !!presentIndex[key]?.[l.code]])
      ),
    }));
  }, [allOverrides, languages]);

  const filtered = useMemo(() => {
    if (!showMissingOnly || !targetLang) return rows;
    return rows.filter((r) =>
      !r.localePresent[targetLang.code] || r.localeValues[targetLang.code] === ""
    );
  }, [rows, showMissingOnly, targetLang]);

  const handleUpdate = async (key: string, locale: string, value: string) => {
    try {
      await updateOverride({ variables: { key, locale, value } });
      await refetchOverrides();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleReset = async (key: string, locale: string) => {
    try {
      await resetOverride({ variables: { key, locale } });
      await refetchOverrides();
      toast.success("Reset to default");
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleAddLanguage = async () => {
    const code = newLangCode.trim().toLowerCase();
    const name = newLangName.trim();
    if (!code || !name) return;
    try {
      await addLanguage({ variables: { code, name } });
      await Promise.all([refetchLanguages(), refetchOverrides()]);
      setSelectedLocale(code);
      setAddLangOpen(false);
      setNewLangCode("");
      setNewLangName("");
      toast.success(`Language "${name}" added`);
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleDeleteLanguage = async (lang: Language) => {
    if (!confirm(`Delete language "${lang.name}"? All its translations will be removed.`)) return;
    try {
      await deleteLanguage({ variables: { code: lang.code } });
      if (effectiveSelectedLocale === lang.code) setSelectedLocale(null);
      await Promise.all([refetchLanguages(), refetchOverrides()]);
      toast.success(`Language "${lang.name}" deleted`);
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const columns = useMemo<DataTableColumn<TranslationRow>[]>(() => {
    const cols: DataTableColumn<TranslationRow>[] = [
      {
        id: "key",
        header: "Key",
        accessor: (row) => (
          <div className="flex flex-col gap-1 max-w-[200px]">
            <span className="font-mono text-[10px] break-all text-muted-foreground">{row.key}</span>
            {row.isSystem ? (
              <Badge variant="outline" className="w-fit text-[9px] gap-1 text-slate-500 border-slate-300">
                <Lock className="h-2.5 w-2.5" /> System
              </Badge>
            ) : (
              Object.values(row.localeValues).some(Boolean) && (
                <Badge variant="outline" className="w-fit text-[9px] bg-amber-50 text-amber-700 border-amber-200">
                  Custom
                </Badge>
              )
            )}
          </div>
        ),
        sortKey: "key",
      },
    ];

    if (defaultLang) {
      cols.push({
        id: `default-${defaultLang.code}`,
        header: `${defaultLang.name} (default)`,
        accessor: (row) => <DefaultCell row={row} lang={defaultLang} />,
      });
    }

    if (targetLang && targetLang.code !== defaultLang?.code) {
      cols.push({
        id: `target-${targetLang.code}`,
        header: targetLang.name,
        accessor: (row) => (
          <EditableCell row={row} lang={targetLang} onUpdate={handleUpdate} onReset={handleReset} />
        ),
      });
    }

    return cols;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [defaultLang, targetLang, rows]);

  const missingCount = targetLang
    ? rows.filter((r) => !r.localePresent[targetLang.code] || r.localeValues[targetLang.code] === "").length
    : 0;

  return (
    <>
      <TablePageCard
        title={
          <div className="flex items-center gap-2">
            <Globe className="h-6 w-6 text-fdh-orange" />
            <span>Translation Management</span>
          </div>
        }
        error={langError?.message}
        controls={
          <div className="flex items-center gap-2 shrink-0">
            {/* Language selector — pick the target language to translate into */}
            {otherLanguages.length > 0 && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="sm" className="gap-2">
                    {targetLang ? (
                      <><span className="font-medium">{targetLang.name}</span><span className="text-muted-foreground text-xs">{targetLang.code.toUpperCase()}</span></>
                    ) : "Select language"}
                    <ChevronDown className="h-3 w-3 text-muted-foreground" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-52">
                  <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Translate into</DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  {otherLanguages.map((lang) => (
                    <DropdownMenuItem
                      key={lang.code}
                      className="flex items-center justify-between"
                      onSelect={() => setSelectedLocale(lang.code)}
                    >
                      <span>{lang.name} <span className="text-muted-foreground text-xs">{lang.code.toUpperCase()}</span></span>
                      {lang.code === effectiveSelectedLocale && <Check className="h-3.5 w-3.5 text-primary" />}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )}

            {/* Languages management dropdown */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="gap-2">
                  <Globe className="h-4 w-4" />
                  Languages
                  <ChevronDown className="h-3 w-3 text-muted-foreground" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel className="text-xs text-muted-foreground font-normal">Manage languages</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {languages.map((lang) => (
                  <DropdownMenuItem
                    key={lang.code}
                    className="flex items-center justify-between group"
                    onSelect={(e) => e.preventDefault()}
                  >
                    <div className="flex items-center gap-2">
                      {lang.isSystem && <Lock className="h-3 w-3 text-muted-foreground shrink-0" />}
                      <span>{lang.name}</span>
                      <span className="text-muted-foreground text-xs">{lang.code.toUpperCase()}</span>
                      {lang.isDefault && <Badge variant="outline" className="text-[9px] py-0">default</Badge>}
                    </div>
                    {!lang.isSystem && (
                      <button
                        className="opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-destructive transition-opacity"
                        onClick={() => handleDeleteLanguage(lang)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </DropdownMenuItem>
                ))}
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => setAddLangOpen(true)} className="gap-2 cursor-pointer">
                  <Plus className="h-3.5 w-3.5" /> Add language
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Export / Import — only when a target language is selected */}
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
      >
        <div className="space-y-4">
          <div className="flex gap-2 justify-end">
            <Button
              variant={showMissingOnly ? "default" : "outline"}
              size="sm"
              className="gap-2 shrink-0"
              onClick={() => setShowMissingOnly((v) => !v)}
              disabled={!targetLang}
            >
              <AlertCircle className="h-4 w-4" />
              Missing
              {missingCount > 0 && (
                <Badge variant={showMissingOnly ? "secondary" : "destructive"} className="ml-1 text-[10px] px-1.5 py-0">
                  {missingCount}
                </Badge>
              )}
            </Button>
          </div>

          <DataTable<TranslationRow>
            data={filtered}
            columns={columns}
            pageSize={10}
            showRowNumbers
            searchPlaceholder="Search keys or text…"
            filterFn={(row, q) => {
              if (row.key.toLowerCase().includes(q)) return true;
              return Object.values(row.localeValues).some((v) => v.toLowerCase().includes(q));
            }}
          />
        </div>
      </TablePageCard>

      <Dialog open={addLangOpen} onOpenChange={setAddLangOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Language</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1">
              <Label>Language Code</Label>
              <Input
                placeholder="e.g. fr, sw, ny"
                value={newLangCode}
                onChange={(e) => setNewLangCode(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">ISO 639-1 two-letter code</p>
            </div>
            <div className="space-y-1">
              <Label>Language Name</Label>
              <Input
                placeholder="e.g. French, Swahili, Chichewa"
                value={newLangName}
                onChange={(e) => setNewLangName(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" className="text-muted-foreground" onClick={() => setAddLangOpen(false)}>Cancel</Button>
            <Button onClick={handleAddLanguage} disabled={addingLang || !newLangCode || !newLangName}>
              {addingLang && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Add Language
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

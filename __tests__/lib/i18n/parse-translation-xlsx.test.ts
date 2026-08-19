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

  it("coerces numeric cell values to string", () => {
    const rows = [{ key: "common.actions.save", English: "Save", pt: 42 as any }];
    const result = parseTranslationXlsx(rows, "pt", allKeys);
    expect(result.toUpdate).toEqual([{ key: "common.actions.save", value: "42" }]);
  });
});

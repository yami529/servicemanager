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

  if (!/^[a-z]{2,8}(-[a-zA-Z0-9]{2,8})*$/.test(locale)) {
    return NextResponse.json({ error: "Invalid locale format" }, { status: 400 });
  }

  const englishKeys = flattenObject(getDictionary("en"));
  const overrides = await i18nService.getOverrides(locale);

  // Missing = no override exists, or override value is empty string
  const missingEntries = Object.entries(englishKeys).filter(
    ([key]) => !overrides[key]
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

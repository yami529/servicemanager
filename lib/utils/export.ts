/**
 * Generic XLSX and PDF export utilities for table data.
 * XLSX uses xlsx-js-style (already in project dependencies).
 * PDF uses jspdf + jspdf-autotable.
 */
import * as XLSX from "xlsx-js-style";

export type ExportColumn<T> = {
  header: string;
  accessor: (row: T) => string | number | boolean | null | undefined;
};

export function exportToXLSX<T>(
  data: T[],
  columns: ExportColumn<T>[],
  filename: string
): void {
  if (data.length === 0) return;

  const headers = columns.map((c) => c.header);
  const rows = data.map((row) =>
    columns.map((c) => {
      const value = c.accessor(row);
      return value == null ? "" : String(value);
    })
  );

  const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Sheet1");

  const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
  const blob = new Blob([buf], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename.endsWith(".xlsx") ? filename : `${filename}.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export async function exportToPDF<T>(
  data: T[],
  columns: ExportColumn<T>[],
  filename: string,
  title?: string
): Promise<void> {
  if (data.length === 0) return;

  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);

  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });

  if (title) {
    doc.setFontSize(16);
    doc.text(title, 40, 40);
    doc.setFontSize(10);
    doc.text(`Generated: ${new Date().toLocaleString()}`, 40, 58);
  }

  const head = [columns.map((c) => c.header)];
  const body = data.map((row) =>
    columns.map((c) => {
      const value = c.accessor(row);
      return value == null ? "" : String(value);
    })
  );

  autoTable(doc, {
    head,
    body,
    startY: title ? 70 : 40,
    styles: { fontSize: 9, cellPadding: 4 },
    headStyles: { fillColor: [245, 158, 11], textColor: 255 },
    alternateRowStyles: { fillColor: [243, 244, 246] },
    margin: { left: 40, right: 40 },
  });

  doc.save(filename.endsWith(".pdf") ? filename : `${filename}.pdf`);
}

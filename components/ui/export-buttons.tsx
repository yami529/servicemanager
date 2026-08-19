"use client";

import { FileSpreadsheet, FileText } from "lucide-react";
import { FdhActionButton } from "@/components/ui/fdh-action-button";
import type { ExportColumn } from "@/lib/utils/export";

export type { ExportColumn };

export interface ExportButtonsProps<T> {
  data: T[];
  columns: ExportColumn<T>[];
  filename: string;
  pdfTitle?: string;
}

export function ExportButtons<T>({
  data,
  columns,
  filename,
  pdfTitle,
}: ExportButtonsProps<T>) {
  const handleXLSX = () => {
    if (data.length === 0) return;
    import("@/lib/utils/export").then(({ exportToXLSX }) => {
      exportToXLSX(data, columns, filename);
    });
  };

  const handlePDF = () => {
    if (data.length === 0) return;
    import("@/lib/utils/export").then(({ exportToPDF }) => {
      void exportToPDF(data, columns, filename, pdfTitle);
    });
  };

  return (
    <div className="flex items-center gap-2 rounded-lg border border-border/60 bg-muted px-3 py-1.5 shadow-[inset_0_2px_6px_rgb(0_0_0_/_0.12)]">
      <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-widest">
        Export
      </span>
      <FdhActionButton
        variant="success"
        size="sm"
        icon={<FileSpreadsheet className="h-4 w-4" />}
        onClick={handleXLSX}
      >
        Excel
      </FdhActionButton>
      <FdhActionButton
        variant="reject"
        size="sm"
        icon={<FileText className="h-4 w-4" />}
        onClick={handlePDF}
      >
        PDF
      </FdhActionButton>
    </div>
  );
}

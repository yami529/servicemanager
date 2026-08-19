"use client";

import { DataTable, DataTableColumn } from "@/components/data-table";
import { Badge } from "@/components/ui/badge";
import { CheckCircle, XCircle } from "lucide-react";
import { ColumnDef } from "@/lib/reports/definitions";
import { useRegionCurrency } from "@/hooks/use-region-currency";

interface ReportTableProps {
  columns: ColumnDef[];
  rows: Record<string, any>[];
  loading?: boolean;
  serverPage?: number;
  serverTotalPages?: number;
  serverTotal?: number;
  onPageChange?: (page: number) => void;
}

export function ReportTable({
  columns,
  rows,
  loading,
  serverPage,
  serverTotalPages,
  serverTotal,
  onPageChange,
}: ReportTableProps) {
  const regionCurrency = useRegionCurrency();
  const dataTableColumns: DataTableColumn<Record<string, any>>[] = columns.map(
    (col) => ({
      id: col.key,
      header: col.label,
      accessor: (row: Record<string, any>) => {
        const value = row[col.key];
        if (value == null) return "—";

        if (col.type === "badge") {
          return (
            <Badge variant="outline" className="capitalize">
              {String(value)}
            </Badge>
          );
        }

        if (col.type === "boolean") {
          return value === true ? (
            <CheckCircle className="h-4 w-4 text-green-500" />
          ) : (
            <XCircle className="h-4 w-4 text-red-400" />
          );
        }

        if (col.type === "amount") {
          return typeof value === "number"
            ? `${regionCurrency ?? ""} ${value.toLocaleString("en-MW", { minimumFractionDigits: 2 })}`
            : String(value);
        }

        if (col.type === "date") {
          const date = value instanceof Date ? value : new Date(value);
          if (isNaN(date.getTime())) return "—";
          return date.toLocaleString("en-GB", {
            day: "2-digit",
            month: "short",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
          });
        }

        return String(value);
      },
      alignRight: col.align === "right",
      alignCenter: col.align === "center",
    })
  );

  return (
    <DataTable
      data={rows}
      columns={dataTableColumns}
      serverPage={serverPage}
      serverTotalPages={serverTotalPages}
      serverTotal={serverTotal}
      onPageChange={onPageChange}
      serverLoading={loading}
      hideSearch
      showRowNumbers
    />
  );
}

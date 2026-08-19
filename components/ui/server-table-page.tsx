"use client";

import React from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TablePageCard } from "@/components/ui/table-page-card";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { DataTable, type DataTableColumn, COMMON_TABLE_HEADERS } from "@/components/data-table";
import { ExportButtons } from "@/components/ui/export-buttons";
import type { ExportColumn } from "@/lib/utils/export";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useDisplayData } from "@/hooks/use-display-data";
import { useI18n } from "@/components/providers/i18n-provider";
import type { TablePageState } from "@/hooks/use-server-table-page";

export type { ExportColumn };
export type { TablePageState };

export type DateRangeFilterConfig = {
  type: "date-range";
  label?: string;
  onReset?: () => void;
} & (
  | { dateFrom?: undefined; dateTo?: undefined; onDateFromChange?: undefined; onDateToChange?: undefined }
  | { dateFrom: string; dateTo: string; onDateFromChange: (v: string) => void; onDateToChange: (v: string) => void }
);

export type SelectFilterConfig = {
  type: "select";
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
  placeholder?: string;
  width?: string;
};

export type FilterConfig = DateRangeFilterConfig | SelectFilterConfig;

export interface ServerTablePageProps<T extends Record<string, any>> {
  table: TablePageState;
  data: T[] | undefined;
  loading: boolean;
  error?: string;
  onRefetch: () => void;
  pagination?: { page: number; totalPages: number; total: number };
  title: React.ReactNode;
  columns: DataTableColumn<T>[];
  rowNumberHeader?: string;
  searchableKeys?: (keyof T & string)[];
  searchPlaceholder?: string;
  initialSortKey?: string;
  filters?: FilterConfig[];
  exportable?: boolean;
  exportColumns?: ExportColumn<T>[];
  exportFilename?: string;
  exportPdfTitle?: string;
  controls?: React.ReactNode;
  compact?: boolean;
}

export function ServerTablePage<T extends Record<string, any>>({
  table,
  data,
  loading,
  error,
  onRefetch,
  pagination,
  title,
  columns,
  rowNumberHeader,
  searchableKeys,
  searchPlaceholder,
  initialSortKey,
  filters,
  exportable,
  exportColumns,
  exportFilename,
  exportPdfTitle,
  controls,
  compact,
}: ServerTablePageProps<T>) {
  const { translate } = useI18n();
  const { data: displayData, hasData } = useDisplayData(data);

  const renderFilter = (f: FilterConfig, i: number) => {
    if (f.type === "date-range") {
      const from = f.dateFrom ?? table.dateFrom;
      const to = f.dateTo ?? table.dateTo;
      const onFromChange = f.onDateFromChange ?? table.onDateFromChange;
      const onToChange = f.onDateToChange ?? table.onDateToChange;
      const onReset = f.onReset ?? table.onResetDateRange;
      return (
        <React.Fragment key={`date-range-${i}`}>
          {f.label && (
            <span className="text-xs font-medium text-muted-foreground">{f.label}</span>
          )}
          <div className="flex items-center gap-2">
            <label className="text-sm text-muted-foreground">{translate("common.date.from")}</label>
            <Input
              type="date"
              role="textbox"
              value={from}
              onChange={(e) => onFromChange(e.target.value)}
              className="h-8 w-auto text-sm"
            />
          </div>
          <div className="flex items-center gap-2">
            <label className="text-sm text-muted-foreground">{translate("common.date.to")}</label>
            <Input
              type="date"
              role="textbox"
              value={to}
              onChange={(e) => onToChange(e.target.value)}
              className="h-8 w-auto text-sm"
            />
          </div>
          <Button variant="outline" size="sm" className="h-8" onClick={onReset}>
            {translate("common.date.thisMonth")}
          </Button>
        </React.Fragment>
      );
    }

    if (f.type === "select") {
      return (
        <Select key={`select-${i}`} value={f.value} onValueChange={f.onChange}>
          <SelectTrigger className={`h-9 ${f.width ?? "w-[160px]"}`}>
            <SelectValue placeholder={f.placeholder} />
          </SelectTrigger>
          <SelectContent>
            {f.options.map((opt) => (
              <SelectItem key={opt.value} value={opt.value}>
                {opt.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      );
    }

    return null;
  };

  const filterBar = filters?.length ? (
    <div className="flex flex-wrap items-center gap-3">
      {filters.map(renderFilter)}
    </div>
  ) : undefined;

  const headerControls = (
    <div className="flex items-center gap-2 flex-wrap">
      <Button
        onClick={onRefetch}
        variant="outline"
        size="sm"
        className="text-muted-foreground"
        disabled={loading}
      >
        <RefreshCw className={`h-4 w-4 mr-2 ${loading ? "animate-spin" : ""}`} />
        {translate("common.actions.refresh")}
      </Button>
      {controls}
      {exportable && exportColumns && exportFilename && (
        <ExportButtons
          data={displayData}
          columns={exportColumns}
          filename={exportFilename}
          pdfTitle={exportPdfTitle}
        />
      )}
    </div>
  );

  const dataTable = (
    <DataTable
      columns={columns}
      data={displayData}
      showRowNumbers
      rowNumberHeader={rowNumberHeader ?? COMMON_TABLE_HEADERS.index}
      serverPage={pagination?.page ?? 1}
      serverTotalPages={pagination?.totalPages ?? 1}
      serverTotal={pagination?.total ?? 0}
      serverLoading={loading && !hasData}
      onPageChange={table.onPageChange}
      onPageSizeChange={table.onPageSizeChange}
      onSearch={table.onSearch}
      searchableKeys={searchableKeys}
      searchPlaceholder={searchPlaceholder}
      initialSortKey={initialSortKey}
      filters={filterBar}
    />
  );

  if (compact) {
    return (
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>{title}</CardTitle>
          {headerControls}
        </CardHeader>
        <CardContent>
          {error && <p className="text-sm text-destructive mb-4">{error}</p>}
          {dataTable}
        </CardContent>
      </Card>
    );
  }

  return (
    <TablePageCard
      title={title}
      error={error}
      controls={headerControls}
    >
      {dataTable}
    </TablePageCard>
  );
}

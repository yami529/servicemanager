import { useState } from "react";
import { useServerTable } from "@/hooks/use-server-table";
import { getCurrentMonthRange } from "@/lib/utils";

export interface TablePageVars {
  page: number;
  pageSize: number;
  search: string | undefined;
  dateFrom: string | undefined;
  dateTo: string | undefined;
}

export interface TablePageState {
  page: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  onSearch: (query: string) => void;
  dateFrom: string;
  dateTo: string;
  onDateFromChange: (v: string) => void;
  onDateToChange: (v: string) => void;
  onResetDateRange: () => void;
}

export function useServerTablePage(options?: {
  defaultPageSize?: number;
  defaultDateRange?: { from: string; to: string } | null;
}): {
  vars: TablePageVars;
  tableProps: TablePageState;
} {
  const server = useServerTable(options?.defaultPageSize ?? 10);
  const initialRange = options?.defaultDateRange === null
    ? { from: "", to: "" }
    : options?.defaultDateRange ?? getCurrentMonthRange();
  const [dateFrom, setDateFrom] = useState(() => initialRange.from);
  const [dateTo, setDateTo] = useState(() => initialRange.to);

  const onDateFromChange = (v: string) => {
    setDateFrom(v);
    server.tableProps.onPageChange(1);
  };

  const onDateToChange = (v: string) => {
    setDateTo(v);
    server.tableProps.onPageChange(1);
  };

  const onResetDateRange = () => {
    const range = options?.defaultDateRange === null
      ? { from: "", to: "" }
      : options?.defaultDateRange ?? getCurrentMonthRange();
    setDateFrom(range.from);
    setDateTo(range.to);
    server.tableProps.onPageChange(1);
  };

  return {
    vars: {
      ...server.vars,
      dateFrom: dateFrom ? new Date(dateFrom + "T00:00:00.000Z").toISOString() : undefined,
      dateTo: dateTo ? new Date(dateTo + "T23:59:59.999Z").toISOString() : undefined,
    },
    tableProps: {
      page: server.vars.page,
      pageSize: server.vars.pageSize,
      onPageChange: server.tableProps.onPageChange,
      onPageSizeChange: server.tableProps.onPageSizeChange,
      onSearch: server.tableProps.onSearch,
      dateFrom,
      dateTo,
      onDateFromChange,
      onDateToChange,
      onResetDateRange,
    },
  };
}

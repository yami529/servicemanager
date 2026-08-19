import React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ServerTablePage, type FilterConfig } from "@/components/ui/server-table-page";
import type { TablePageState } from "@/hooks/use-server-table-page";
import type { DataTableColumn } from "@/components/data-table";

vi.mock("@/components/providers/i18n-provider", () => ({
  useI18n: () => ({ translate: (k: string) => k }),
}));

vi.mock("@/components/ui/select", () => ({
  Select: ({ children, value, onValueChange }: { children: React.ReactNode; value: string; onValueChange: (v: string) => void }) => (
    <select role="combobox" value={value} onChange={(e) => onValueChange(e.target.value)}>{children}</select>
  ),
  SelectTrigger: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  SelectContent: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  SelectItem: ({ value, children }: { value: string; children: React.ReactNode }) => <option value={value}>{children}</option>,
  SelectValue: ({ placeholder }: { placeholder?: string }) => <span>{placeholder}</span>,
}));

interface Row { id: number; name: string; }

const columns: DataTableColumn<Row>[] = [
  { id: "name", header: "Name", accessor: (r) => r.name },
];

const data: Row[] = [{ id: 1, name: "Alice" }, { id: 2, name: "Bob" }];

function makeTableState(overrides: Partial<TablePageState> = {}): TablePageState {
  return {
    page: 1,
    pageSize: 10,
    onPageChange: vi.fn(),
    onPageSizeChange: vi.fn(),
    onSearch: vi.fn(),
    dateFrom: "2026-05-01",
    dateTo: "2026-05-31",
    onDateFromChange: vi.fn(),
    onDateToChange: vi.fn(),
    onResetDateRange: vi.fn(),
    ...overrides,
  };
}

describe("ServerTablePage", () => {
  it("renders title", () => {
    render(
      <ServerTablePage
        table={makeTableState()}
        title="Checkbook Requests"
        data={data}
        loading={false}
        onRefetch={vi.fn()}
        columns={columns}
      />
    );
    expect(screen.getByText("Checkbook Requests")).toBeInTheDocument();
  });

  it("renders refresh button that calls onRefetch", () => {
    const onRefetch = vi.fn();
    render(
      <ServerTablePage
        table={makeTableState()}
        title="Test"
        data={data}
        loading={false}
        onRefetch={onRefetch}
        columns={columns}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: /common.actions.refresh/i }));
    expect(onRefetch).toHaveBeenCalledOnce();
  });

  it("renders ExportButtons when exportable + exportColumns + exportFilename provided", () => {
    render(
      <ServerTablePage
        table={makeTableState()}
        title="Test"
        data={data}
        loading={false}
        onRefetch={vi.fn()}
        columns={columns}
        exportable
        exportColumns={[{ header: "Name", accessor: (r: Row) => r.name }]}
        exportFilename="test-export"
      />
    );
    expect(screen.getByText("Excel")).toBeInTheDocument();
    expect(screen.getByText("PDF")).toBeInTheDocument();
  });

  it("does not render ExportButtons when exportable is false", () => {
    render(
      <ServerTablePage
        table={makeTableState()}
        title="Test"
        data={data}
        loading={false}
        onRefetch={vi.fn()}
        columns={columns}
        exportable={false}
        exportColumns={[{ header: "Name", accessor: (r: Row) => r.name }]}
        exportFilename="test-export"
      />
    );
    expect(screen.queryByText("Excel")).not.toBeInTheDocument();
  });

  it("does not render ExportButtons when exportable is true but exportColumns is missing", () => {
    render(
      <ServerTablePage
        table={makeTableState()}
        title="Test"
        data={data}
        loading={false}
        onRefetch={vi.fn()}
        columns={columns}
        exportable
        exportFilename="test-export"
      />
    );
    expect(screen.queryByText("Excel")).not.toBeInTheDocument();
  });

  it("renders date range inputs when date-range filter configured", () => {
    const filters: FilterConfig[] = [{ type: "date-range" }];
    render(
      <ServerTablePage
        table={makeTableState()}
        title="Test"
        data={data}
        loading={false}
        onRefetch={vi.fn()}
        columns={columns}
        filters={filters}
      />
    );
    const dateInputs = document.querySelectorAll("input[type='date']");
    expect(dateInputs).toHaveLength(2);
    expect(screen.getByRole("button", { name: /common.date.thisMonth/i })).toBeInTheDocument();
  });

  it("renders date-range label when provided", () => {
    const filters: FilterConfig[] = [{ type: "date-range", label: "Request Date" }];
    render(
      <ServerTablePage
        table={makeTableState()}
        title="Test"
        data={data}
        loading={false}
        onRefetch={vi.fn()}
        columns={columns}
        filters={filters}
      />
    );
    expect(screen.getByText("Request Date")).toBeInTheDocument();
  });

  it("date-range filter uses hook state (table.dateFrom/dateTo) when no controlled props", () => {
    const tableState = makeTableState({ dateFrom: "2026-03-01", dateTo: "2026-03-31" });
    const filters: FilterConfig[] = [{ type: "date-range" }];
    render(
      <ServerTablePage
        table={tableState}
        title="Test"
        data={data}
        loading={false}
        onRefetch={vi.fn()}
        columns={columns}
        filters={filters}
      />
    );
    expect(screen.getByDisplayValue("2026-03-01")).toBeInTheDocument();
    expect(screen.getByDisplayValue("2026-03-31")).toBeInTheDocument();
  });

  it("date-range filter uses controlled dateFrom when provided", () => {
    const filters: FilterConfig[] = [{
      type: "date-range",
      dateFrom: "2025-06-01",
      dateTo: "2025-06-30",
      onDateFromChange: vi.fn(),
      onDateToChange: vi.fn(),
      onReset: vi.fn(),
    }];
    render(
      <ServerTablePage
        table={makeTableState({ dateFrom: "2026-05-01" })}
        title="Test"
        data={data}
        loading={false}
        onRefetch={vi.fn()}
        columns={columns}
        filters={filters}
      />
    );
    expect(screen.getByDisplayValue("2025-06-01")).toBeInTheDocument();
  });

  it("renders select filter with options", () => {
    const filters: FilterConfig[] = [{
      type: "select",
      value: "ALL",
      options: [
        { value: "ALL", label: "All" },
        { value: "PENDING", label: "Pending" },
      ],
      onChange: vi.fn(),
    }];
    render(
      <ServerTablePage
        table={makeTableState()}
        title="Test"
        data={data}
        loading={false}
        onRefetch={vi.fn()}
        columns={columns}
        filters={filters}
      />
    );
    expect(screen.getByRole("combobox")).toBeInTheDocument();
  });

  it("select filter calls onChange when option selected", () => {
    const onChange = vi.fn();
    const filters: FilterConfig[] = [{
      type: "select",
      value: "ALL",
      options: [
        { value: "ALL", label: "All" },
        { value: "PENDING", label: "Pending" },
      ],
      onChange,
    }];
    render(
      <ServerTablePage
        table={makeTableState()}
        title="Test"
        data={data}
        loading={false}
        onRefetch={vi.fn()}
        columns={columns}
        filters={filters}
      />
    );
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "PENDING" } });
    expect(onChange).toHaveBeenCalledWith("PENDING");
  });

  it("refresh button is disabled when loading", () => {
    render(
      <ServerTablePage
        table={makeTableState()}
        title="Test"
        data={undefined}
        loading={true}
        onRefetch={vi.fn()}
        columns={columns}
      />
    );
    expect(screen.getByRole("button", { name: /common.actions.refresh/i })).toBeDisabled();
  });

  it("shows skeleton rows when serverLoading (first load with no data)", () => {
    render(
      <ServerTablePage
        table={makeTableState()}
        title="Test"
        data={undefined}
        loading={true}
        onRefetch={vi.fn()}
        columns={columns}
        pagination={{ page: 1, totalPages: 5, total: 50 }}
      />
    );
    const skeletons = document.querySelectorAll(".animate-pulse");
    expect(skeletons.length).toBeGreaterThan(0);
    expect(screen.queryByText("Alice")).not.toBeInTheDocument();
    expect(screen.queryByText("Bob")).not.toBeInTheDocument();
  });

  it("shows error message", () => {
    render(
      <ServerTablePage
        table={makeTableState()}
        title="Test"
        data={undefined}
        loading={false}
        error="Something went wrong"
        onRefetch={vi.fn()}
        columns={columns}
      />
    );
    expect(screen.getByText("Something went wrong")).toBeInTheDocument();
  });

  it("renders extra controls slot", () => {
    render(
      <ServerTablePage
        table={makeTableState()}
        title="Test"
        data={data}
        loading={false}
        onRefetch={vi.fn()}
        columns={columns}
        controls={<button>Custom Action</button>}
      />
    );
    expect(screen.getByRole("button", { name: "Custom Action" })).toBeInTheDocument();
  });
});

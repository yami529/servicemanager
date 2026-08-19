import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { DataTable, type DataTableColumn } from "@/components/data-table";

vi.mock("@/components/providers/i18n-provider", () => ({
  useI18n: () => ({ translate: (k: string) => k }),
}));

interface Row { id: number; name: string; }

const columns: DataTableColumn<Row>[] = [
  { id: "name", header: "Name", accessor: (r) => r.name },
];

const data: Row[] = [
  { id: 1, name: "Alice" },
  { id: 2, name: "Bob" },
];

describe("DataTable server mode", () => {
  it("renders all provided data without client-side slicing", () => {
    render(
      <DataTable
        data={data}
        columns={columns}
        onSearch={vi.fn()}
        onPageChange={vi.fn()}
        onPageSizeChange={vi.fn()}
        serverPage={1}
        serverTotalPages={3}
        serverTotal={60}
      />
    );
    expect(screen.getByText("Alice")).toBeInTheDocument();
    expect(screen.getByText("Bob")).toBeInTheDocument();
  });

  it("calls onSearch when search input changes", async () => {
    const onSearch = vi.fn();
    render(
      <DataTable
        data={data}
        columns={columns}
        onSearch={onSearch}
        onPageChange={vi.fn()}
        onPageSizeChange={vi.fn()}
        serverPage={1}
        serverTotalPages={1}
        serverTotal={2}
      />
    );
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "ali" } });
    await waitFor(() => expect(onSearch).toHaveBeenCalledWith("ali"), { timeout: 1000 });
  });

  it("calls onPageChange when Next is clicked", () => {
    const onPageChange = vi.fn();
    render(
      <DataTable
        data={data}
        columns={columns}
        onSearch={vi.fn()}
        onPageChange={onPageChange}
        onPageSizeChange={vi.fn()}
        serverPage={1}
        serverTotalPages={3}
        serverTotal={60}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: /next/i }));
    expect(onPageChange).toHaveBeenCalledWith(2);
  });

  it("renders skeleton rows when serverLoading is true", () => {
    const { container } = render(
      <DataTable
        data={data}
        columns={columns}
        onSearch={vi.fn()}
        onPageChange={vi.fn()}
        onPageSizeChange={vi.fn()}
        serverPage={1}
        serverTotalPages={1}
        serverTotal={2}
        serverLoading={true}
      />
    );
    const skeletons = container.querySelectorAll("tbody .animate-pulse");
    expect(skeletons.length).toBeGreaterThan(0);
  });

  it("reflects controlled search prop in input value", () => {
    const onSearch = vi.fn();
    render(
      <DataTable
        data={data}
        columns={columns}
        search="controlled"
        onSearch={onSearch}
        onPageChange={vi.fn()}
        onPageSizeChange={vi.fn()}
        serverPage={1}
        serverTotalPages={1}
        serverTotal={2}
      />
    );
    const input = screen.getByRole("textbox") as HTMLInputElement;
    expect(input.value).toBe("controlled");
  });

  it("calls onSearch in controlled mode without mutating internal state", async () => {
    const onSearch = vi.fn();
    render(
      <DataTable
        data={data}
        columns={columns}
        search="initial"
        onSearch={onSearch}
        onPageChange={vi.fn()}
        onPageSizeChange={vi.fn()}
        serverPage={1}
        serverTotalPages={1}
        serverTotal={2}
      />
    );
    const input = screen.getByRole("textbox") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "typed" } });
    await waitFor(() => expect(onSearch).toHaveBeenCalledWith("typed"), { timeout: 1000 });
    // Input should still show the prop value because parent hasn't updated it yet
    expect(input.value).toBe("initial");
  });
});


describe("DataTable toolbar and filters slot", () => {
  it("renders filters content right-aligned in the toolbar when provided", () => {
    render(
      <DataTable
        data={data}
        columns={columns}
        filters={<select data-testid="status-filter"><option>All</option></select>}
      />
    );
    expect(screen.getByTestId("status-filter")).toBeInTheDocument();
  });

  it("renders nothing in the filters slot when filters prop is absent", () => {
    const { container } = render(<DataTable data={data} columns={columns} />);
    // Toolbar row should only contain the search input
    const toolbar = container.querySelector("[data-testid='toolbar']");
    // The rows-per-page input now lives in the footer, not the toolbar
    // Confirm: only one input in the toolbar (the search box)
    const toolbarInputs = toolbar?.querySelectorAll("input") ?? [];
    expect(toolbarInputs.length).toBe(1);
  });

  it("rows-per-page input appears in the pagination footer, not the toolbar", () => {
    render(
      <DataTable
        data={data}
        columns={columns}
        onSearch={vi.fn()}
        onPageChange={vi.fn()}
        onPageSizeChange={vi.fn()}
        serverPage={1}
        serverTotalPages={3}
        serverTotal={60}
      />
    );
    const footer = screen.getByTestId("pagination-footer");
    expect(footer.querySelector("input[type='number']")).toBeInTheDocument();
  });
});

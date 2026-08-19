import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { TablePageCard } from "@/components/ui/table-page-card";

describe("TablePageCard", () => {
  it("renders title and children", () => {
    render(
      <TablePageCard title="My Page">
        <div>table content</div>
      </TablePageCard>
    );
    expect(screen.getByText("My Page")).toBeInTheDocument();
    expect(screen.getByText("table content")).toBeInTheDocument();
  });

  it("renders controls when provided", () => {
    render(
      <TablePageCard title="My Page" controls={<button>Filter</button>}>
        <div>content</div>
      </TablePageCard>
    );
    expect(screen.getByRole("button", { name: "Filter" })).toBeInTheDocument();
  });

  it("shows error state but keeps children in DOM", () => {
    render(
      <TablePageCard title="My Page" error="Something went wrong">
        <div>visible content</div>
      </TablePageCard>
    );
    expect(screen.getByText("Something went wrong")).toBeInTheDocument();
    expect(screen.getByText("visible content")).toBeInTheDocument();
  });

  it("omits controls wrapper when controls is undefined", () => {
    render(
      <TablePageCard title="My Page">
        <div>content</div>
      </TablePageCard>
    );
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });
});

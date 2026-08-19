import { render, screen } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import { StatusBadge } from "@/components/ui/status-badge";
import { Badge } from "@/components/ui/badge";

describe("StatusBadge replaces Badge for active/inactive", () => {
  it("renders active tone with success style", () => {
    render(<StatusBadge status="active" label="Active" />);
    const badge = screen.getByText("Active");
    expect(badge.closest("span")).toHaveClass("bg-green-100");
    expect(badge.closest("span")).not.toHaveClass("bg-red-100");
  });

  it("renders inactive tone with error style", () => {
    render(<StatusBadge status="inactive" label="Inactive" />);
    const badge = screen.getByText("Inactive");
    expect(badge.closest("span")).toHaveClass("bg-red-100");
  });

  it("Badge default variant does not carry green style", () => {
    render(<Badge variant="default">Active</Badge>);
    const badge = screen.getByText("Active");
    expect(badge.className).not.toContain("bg-green-100");
  });
});

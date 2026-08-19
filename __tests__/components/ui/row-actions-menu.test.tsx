import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RowActionsMenu } from "@/components/ui/row-actions-menu";

describe("RowActionsMenu", () => {
  // ── Inline rendering ────────────────────────────────────────────────────

  it("renders all actions inline when count <= maxVisible (3)", () => {
    render(
      <RowActionsMenu
        actions={[
          { label: "View", onClick: vi.fn() },
          { label: "Edit", onClick: vi.fn() },
          { label: "Delete", onClick: vi.fn() },
        ]}
      />
    );
    // All three buttons visible without opening a dropdown
    expect(screen.getByRole("button", { name: /view/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /edit/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /delete/i })).toBeInTheDocument();
    // No "More" trigger
    expect(screen.queryByRole("button", { name: /more/i })).not.toBeInTheDocument();
  });

  it("calls onClick when an inline button is clicked", async () => {
    const user = userEvent.setup();
    const handleClick = vi.fn();
    render(<RowActionsMenu actions={[{ label: "View", onClick: handleClick }]} />);
    await user.click(screen.getByRole("button", { name: /view/i }));
    expect(handleClick).toHaveBeenCalledOnce();
  });

  // ── Overflow dropdown ────────────────────────────────────────────────────

  it("shows maxVisible-1 inline + More button when count > maxVisible", () => {
    render(
      <RowActionsMenu
        actions={[
          { label: "View", onClick: vi.fn() },
          { label: "Edit", onClick: vi.fn() },
          { label: "Delete", onClick: vi.fn() },
          { label: "Approve", onClick: vi.fn() },
        ]}
      />
    );
    // 2 inline (maxVisible-1 = 2)
    expect(screen.getByRole("button", { name: /view/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /edit/i })).toBeInTheDocument();
    // 3rd action is in More, not inline
    expect(screen.queryByRole("button", { name: /delete/i })).not.toBeInTheDocument();
    // More button present
    expect(screen.getByRole("button", { name: /more/i })).toBeInTheDocument();
  });

  it("shows overflow actions in the More dropdown", async () => {
    const user = userEvent.setup();
    render(
      <RowActionsMenu
        actions={[
          { label: "View", onClick: vi.fn() },
          { label: "Edit", onClick: vi.fn() },
          { label: "Delete", onClick: vi.fn() },
          { label: "Approve", onClick: vi.fn() },
        ]}
      />
    );
    await user.click(screen.getByRole("button", { name: /more/i }));
    expect(screen.getByRole("menuitem", { name: /delete/i })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /approve/i })).toBeInTheDocument();
  });

  it("calls onClick for an overflow action", async () => {
    const user = userEvent.setup();
    const handleDelete = vi.fn();
    render(
      <RowActionsMenu
        actions={[
          { label: "View", onClick: vi.fn() },
          { label: "Edit", onClick: vi.fn() },
          { label: "Delete", onClick: handleDelete },
          { label: "Approve", onClick: vi.fn() },
        ]}
      />
    );
    await user.click(screen.getByRole("button", { name: /more/i }));
    await user.click(screen.getByRole("menuitem", { name: /delete/i }));
    expect(handleDelete).toHaveBeenCalledOnce();
  });

  // ── Label inference ──────────────────────────────────────────────────────

  it("infers delete variant from 'Delete' label", () => {
    render(<RowActionsMenu actions={[{ label: "Delete", onClick: vi.fn() }]} />);
    const btn = screen.getByRole("button", { name: /delete/i });
    // FdhActionButton delete variant uses border-destructive
    expect(btn.className).toContain("border-destructive");
  });

  it("infers view variant from 'View' label", () => {
    render(<RowActionsMenu actions={[{ label: "View", onClick: vi.fn() }]} />);
    const btn = screen.getByRole("button", { name: /view/i });
    expect(btn.className).toContain("border-primary");
  });

  it("infers warning variant from 'Freeze' label", () => {
    render(<RowActionsMenu actions={[{ label: "Freeze", onClick: vi.fn() }]} />);
    const btn = screen.getByRole("button", { name: /freeze/i });
    expect(btn.className).toContain("border-fdh-orange");
  });

  it("uses explicit variant over label inference", () => {
    render(
      <RowActionsMenu
        actions={[{ label: "Do something", variant: "delete", onClick: vi.fn() }]}
      />
    );
    const btn = screen.getByRole("button", { name: /do something/i });
    expect(btn.className).toContain("border-destructive");
  });

  // ── hidden / disabled ────────────────────────────────────────────────────

  it("omits hidden actions from inline and dropdown", async () => {
    const user = userEvent.setup();
    render(
      <RowActionsMenu
        actions={[
          { label: "View", onClick: vi.fn() },
          { label: "Hidden", onClick: vi.fn(), hidden: true },
        ]}
      />
    );
    expect(screen.getByRole("button", { name: /view/i })).toBeInTheDocument();
    expect(screen.queryByText("Hidden")).not.toBeInTheDocument();
  });

  it("renders disabled overflow items as disabled DropdownMenuItem", async () => {
    const user = userEvent.setup();
    render(
      <RowActionsMenu
        actions={[
          { label: "View", onClick: vi.fn() },
          { label: "Edit", onClick: vi.fn() },
          { label: "Delete", onClick: vi.fn(), disabled: true },
          { label: "Approve", onClick: vi.fn() },
        ]}
      />
    );
    await user.click(screen.getByRole("button", { name: /more/i }));
    const item = screen.getByRole("menuitem", { name: /delete/i });
    expect(item).toBeInTheDocument();
    expect(item).toHaveAttribute("data-disabled");
  });
});

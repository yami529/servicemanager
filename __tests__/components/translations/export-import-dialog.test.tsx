import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ExportImportDialog } from "@/components/translations/export-import-dialog";
import * as XLSX from "xlsx-js-style";

vi.mock("xlsx-js-style", () => ({
  read: vi.fn(),
  utils: {
    sheet_to_json: vi.fn(),
  },
}));

const allKeys = {
  "common.actions.save": "Save",
  "common.actions.cancel": "Cancel",
};

const mockUpdateOverride = vi.fn().mockResolvedValue({});
const mockOnImportComplete = vi.fn();

const defaultProps = {
  locale: "pt",
  localeName: "Portuguese",
  missingCount: 42,
  allKeys,
  updateOverride: mockUpdateOverride,
  onImportComplete: mockOnImportComplete,
};

beforeEach(() => vi.clearAllMocks());

describe("ExportImportDialog", () => {
  it("renders an Export / Import trigger button", () => {
    render(<ExportImportDialog {...defaultProps} />);
    expect(screen.getByRole("button", { name: /export \/ import/i })).toBeInTheDocument();
  });

  it("opens dialog when trigger is clicked", async () => {
    const user = userEvent.setup();
    render(<ExportImportDialog {...defaultProps} />);
    await user.click(screen.getByRole("button", { name: /export \/ import/i }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("Export / Import Translations")).toBeInTheDocument();
  });

  it("shows Export tab by default with missing count and download button", async () => {
    const user = userEvent.setup();
    render(<ExportImportDialog {...defaultProps} />);
    await user.click(screen.getByRole("button", { name: /export \/ import/i }));
    expect(screen.getByText(/42.*keys are missing/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /download/i })).toBeInTheDocument();
  });

  it("shows the locale name on the export tab", async () => {
    const user = userEvent.setup();
    render(<ExportImportDialog {...defaultProps} />);
    await user.click(screen.getByRole("button", { name: /export \/ import/i }));
    expect(screen.getAllByText(/portuguese/i).length).toBeGreaterThan(0);
  });

  it("shows Import tab with file input when Import tab is selected", async () => {
    const user = userEvent.setup();
    render(<ExportImportDialog {...defaultProps} />);
    await user.click(screen.getByRole("button", { name: /export \/ import/i }));
    await user.click(screen.getByRole("tab", { name: /import/i }));
    expect(screen.getByRole("button", { name: /choose file/i })).toBeInTheDocument();
  });
});

describe("ExportImportDialog — import behaviour", () => {
  it("shows preview after file is selected and parsed", async () => {
    const user = userEvent.setup();
    vi.mocked(XLSX.read).mockReturnValue({
      SheetNames: ["Sheet1"],
      Sheets: { Sheet1: {} },
    } as any);
    vi.mocked(XLSX.utils.sheet_to_json).mockReturnValue([
      { key: "common.actions.save", English: "Save", pt: "Guardar" },
    ] as any);

    render(<ExportImportDialog {...defaultProps} />);
    await user.click(screen.getByRole("button", { name: /export \/ import/i }));
    await user.click(screen.getByRole("tab", { name: /import/i }));

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(["dummy"], "translations-pt.xlsx", {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() =>
      expect(screen.getByText(/will be updated/i)).toBeInTheDocument()
    );
  });

  it("Apply button calls updateOverride with correct arguments", async () => {
    const user = userEvent.setup();
    vi.mocked(XLSX.read).mockReturnValue({
      SheetNames: ["Sheet1"],
      Sheets: { Sheet1: {} },
    } as any);
    vi.mocked(XLSX.utils.sheet_to_json).mockReturnValue([
      { key: "common.actions.save", English: "Save", pt: "Guardar" },
    ] as any);

    render(<ExportImportDialog {...defaultProps} />);
    await user.click(screen.getByRole("button", { name: /export \/ import/i }));
    await user.click(screen.getByRole("tab", { name: /import/i }));

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(["dummy"], "translations-pt.xlsx", {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => expect(screen.getByText(/will be updated/i)).toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: /apply/i }));

    expect(mockUpdateOverride).toHaveBeenCalledWith({
      variables: { key: "common.actions.save", locale: "pt", value: "Guardar" },
    });
  });

  it("Apply button is disabled when toUpdate is empty", async () => {
    const user = userEvent.setup();
    vi.mocked(XLSX.read).mockReturnValue({
      SheetNames: ["Sheet1"],
      Sheets: { Sheet1: {} },
    } as any);
    vi.mocked(XLSX.utils.sheet_to_json).mockReturnValue([
      { key: "common.actions.save", English: "Save", pt: "" }, // empty value
    ] as any);

    render(<ExportImportDialog {...defaultProps} />);
    await user.click(screen.getByRole("button", { name: /export \/ import/i }));
    await user.click(screen.getByRole("tab", { name: /import/i }));

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(["dummy"], "translations-pt.xlsx", {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => expect(screen.getByRole("button", { name: /apply/i })).toBeDisabled());
  });
});

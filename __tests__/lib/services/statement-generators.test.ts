import { describe, it, expect } from "vitest";
import { generateStatementCSV } from "@/lib/services/csv/statement-generator";
import { generateStatementExcel } from "@/lib/services/excel/statement-generator";

const mockTransactions = [
  {
    date: "01/07/26",
    valueDate: "01/07/26",
    description: "Transfer in",
    credit: 50000,
    balance: 150000,
    reference: "FT242267F156",
  },
  {
    date: "02/07/26",
    valueDate: "02/07/26",
    description: "ATM Withdrawal",
    debit: 20000,
    balance: 130000,
    reference: "FT242268A123",
  },
];

const baseOptions = {
  accountNumber: "1520000114607",
  accountName: "John Doe",
  startDate: "2026-07-01",
  endDate: "2026-07-23",
  transactions: mockTransactions,
  openingBalance: 100000,
  closingBalance: 130000,
  currency: "MWK",
};

describe("generateStatementCSV", () => {
  it("returns a Buffer", async () => {
    const result = await generateStatementCSV(baseOptions);
    expect(result).toBeInstanceOf(Buffer);
  });

  it("contains header information", async () => {
    const result = await generateStatementCSV(baseOptions);
    const content = result.toString("utf-8");
    expect(content).toContain("FDH BANK - Account Statement");
    expect(content).toContain("1520000114607");
    expect(content).toContain("John Doe");
    expect(content).toContain("2026-07-01 to 2026-07-23");
    expect(content).toContain("MWK");
    expect(content).toContain("Opening Balance");
    expect(content).toContain("Closing Balance");
  });

  it("contains column headers", async () => {
    const result = await generateStatementCSV(baseOptions);
    const content = result.toString("utf-8");
    expect(content).toContain("Date,Value Date,Description,Debit,Credit,Balance,Reference");
  });

  it("contains transaction rows", async () => {
    const result = await generateStatementCSV(baseOptions);
    const content = result.toString("utf-8");
    expect(content).toContain("FT242267F156");
    expect(content).toContain("FT242268A123");
    expect(content).toContain("Transfer in");
    expect(content).toContain("ATM Withdrawal");
  });

  it("handles empty transactions", async () => {
    const result = await generateStatementCSV({
      ...baseOptions,
      transactions: [],
    });
    const content = result.toString("utf-8");
    expect(content).toContain("FDH BANK");
    expect(content).not.toContain("Transfer");
  });

  it("handles missing optional balance fields", async () => {
    const result = await generateStatementCSV({
      ...baseOptions,
      openingBalance: undefined,
      closingBalance: undefined,
    });
    const content = result.toString("utf-8");
    expect(content).not.toContain("Opening Balance");
    expect(content).not.toContain("Closing Balance");
  });

  it("escapes commas in description", async () => {
    const result = await generateStatementCSV({
      ...baseOptions,
      transactions: [
        {
          ...mockTransactions[0],
          description: "Payment, transfer, fee",
        },
      ],
    });
    const content = result.toString("utf-8");
    expect(content).toContain('"Payment, transfer, fee"');
  });
});

describe("generateStatementExcel", () => {
  it("returns a Buffer", async () => {
    const result = await generateStatementExcel(baseOptions);
    expect(result).toBeInstanceOf(Buffer);
  });

  it("produces a non-empty buffer", async () => {
    const result = await generateStatementExcel(baseOptions);
    expect(result.length).toBeGreaterThan(100);
  });

  it("handles empty transactions", async () => {
    const result = await generateStatementExcel({
      ...baseOptions,
      transactions: [],
    });
    expect(result).toBeInstanceOf(Buffer);
    expect(result.length).toBeGreaterThan(100);
  });
});

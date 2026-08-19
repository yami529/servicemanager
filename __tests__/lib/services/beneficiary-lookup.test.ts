// @vitest-environment node

import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    mobileUser: { findFirst: vi.fn() },
    biller: { findUnique: vi.fn() },
  },
}));

vi.mock("@/lib/services/core-banking", () => ({
  getActiveCoreService: vi.fn(),
}));

vi.mock("@/lib/services/billers/biller-service", () => ({
  billerService: { lookupAccount: vi.fn() },
}));

import { prisma } from "@/lib/db/prisma";
import { getActiveCoreService } from "@/lib/services/core-banking";
import { billerService } from "@/lib/services/billers/biller-service";
import {
  resolveBeneficiaryLookup,
  buildPhoneVariants,
} from "@/lib/services/beneficiary-lookup";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("resolveBeneficiaryLookup", () => {
  it("FDH_BANK: returns found with holderName when core service finds the account", async () => {
    const getFormattedDetails = vi.fn().mockResolvedValue({
      ok: true,
      data: { holderName: "John Banda" },
    });
    vi.mocked(getActiveCoreService).mockResolvedValue({ getFormattedDetails } as any);

    const result = await resolveBeneficiaryLookup({
      beneficiaryType: "FDH_BANK",
      accountNumber: "1120000123456",
    });

    expect(result).toEqual({ found: true, lookedUpName: "John Banda" });
    expect(getFormattedDetails).toHaveBeenCalledWith("1120000123456");
  });

  it("FDH_BANK: returns found:false with a message when core service reports not found", async () => {
    const getFormattedDetails = vi.fn().mockResolvedValue({
      ok: false,
      error: "Account not found",
    });
    vi.mocked(getActiveCoreService).mockResolvedValue({ getFormattedDetails } as any);

    const result = await resolveBeneficiaryLookup({
      beneficiaryType: "FDH_BANK",
      accountNumber: "0000000000000",
    });

    expect(result).toEqual({
      found: false,
      lookedUpName: null,
      message: "Account not found",
    });
  });

  it("FDH_WALLET: returns found with the holder's profile name via phone variants", async () => {
    (prisma.mobileUser.findFirst as any).mockResolvedValue({
      isActive: true,
      isBlocked: false,
      username: "jbanda",
      profile: { firstName: "Jane", lastName: "Banda" },
    });

    const result = await resolveBeneficiaryLookup({
      beneficiaryType: "FDH_WALLET",
      accountNumber: "0991234567",
    });

    expect(result).toEqual({ found: true, lookedUpName: "Jane Banda" });
    const whereArg = (prisma.mobileUser.findFirst as any).mock.calls[0][0];
    expect(whereArg.where.phoneNumber.in).toContain("0991234567");
    expect(whereArg.where.phoneNumber.in).toContain("265991234567");
  });

  it("FDH_WALLET: returns found:false when no matching active, unblocked user exists", async () => {
    (prisma.mobileUser.findFirst as any).mockResolvedValue(null);

    const result = await resolveBeneficiaryLookup({
      beneficiaryType: "FDH_WALLET",
      accountNumber: "0991234567",
    });

    expect(result?.found).toBe(false);
    expect(result?.lookedUpName).toBeNull();
  });

  it("EXTERNAL_BANK: returns null (no lookup available)", async () => {
    const result = await resolveBeneficiaryLookup({
      beneficiaryType: "EXTERNAL_BANK",
      accountNumber: "1234567",
    });
    expect(result).toBeNull();
  });

  it("EXTERNAL_WALLET: returns null (no lookup available)", async () => {
    const result = await resolveBeneficiaryLookup({
      beneficiaryType: "EXTERNAL_WALLET",
      accountNumber: "0991234567",
    });
    expect(result).toBeNull();
  });

  it("biller with a LOOKUP endpoint: calls billerService.lookupAccount and returns found", async () => {
    (prisma.biller.findUnique as any).mockResolvedValue({
      id: "biller-1",
      slug: "LWB_POSTPAID",
      endpoints: [{ id: "ep-1" }],
    });
    vi.mocked(billerService.lookupAccount).mockResolvedValue({
      ok: true,
      data: { customerName: "Jane Banda" },
    } as any);

    const result = await resolveBeneficiaryLookup({
      beneficiaryType: "LWB_POSTPAID",
      accountNumber: "1234567",
    });

    expect(result).toEqual({ found: true, lookedUpName: "Jane Banda" });
    expect(billerService.lookupAccount).toHaveBeenCalledWith(
      "LWB_POSTPAID",
      expect.objectContaining({ accountNumber: "1234567" })
    );
    // Verify the exact Prisma filter includes LOOKUP + isActive check
    const billerCallArg = (prisma.biller.findUnique as any).mock.calls[0][0];
    expect(billerCallArg).toEqual({
      where: { slug: "LWB_POSTPAID" },
      include: { endpoints: { where: { endpointType: "LOOKUP", isActive: true } } },
    });
  });

  it("biller with no LOOKUP endpoint: returns null without calling lookupAccount", async () => {
    (prisma.biller.findUnique as any).mockResolvedValue({
      id: "biller-2",
      slug: "REGISTER_GENERAL",
      endpoints: [],
    });

    const result = await resolveBeneficiaryLookup({
      beneficiaryType: "REGISTER_GENERAL",
      accountNumber: "12345",
    });

    expect(result).toBeNull();
    expect(billerService.lookupAccount).not.toHaveBeenCalled();
    // Verify the exact Prisma filter includes LOOKUP + isActive check
    const billerCallArg = (prisma.biller.findUnique as any).mock.calls[0][0];
    expect(billerCallArg).toEqual({
      where: { slug: "REGISTER_GENERAL" },
      include: { endpoints: { where: { endpointType: "LOOKUP", isActive: true } } },
    });
  });

  it("slug not found as a biller at all: returns null", async () => {
    (prisma.biller.findUnique as any).mockResolvedValue(null);

    const result = await resolveBeneficiaryLookup({
      beneficiaryType: "SELF",
      accountNumber: "12345",
    });

    expect(result).toBeNull();
  });
});

describe("buildPhoneVariants", () => {
  it("generates 0/265/+265 forms from a 0-prefixed number", () => {
    const variants = buildPhoneVariants("0991234567");
    expect(variants).toContain("0991234567");
    expect(variants).toContain("265991234567");
    expect(variants).toContain("+265991234567");
  });
});

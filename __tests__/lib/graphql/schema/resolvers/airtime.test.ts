import { describe, it, expect, vi, beforeEach } from "vitest";
import { airtimeResolvers } from "@/lib/graphql/schema/resolvers/airtime";

vi.mock("@/lib/services/workflow/workflow-executor", () => ({
  workflowExecutor: {
    handleAirtimeTransaction: vi.fn(),
  },
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    provider: {
      findUnique: vi.fn(),
    },
  },
}));

import { workflowExecutor } from "@/lib/services/workflow/workflow-executor";
import { prisma } from "@/lib/db/prisma";

const mockContext = {
  userId: 1,
  sessionId: "sess-1",
  auth: { context: "MOBILE_BANKING" },
} as any;

function makeInput(overrides: any = {}) {
  return {
    providerId: "provider-1",
    msisdn: "265888123456",
    amount: 100,
    sourceAccountNumber: "1000243961",
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("airtimeResolvers.Mutation.purchaseAirtime", () => {
  it("returns error when providerId is missing", async () => {
    const result = await airtimeResolvers.Mutation.purchaseAirtime(
      null,
      { input: makeInput({ providerId: null }) },
      mockContext
    );
    expect(result.success).toBe(false);
    expect(result.message).toMatch(/provider is required/i);
    expect(workflowExecutor.handleAirtimeTransaction).not.toHaveBeenCalled();
  });

  it("returns error when provider is not found or inactive", async () => {
    vi.mocked(prisma.provider.findUnique as any).mockResolvedValue(null);

    const result = await airtimeResolvers.Mutation.purchaseAirtime(
      null,
      { input: makeInput() },
      mockContext
    );

    expect(result.success).toBe(false);
    expect(result.message).toMatch(/provider not found or inactive/i);
    expect(workflowExecutor.handleAirtimeTransaction).not.toHaveBeenCalled();
  });

  it("returns error when provider does not support airtime", async () => {
    vi.mocked(prisma.provider.findUnique as any).mockResolvedValue({
      id: "provider-1",
      isActive: true,
      hasAirtimeApi: false,
    });

    const result = await airtimeResolvers.Mutation.purchaseAirtime(
      null,
      { input: makeInput() },
      mockContext
    );

    expect(result.success).toBe(false);
    expect(result.message).toMatch(/does not support airtime/i);
    expect(workflowExecutor.handleAirtimeTransaction).not.toHaveBeenCalled();
  });

  it("returns error when airtime endpoint is not configured", async () => {
    vi.mocked(prisma.provider.findUnique as any).mockResolvedValue({
      id: "provider-1",
      isActive: true,
      hasAirtimeApi: true,
      biller: null,
      postEndpointId: null,
    });

    const result = await airtimeResolvers.Mutation.purchaseAirtime(
      null,
      { input: makeInput() },
      mockContext
    );

    expect(result.success).toBe(false);
    expect(result.message).toMatch(/airtime endpoint not configured/i);
    expect(workflowExecutor.handleAirtimeTransaction).not.toHaveBeenCalled();
  });

  it("returns error when phone number does not match provider prefixes", async () => {
    vi.mocked(prisma.provider.findUnique as any).mockResolvedValue({
      id: "provider-1",
      isActive: true,
      hasAirtimeApi: true,
      prefixes: [{ prefix: "88", isActive: true }],
      biller: { id: "biller-1", slug: "AIRTEL_AIRTIME" },
      postEndpointId: "endpoint-1",
    });

    const result = await airtimeResolvers.Mutation.purchaseAirtime(
      null,
      { input: makeInput({ msisdn: "265999123456" }) },
      mockContext
    );

    expect(result.success).toBe(false);
    expect(result.message).toMatch(/does not match allowed prefixes/i);
    expect(workflowExecutor.handleAirtimeTransaction).not.toHaveBeenCalled();
  });

  it("executes airtime purchase with the configured biller slug", async () => {
    vi.mocked(prisma.provider.findUnique as any).mockResolvedValue({
      id: "provider-1",
      isActive: true,
      hasAirtimeApi: true,
      prefixes: [{ prefix: "88", isActive: true }],
      biller: { id: "biller-1", slug: "AIRTEL_AIRTIME" },
      postEndpointId: "endpoint-1",
    });

    vi.mocked(workflowExecutor.handleAirtimeTransaction).mockResolvedValue({
      success: true,
      output: {
        transactionId: "TX-1",
        externalReference: "EXT-1",
        billerTransaction: { id: "bt-1" },
      },
      shouldProceed: true,
    } as any);

    const result = await airtimeResolvers.Mutation.purchaseAirtime(
      null,
      { input: makeInput() },
      mockContext
    );

    expect(result.success).toBe(true);
    expect(result.transactionId).toBe("TX-1");
    expect(result.reference).toBe("EXT-1");

    expect(workflowExecutor.handleAirtimeTransaction).toHaveBeenCalledWith(
      "provider-1",
      "AIRTEL_AIRTIME",
      "endpoint-1",
      expect.objectContaining({
        amount: "100",
        debitAccount: "1000243961",
        phoneNumber: "265888123456",
        bundleId: undefined,
      }),
      expect.objectContaining({
        userId: "1",
        source: "MOBILE_BANKING",
      })
    );
  });

  it("passes bundleId when provided", async () => {
    vi.mocked(prisma.provider.findUnique as any).mockResolvedValue({
      id: "provider-1",
      isActive: true,
      hasAirtimeApi: true,
      prefixes: [{ prefix: "88", isActive: true }],
      biller: { id: "biller-1", slug: "TNM_AIRTIME" },
      postEndpointId: "endpoint-1",
    });

    vi.mocked(workflowExecutor.handleAirtimeTransaction).mockResolvedValue({
      success: true,
      output: {
        transactionId: "TX-2",
        billerTransaction: { id: "bt-2" },
      },
      shouldProceed: true,
    } as any);

    await airtimeResolvers.Mutation.purchaseAirtime(
      null,
      { input: makeInput({ bundleId: "BUNDLE-1" }) },
      mockContext
    );

    expect(workflowExecutor.handleAirtimeTransaction).toHaveBeenCalledWith(
      "provider-1",
      "TNM_AIRTIME",
      "endpoint-1",
      expect.objectContaining({ bundleId: "BUNDLE-1" }),
      expect.anything()
    );
  });
});

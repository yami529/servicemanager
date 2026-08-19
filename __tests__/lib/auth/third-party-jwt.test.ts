// @vitest-environment node

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  generateThirdPartyToken,
  verifyThirdPartyToken,
  revokeThirdPartyTokenById,
  suspendThirdPartyToken,
  reactivateThirdPartyToken,
  updateThirdPartyTokenPermissions,
} from "@/lib/auth/third-party-jwt";
import { prisma } from "@/lib/db/prisma";
import { ApiKeyStatus } from "@prisma/client";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    thirdPartyClient: {
      findUnique: vi.fn(),
    },
    thirdPartyApiKey: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
  },
}));

describe("generateThirdPartyToken", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("throws when client not found", async () => {
    vi.mocked(prisma.thirdPartyClient.findUnique).mockResolvedValue(null as any);

    await expect(
      generateThirdPartyToken({ clientId: "unknown", name: "Test" })
    ).rejects.toThrow("Client not found or inactive");
  });

  it("throws when client is inactive", async () => {
    vi.mocked(prisma.thirdPartyClient.findUnique).mockResolvedValue({
      id: "client-1",
      name: "Test Client",
      isActive: false,
      allowedIps: [],
      rateLimitPerMinute: 60,
      rateLimitPerHour: 1000,
    } as any);

    await expect(
      generateThirdPartyToken({ clientId: "client-1", name: "Test" })
    ).rejects.toThrow("Client not found or inactive");
  });

  it("generates a token with default permissions", async () => {
    vi.mocked(prisma.thirdPartyClient.findUnique).mockResolvedValue({
      id: "client-1",
      name: "Test Client",
      isActive: true,
      allowedIps: [],
      rateLimitPerMinute: 60,
      rateLimitPerHour: 1000,
    } as any);

    vi.mocked(prisma.thirdPartyApiKey.create).mockResolvedValue({
      id: "key-1",
    } as any);

    const result = await generateThirdPartyToken({
      clientId: "client-1",
      name: "Production Key",
    });

    expect(result.token).toBeDefined();
    expect(result.token).toContain("eyJ"); // JWT prefix
    expect(result.tokenId).toBe("key-1");
    expect(result.expiresAt).toBeInstanceOf(Date);

    expect(prisma.thirdPartyApiKey.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          clientId: "client-1",
          name: "Production Key",
          status: ApiKeyStatus.ACTIVE,
          permissions: [
            { key: "registrations:read", requiresApproval: false },
            { key: "registrations:create", requiresApproval: false },
          ],
        }),
      })
    );
  });

  it("generates a token with custom permissions", async () => {
    vi.mocked(prisma.thirdPartyClient.findUnique).mockResolvedValue({
      id: "client-1",
      name: "Test Client",
      isActive: true,
      allowedIps: ["192.168.1.0/24"],
      rateLimitPerMinute: 120,
      rateLimitPerHour: 5000,
    } as any);

    vi.mocked(prisma.thirdPartyApiKey.create).mockResolvedValue({
      id: "key-2",
    } as any);

    const customPerms = [
      { key: "users:create", requiresApproval: true },
      { key: "users:delete", requiresApproval: false },
    ];

    const result = await generateThirdPartyToken({
      clientId: "client-1",
      name: "Custom Key",
      description: "For user management",
      expiresIn: "30d",
      permissions: customPerms,
      createdBy: 42,
    });

    expect(result.token).toBeDefined();
    expect(prisma.thirdPartyApiKey.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          name: "Custom Key",
          description: "For user management",
          permissions: customPerms,
          createdBy: 42,
        }),
      })
    );
  });
});

describe("verifyThirdPartyToken", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns null for invalid token format", async () => {
    const result = await verifyThirdPartyToken("not-a-valid-jwt", "127.0.0.1");
    expect(result).toBeNull();
  });

  it("returns null when token JTI not found in DB", async () => {
    // Generate a valid token first
    vi.mocked(prisma.thirdPartyClient.findUnique).mockResolvedValue({
      id: "client-1",
      name: "Test Client",
      isActive: true,
      allowedIps: [],
      rateLimitPerMinute: 60,
      rateLimitPerHour: 1000,
    } as any);

    vi.mocked(prisma.thirdPartyApiKey.create).mockResolvedValue({
      id: "key-1",
    } as any);

    const { token } = await generateThirdPartyToken({
      clientId: "client-1",
      name: "Test",
    });

    // Now mock DB to not find it
    vi.mocked(prisma.thirdPartyApiKey.findFirst).mockResolvedValue(null as any);

    const result = await verifyThirdPartyToken(token, "127.0.0.1");
    expect(result).toBeNull();
  });

  it("returns null when token is revoked", async () => {
    vi.mocked(prisma.thirdPartyClient.findUnique).mockResolvedValue({
      id: "client-1",
      name: "Test Client",
      isActive: true,
      allowedIps: [],
      rateLimitPerMinute: 60,
      rateLimitPerHour: 1000,
    } as any);

    vi.mocked(prisma.thirdPartyApiKey.create).mockResolvedValue({
      id: "key-1",
    } as any);

    const { token } = await generateThirdPartyToken({
      clientId: "client-1",
      name: "Test",
    });

    vi.mocked(prisma.thirdPartyApiKey.findFirst).mockResolvedValue({
      id: "key-1",
      keyHash: "some-jti",
      status: ApiKeyStatus.REVOKED,
      permissions: [{ key: "users:read", requiresApproval: false }],
      expiresAt: new Date("2027-01-01"),
      client: { id: "client-1", isActive: true, allowedIps: [] },
    } as any);

    const result = await verifyThirdPartyToken(token, "127.0.0.1");
    expect(result).toBeNull();
  });

  it("returns null when token is suspended", async () => {
    vi.mocked(prisma.thirdPartyClient.findUnique).mockResolvedValue({
      id: "client-1",
      name: "Test Client",
      isActive: true,
      allowedIps: [],
      rateLimitPerMinute: 60,
      rateLimitPerHour: 1000,
    } as any);

    vi.mocked(prisma.thirdPartyApiKey.create).mockResolvedValue({
      id: "key-1",
    } as any);

    const { token } = await generateThirdPartyToken({
      clientId: "client-1",
      name: "Test",
    });

    vi.mocked(prisma.thirdPartyApiKey.findFirst).mockResolvedValue({
      id: "key-1",
      keyHash: "some-jti",
      status: ApiKeyStatus.SUSPENDED,
      permissions: [{ key: "users:read", requiresApproval: false }],
      expiresAt: new Date("2027-01-01"),
      client: { id: "client-1", isActive: true, allowedIps: [] },
    } as any);

    const result = await verifyThirdPartyToken(token, "127.0.0.1");
    expect(result).toBeNull();
  });

  it("returns null when token is expired", async () => {
    vi.mocked(prisma.thirdPartyClient.findUnique).mockResolvedValue({
      id: "client-1",
      name: "Test Client",
      isActive: true,
      allowedIps: [],
      rateLimitPerMinute: 60,
      rateLimitPerHour: 1000,
    } as any);

    vi.mocked(prisma.thirdPartyApiKey.create).mockResolvedValue({
      id: "key-1",
    } as any);

    const { token } = await generateThirdPartyToken({
      clientId: "client-1",
      name: "Test",
      expiresIn: "1h",
    });

    vi.mocked(prisma.thirdPartyApiKey.findFirst).mockResolvedValue({
      id: "key-1",
      keyHash: "some-jti",
      status: ApiKeyStatus.ACTIVE,
      permissions: [{ key: "users:read", requiresApproval: false }],
      expiresAt: new Date("2000-01-01T00:00:00Z"), // Already expired
      client: { id: "client-1", isActive: true, allowedIps: [] },
    } as any);

    const result = await verifyThirdPartyToken(token, "127.0.0.1");
    expect(result).toBeNull();
  });

  it("returns null when IP is not in whitelist", async () => {
    vi.mocked(prisma.thirdPartyClient.findUnique).mockResolvedValue({
      id: "client-1",
      name: "Test Client",
      isActive: true,
      allowedIps: ["10.0.0.0/8"],
      rateLimitPerMinute: 60,
      rateLimitPerHour: 1000,
    } as any);

    vi.mocked(prisma.thirdPartyApiKey.create).mockResolvedValue({
      id: "key-1",
    } as any);

    const { token } = await generateThirdPartyToken({
      clientId: "client-1",
      name: "Test",
    });

    vi.mocked(prisma.thirdPartyApiKey.findFirst).mockResolvedValue({
      id: "key-1",
      keyHash: "some-jti",
      status: ApiKeyStatus.ACTIVE,
      permissions: [{ key: "users:read", requiresApproval: false }],
      expiresAt: new Date("2027-01-01"),
      client: { id: "client-1", isActive: true, allowedIps: ["10.0.0.0/8"] },
    } as any);

    const result = await verifyThirdPartyToken(token, "192.168.1.1");
    expect(result).toBeNull();
  });

  it("returns payload when IP matches exact whitelist", async () => {
    vi.mocked(prisma.thirdPartyClient.findUnique).mockResolvedValue({
      id: "client-1",
      name: "Test Client",
      isActive: true,
      allowedIps: ["192.168.1.1"],
      rateLimitPerMinute: 60,
      rateLimitPerHour: 1000,
    } as any);

    vi.mocked(prisma.thirdPartyApiKey.create).mockResolvedValue({
      id: "key-1",
    } as any);

    const { token } = await generateThirdPartyToken({
      clientId: "client-1",
      name: "Test",
    });

    vi.mocked(prisma.thirdPartyApiKey.findFirst).mockResolvedValue({
      id: "key-1",
      keyHash: "some-jti",
      status: ApiKeyStatus.ACTIVE,
      permissions: [{ key: "users:read", requiresApproval: false }],
      expiresAt: new Date("2027-01-01"),
      client: { id: "client-1", isActive: true, allowedIps: ["192.168.1.1"] },
    } as any);

    vi.mocked(prisma.thirdPartyApiKey.update).mockResolvedValue({} as any);

    const result = await verifyThirdPartyToken(token, "192.168.1.1");
    expect(result).not.toBeNull();
    expect(result!.clientId).toBe("client-1");
    expect(result!.clientName).toBe("Test Client");
  });

  it("returns payload when IP matches CIDR range", async () => {
    vi.mocked(prisma.thirdPartyClient.findUnique).mockResolvedValue({
      id: "client-1",
      name: "Test Client",
      isActive: true,
      allowedIps: ["192.168.1.0/24"],
      rateLimitPerMinute: 60,
      rateLimitPerHour: 1000,
    } as any);

    vi.mocked(prisma.thirdPartyApiKey.create).mockResolvedValue({
      id: "key-1",
    } as any);

    const { token } = await generateThirdPartyToken({
      clientId: "client-1",
      name: "Test",
    });

    vi.mocked(prisma.thirdPartyApiKey.findFirst).mockResolvedValue({
      id: "key-1",
      keyHash: "some-jti",
      status: ApiKeyStatus.ACTIVE,
      permissions: [{ key: "users:read", requiresApproval: false }],
      expiresAt: new Date("2027-01-01"),
      client: { id: "client-1", isActive: true, allowedIps: ["192.168.1.0/24"] },
    } as any);

    vi.mocked(prisma.thirdPartyApiKey.update).mockResolvedValue({} as any);

    const result = await verifyThirdPartyToken(token, "192.168.1.100");
    expect(result).not.toBeNull();
    expect(result!.clientId).toBe("client-1");
  });

  it("uses DB permissions over JWT payload permissions", async () => {
    vi.mocked(prisma.thirdPartyClient.findUnique).mockResolvedValue({
      id: "client-1",
      name: "Test Client",
      isActive: true,
      allowedIps: [],
      rateLimitPerMinute: 60,
      rateLimitPerHour: 1000,
    } as any);

    vi.mocked(prisma.thirdPartyApiKey.create).mockResolvedValue({
      id: "key-1",
    } as any);

    const { token } = await generateThirdPartyToken({
      clientId: "client-1",
      name: "Test",
      permissions: [{ key: "users:read", requiresApproval: false }],
    });

    // DB has different permissions
    const dbPermissions = [{ key: "forex:read", requiresApproval: false }];

    vi.mocked(prisma.thirdPartyApiKey.findFirst).mockResolvedValue({
      id: "key-1",
      keyHash: "some-jti",
      status: ApiKeyStatus.ACTIVE,
      permissions: dbPermissions,
      expiresAt: new Date("2027-01-01"),
      client: { id: "client-1", isActive: true, allowedIps: [] },
    } as any);

    vi.mocked(prisma.thirdPartyApiKey.update).mockResolvedValue({} as any);

    const result = await verifyThirdPartyToken(token, "127.0.0.1");
    expect(result).not.toBeNull();
    expect(result!.permissions).toEqual(dbPermissions);
  });

  it("updates lastUsedAt and usageCount on successful verification", async () => {
    vi.mocked(prisma.thirdPartyClient.findUnique).mockResolvedValue({
      id: "client-1",
      name: "Test Client",
      isActive: true,
      allowedIps: [],
      rateLimitPerMinute: 60,
      rateLimitPerHour: 1000,
    } as any);

    vi.mocked(prisma.thirdPartyApiKey.create).mockResolvedValue({
      id: "key-1",
    } as any);

    const { token } = await generateThirdPartyToken({
      clientId: "client-1",
      name: "Test",
    });

    vi.mocked(prisma.thirdPartyApiKey.findFirst).mockResolvedValue({
      id: "key-1",
      keyHash: "some-jti",
      status: ApiKeyStatus.ACTIVE,
      permissions: [{ key: "users:read", requiresApproval: false }],
      expiresAt: new Date("2027-01-01"),
      client: { id: "client-1", isActive: true, allowedIps: [] },
    } as any);

    vi.mocked(prisma.thirdPartyApiKey.update).mockResolvedValue({} as any);

    await verifyThirdPartyToken(token, "127.0.0.1");

    // Wait a tick for the fire-and-forget update
    await new Promise((r) => setTimeout(r, 10));

    expect(prisma.thirdPartyApiKey.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "key-1" },
        data: expect.objectContaining({
          usageCount: { increment: 1 },
        }),
      })
    );
  });
});

describe("token lifecycle operations", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("revokeThirdPartyTokenById sets status to REVOKED", async () => {
    vi.mocked(prisma.thirdPartyApiKey.update).mockResolvedValue({} as any);

    await revokeThirdPartyTokenById("key-1", 42);

    expect(prisma.thirdPartyApiKey.update).toHaveBeenCalledWith({
      where: { id: "key-1" },
      data: {
        status: ApiKeyStatus.REVOKED,
        revokedAt: expect.any(Date),
        revokedBy: 42,
      },
    });
  });

  it("suspendThirdPartyToken sets status to SUSPENDED", async () => {
    vi.mocked(prisma.thirdPartyApiKey.update).mockResolvedValue({} as any);

    await suspendThirdPartyToken("key-1");

    expect(prisma.thirdPartyApiKey.update).toHaveBeenCalledWith({
      where: { id: "key-1" },
      data: { status: ApiKeyStatus.SUSPENDED },
    });
  });

  it("reactivateThirdPartyToken sets status to ACTIVE", async () => {
    vi.mocked(prisma.thirdPartyApiKey.update).mockResolvedValue({} as any);

    await reactivateThirdPartyToken("key-1");

    expect(prisma.thirdPartyApiKey.update).toHaveBeenCalledWith({
      where: { id: "key-1" },
      data: { status: ApiKeyStatus.ACTIVE },
    });
  });

  it("updateThirdPartyTokenPermissions updates permissions", async () => {
    vi.mocked(prisma.thirdPartyApiKey.update).mockResolvedValue({} as any);

    const newPerms = [
      { key: "users:create", requiresApproval: true },
      { key: "forex:read", requiresApproval: false },
    ];

    await updateThirdPartyTokenPermissions("key-1", newPerms);

    expect(prisma.thirdPartyApiKey.update).toHaveBeenCalledWith({
      where: { id: "key-1" },
      data: { permissions: newPerms },
    });
  });
});

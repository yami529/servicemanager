import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    deviceSession: {
      findUnique: vi.fn(),
      update: vi.fn().mockResolvedValue({}),
    },
    adminWebUser: {
      findUnique: vi.fn(),
    },
  },
}));

vi.mock("@/lib/auth/jwt", () => ({
  extractTokenFromHeader: vi.fn((header) =>
    header?.replace("Bearer ", "")
  ),
  verifyToken: vi.fn((token) => {
    if (token === "valid-mobile-token") {
      return {
        userId: 1,
        deviceId: "device-1",
        sessionId: "session-1",
        context: "MOBILE_BANKING",
      };
    }
    return null;
  }),
}));

vi.mock("@/lib/graphql/dataloaders", () => ({
  createDataLoaders: vi.fn(() => ({})),
}));

vi.mock("@/lib/db/rls", () => ({
  setRLSContext: vi.fn(),
}));

import { prisma } from "@/lib/db/prisma";
import { createGraphQLContext } from "@/lib/graphql/context";

const baseSession = {
  id: 1,
  tokenHash: "mock-hash",
  sessionId: "session-1",
  deviceId: "device-1",
  mobileUserId: 1,
  isActive: true,
  lastActivityAt: new Date(Date.now() - 1000), // 1 second ago
  mobileUser: {
    id: 1,
    isActive: true,
    isBlocked: false,
    isDeregistered: false,
  },
};

function makeRequest(token?: string): any {
  return {
    headers: {
      get: (name: string) => {
        if (name.toLowerCase() === "authorization" && token) {
          return `Bearer ${token}`;
        }
        return undefined;
      },
    },
    socket: { remoteAddress: "127.0.0.1" },
  };
}

beforeEach(() => vi.clearAllMocks());

describe("createGraphQLContext — deregistered session rejection", () => {
  it("returns unauthenticated context when mobileUser is deregistered", async () => {
    (prisma.deviceSession.findUnique as any).mockResolvedValue({
      ...baseSession,
      mobileUser: {
        ...baseSession.mobileUser,
        isDeregistered: true,
      },
    });

    const context = await createGraphQLContext({
      req: makeRequest("valid-mobile-token"),
    });

    expect(context.userId).toBeUndefined();
    expect(context.mobileUser).toBeUndefined();
    expect(context.loaders).toBeDefined();
  });

  it("returns authenticated context when mobileUser is active and not deregistered", async () => {
    (prisma.deviceSession.findUnique as any).mockResolvedValue(baseSession);

    const context = await createGraphQLContext({
      req: makeRequest("valid-mobile-token"),
    });

    expect(context.userId).toBe(1);
    expect(context.mobileUser).toEqual(baseSession.mobileUser);
    expect(context.deviceId).toBe("device-1");
  });

  it("returns unauthenticated context when mobileUser is blocked (existing behavior)", async () => {
    (prisma.deviceSession.findUnique as any).mockResolvedValue({
      ...baseSession,
      mobileUser: {
        ...baseSession.mobileUser,
        isBlocked: true,
      },
    });

    const context = await createGraphQLContext({
      req: makeRequest("valid-mobile-token"),
    });

    expect(context.userId).toBeUndefined();
    expect(context.mobileUser).toBeUndefined();
  });

  it("returns unauthenticated context when mobileUser is inactive (existing behavior)", async () => {
    (prisma.deviceSession.findUnique as any).mockResolvedValue({
      ...baseSession,
      mobileUser: {
        ...baseSession.mobileUser,
        isActive: false,
      },
    });

    const context = await createGraphQLContext({
      req: makeRequest("valid-mobile-token"),
    });

    expect(context.userId).toBeUndefined();
    expect(context.mobileUser).toBeUndefined();
  });
});

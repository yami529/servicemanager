import { AuditStatus, AuditUserType } from '@/types/enums';
import crypto from "crypto";
import { AdminWebUser, MobileUser } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { extractTokenFromHeader, verifyToken, type JWTPayload } from "@/lib/auth/jwt";
import { createDataLoaders, type GraphQLDataLoaders } from "./dataloaders";
import { setRLSContext } from "@/lib/db/rls";

const INACTIVITY_TIMEOUT_MS = 5.5 * 60 * 1000; // 5.5 minutes
const ADMIN_CACHE_TTL_MS = 30_000;
const adminUserCache = new Map<string, { adminUser: AdminWebUser; expiresAt: number }>();

export interface GraphQLContext {
  userId?: number;
  deviceId?: string;
  sessionId?: string;
  token?: string;
  auth?: JWTPayload;
  adminId?: number;
  adminUserId?: number; // Add this for ACL checks
  adminUser?: AdminWebUser;
  mobileUser?: MobileUser;
  user?: MobileUser | AdminWebUser;
  clientIp?: string;
  requestId?: string;
  loaders: GraphQLDataLoaders;
  /**
   * True when the request was authenticated via X-Device-ID for a pending
   * (inactive) device awaiting approval. Such connections may only subscribe
   * to deviceApprovalStatus.
   */
  isPendingDeviceAuth?: boolean;
  /** Reason the session was revoked, if applicable. */
  revokedReason?: string;
}

export async function createGraphQLContext({
  req,
}: any): Promise<GraphQLContext> {
  const getHeader = (name: string): string | undefined => {
    const headers = req?.headers;
    if (!headers) return undefined;

    // Fetch API Headers instance (GraphQL Yoga)
    if (typeof headers.get === "function") {
      return headers.get(name) ?? undefined;
    }

    // Node/Next style object
    return headers[name] ?? headers[name.toLowerCase()] ?? undefined;
  };

  const authHeader = getHeader("authorization");

  // Extract client IP for rate limiting and security logging
  const clientIp =
    getHeader("x-forwarded-for")?.split(",")[0].trim() ||
    getHeader("x-real-ip") ||
    req?.socket?.remoteAddress ||
    "unknown";

  // Propagate request correlation ID from middleware/header if present.
  const requestId =
    getHeader("x-request-id") ||
    getHeader("x-correlation-id") ||
    crypto.randomUUID();

  const cookieHeader: string | undefined = getHeader("cookie");
  const adminTokenFromCookies: string | undefined =
    typeof req?.cookies?.get === "function"
      ? req.cookies.get("admin_token")?.value
      : undefined;
  const adminTokenFromHeader: string | undefined = cookieHeader
    ?.split(";")
    .map((c: string) => c.trim())
    .find((c: string) => c.startsWith("admin_token="))
    ?.split("=")[1];
  const adminToken = adminTokenFromCookies || adminTokenFromHeader;

  const tokenFromHeader = extractTokenFromHeader(authHeader);
  const token = adminToken || tokenFromHeader;

  const deviceSession = (prisma as any).deviceSession;
  const loaders = createDataLoaders();

  // No token = unauthenticated context
  if (!token) {
    const deviceIdFromHeader = getHeader("x-device-id");
    return { clientIp, requestId, loaders, deviceId: deviceIdFromHeader };
  }

  try {
    // 1. Verify JWT signature and decode
    const decoded = verifyToken(token) as any;

    if (!decoded) {
      return { clientIp, requestId, loaders };
    }

    // Admin tokens are validated purely by JWT signature (cookie-based sessions)
    if (decoded.context === AuditUserType.ADMIN || decoded.context === "ADMIN_WEB") {
      const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
      const now = Date.now();

      const cached = adminUserCache.get(tokenHash);
      let adminUser: AdminWebUser | null = null;

      if (cached && cached.expiresAt > now) {
        adminUser = cached.adminUser;
      } else {
        adminUser = await prisma.adminWebUser.findUnique({
          where: { id: decoded.userId },
        });
        if (adminUser && adminUser.isActive) {
          if (adminUserCache.size > 500) {
            const firstKey = adminUserCache.keys().next().value;
            if (firstKey) adminUserCache.delete(firstKey);
          }
          adminUserCache.set(tokenHash, { adminUser, expiresAt: now + ADMIN_CACHE_TTL_MS });
        }
      }

      if (!adminUser || !adminUser.isActive) {
        return { clientIp, requestId, loaders };
      }

      // Set RLS context for this admin user
      await setRLSContext(adminUser.id, adminUser.roleId);

      return {
        token,
        auth: decoded,
        adminUser,
        adminUserId: adminUser.id, // Add this for ACL checks
        adminId: adminUser.id,
        user: adminUser,
        clientIp,
        loaders,
      };
    }

    // 2. Hash token and lookup session
    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");

    const session = await deviceSession.findUnique({
      where: { tokenHash },
      include: { mobileUser: true },
    });

    if (!session || !session.isActive) {
      return {
        clientIp,
        requestId,
        loaders,
        revokedReason: session?.revokedReason ?? undefined,
      };
    }

    if (session.sessionId && session.sessionId !== decoded.sessionId) {
      return { clientIp, requestId, loaders, revokedReason: session?.revokedReason ?? undefined };
    }

    if (session.deviceId && session.deviceId !== decoded.deviceId) {
      return { clientIp, requestId, loaders, revokedReason: session?.revokedReason ?? undefined };
    }

    if (session.mobileUserId && session.mobileUserId !== decoded.userId) {
      return { clientIp, requestId, loaders, revokedReason: session?.revokedReason ?? undefined };
    }

    // 4. Check user is active, not blocked, and not deregistered
    if (!session.mobileUser.isActive || session.mobileUser.isBlocked || session.mobileUser.isDeregistered) {
      return { clientIp, requestId, loaders, revokedReason: session?.revokedReason ?? undefined };
    }

    // 5. Check inactivity timeout (5.5 minutes)
    const now = new Date();
    const inactiveMs = now.getTime() - session.lastActivityAt.getTime();

    if (inactiveMs > INACTIVITY_TIMEOUT_MS) {

      // Auto-revoke inactive session
      await deviceSession.update({
        where: { id: session.id },
        data: {
          isActive: false,
          revokedAt: now,
          revokedReason: "Session expired due to inactivity",
        },
      });

      return { clientIp, requestId, loaders };
    }

    // 6. Update last activity (async, don't block request)
    deviceSession
      .update({
        where: { id: session.id },
        data: { lastActivityAt: now },
      })
      .catch((err: unknown) => {
        console.error("Failed to update lastActivityAt:", err);
      });

    // 7. Return authenticated context
    return {
      userId: decoded.userId,
      deviceId: decoded.deviceId,
      sessionId: decoded.sessionId,
      token,
      auth: decoded,
      mobileUser: session.mobileUser,
      user: session.mobileUser,
      clientIp,
      loaders,
    };
  } catch (err: any) {
    console.error("Auth validation error:", err.message);
    const loaders = createDataLoaders();
    return { clientIp, requestId, loaders };
  }
}

import { NextRequest, NextResponse } from "next/server";
import { getUserFromAuthHeader, JWTPayload, verifyToken } from "./jwt";
import { prisma } from "@/lib/db/prisma";

/**
 * Extract token from request (header or cookie)
 */
export function extractToken(request: NextRequest): string | null {
  // Try Authorization header first
  const authHeader = request.headers.get("authorization");
  if (authHeader) {
    const parts = authHeader.split(" ");
    if (parts.length === 2 && parts[0] === "Bearer") {
      return parts[1];
    }
  }

  // Fall back to cookie
  return request.cookies.get("admin_token")?.value || null;
}

/**
 * Middleware to require authentication
 * Usage in API routes:
 * 
 * export async function GET(request: NextRequest) {
 *   const user = await requireAuth(request);
 *   if (!user) {
 *     return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
 *   }
 *   // User is authenticated, proceed with request
 * }
 */
export async function requireAuth(
  request: NextRequest
): Promise<JWTPayload | null> {
  const token = extractToken(request);
  if (!token) return null;
  return verifyToken(token);
}

/**
 * Check if user has specific context
 */
export function requireContext(
  user: JWTPayload | null,
  allowedContexts: string[]
): boolean {
  if (!user) return false;
  return allowedContexts.includes(user.context);
}

/**
 * Higher-order function to protect API routes
 * 
 * Usage:
 * export const GET = withAuth(async (request, user) => {
 *   // user is guaranteed to be authenticated
 *   return NextResponse.json({ userId: user.userId });
 * });
 */
export function withAuth(
  handler: (
    request: NextRequest,
    user: JWTPayload,
    ...args: any[]
  ) => Promise<NextResponse> | NextResponse
) {
  return async (request: NextRequest, ...args: any[]) => {
    const user = await requireAuth(request);

    if (!user) {
      return NextResponse.json(
        { error: "Unauthorized", message: "Valid JWT token required" },
        { status: 401 }
      );
    }

    if (user.passwordExpired === true) {
      return NextResponse.json(
        { error: "Password expired. Please change your password at /force-change-password." },
        { status: 401 }
      );
    }

    // Validate mobile user status for mobile contexts
    const mobileContexts = ["MOBILE_BANKING", "WALLET", "MERCHANT"];
    if (mobileContexts.includes(user.context)) {
      const dbUser = await prisma.mobileUser.findUnique({
        where: { id: user.userId },
        select: { isDeregistered: true, isBlocked: true, isActive: true },
      });

      if (dbUser) {
        if (dbUser.isDeregistered) {
          return NextResponse.json(
            {
              success: false,
              error: "Account deregistered",
              message: "This account has been deregistered. Please re-register to continue.",
            },
            { status: 403 }
          );
        }

        if (dbUser.isBlocked) {
          return NextResponse.json(
            {
              success: false,
              error: "Account blocked",
              message: "This account has been blocked. Please contact support for assistance.",
            },
            { status: 403 }
          );
        }

        if (!dbUser.isActive) {
          return NextResponse.json(
            { error: "Account inactive", message: "This account is no longer active." },
            { status: 401 }
          );
        }
      }
    }

    return handler(request, user, ...args);
  };
}

/**
 * Higher-order function to protect API routes with context check
 * 
 * Usage:
 * export const GET = withContextAuth(['MOBILE_BANKING', 'WALLET'], async (request, user) => {
 *   // user is guaranteed to be authenticated and have correct context
 *   return NextResponse.json({ userId: user.userId });
 * });
 */
export function withContextAuth(
  allowedContexts: string[],
  handler: (
    request: NextRequest,
    user: JWTPayload
  ) => Promise<NextResponse> | NextResponse
) {
  return withAuth(async (request: NextRequest, user: JWTPayload) => {
    if (!requireContext(user, allowedContexts)) {
      return NextResponse.json(
        {
          error: "Forbidden",
          message: `Access denied. Required contexts: ${allowedContexts.join(", ")}`,
        },
        { status: 403 }
      );
    }

    return handler(request, user);
  });
}

import { NextRequest, NextResponse } from "next/server";
import { decodeJwt } from "jose";
import { verifyThirdPartyToken } from "@/lib/auth/third-party-jwt";
import { prisma } from "@/lib/db/prisma";
import { ThirdPartyPermission, findPermission } from "@/lib/third-party/permissions";

interface VerificationResult {
  authorized: boolean;
  response?: NextResponse;
  clientId?: string;
  payload?: any;
  matchedPermission?: ThirdPartyPermission;
}

/**
 * Verify third-party API request with JWT token
 */
export async function verifyThirdPartyRequest(
  request: NextRequest,
  requiredPermissions: string[] = []
): Promise<VerificationResult> {
  const startTime = Date.now();

  // Extract token from header
  const authHeader = request.headers.get("authorization");
  if (!authHeader || !/^Bearer /i.test(authHeader)) {
    return {
      authorized: false,
      response: NextResponse.json(
        {
          success: false,
          error: "Missing or invalid authorization header",
          message: "Please provide a valid Bearer token",
        },
        { status: 401 }
      ),
    };
  }

  const token = authHeader.substring(7);

  // Get client IP
  const clientIp =
    request.headers.get("x-forwarded-for")?.split(",")[0].trim() ||
    request.headers.get("x-real-ip") ||
    "unknown";

  // Verify token
  const payload = await verifyThirdPartyToken(token, clientIp);
  if (!payload) {
    // Try to get clientId for logging even if verification failed
    let clientId: string | null = null;
    let apiKeyId: string | null = null;
    try {
      const decoded = decodeJwt(token) as any;
      clientId = decoded?.clientId || null;
      apiKeyId = decoded?.jti || null;
    } catch (e) {
      // ignore decode errors
    }

    const response = NextResponse.json(
      {
        success: false,
        error: "Invalid or expired token",
        message:
          "Your API token is invalid, expired, or has been revoked",
      },
      { status: 401 }
    );

    // Log failure if we have a client ID
    if (clientId) {
      // Verify client exists before logging to avoid foreign key errors
      prisma.thirdPartyClient
        .findUnique({ where: { id: clientId }, select: { id: true } })
        .then((client) => {
          if (client) {
            logThirdPartyAccess(
              clientId!,
              apiKeyId,
              request,
              401,
              Date.now() - startTime,
              "Invalid or expired token"
            ).catch(console.error);
          }
        })
        .catch(console.error);
    }

    return { authorized: false, response };
  }

  // Check permissions
  let matchedPermission: ThirdPartyPermission | undefined;
  if (requiredPermissions.length > 0) {
    const hasPermission = requiredPermissions.every(
      (perm) => findPermission(payload.permissions, perm) !== null
    );

    if (!hasPermission) {
      const response = NextResponse.json(
        {
          success: false,
          error: "Insufficient permissions",
          message: `This token does not have the required permissions: ${requiredPermissions.join(", ")}`,
        },
        { status: 403 }
      );

      // Log failure
      logThirdPartyAccess(
        payload.clientId,
        payload.jti || null,
        request,
        403,
        Date.now() - startTime,
        `Insufficient permissions: ${requiredPermissions.join(", ")}`
      ).catch(console.error);

      return { authorized: false, response };
    }

    // Find the first matched permission to return with the result
    for (const key of requiredPermissions) {
      const found = findPermission(payload.permissions, key);
      if (found) {
        matchedPermission = found;
        break;
      }
    }
  }

  return { authorized: true, clientId: payload.clientId, payload, matchedPermission };
}

/**
 * Log third-party API access
 */
export async function logThirdPartyAccess(
  clientId: string,
  apiKeyId: string | null,
  request: NextRequest,
  statusCode: number,
  responseTime?: number,
  errorMessage?: string
): Promise<void> {
  try {
    const { pathname, searchParams } = new URL(request.url);
    const ipAddress =
      request.headers.get("x-forwarded-for")?.split(",")[0].trim() ||
      request.headers.get("x-real-ip") ||
      "unknown";
    const userAgent = request.headers.get("user-agent");

    await prisma.thirdPartyAccessLog.create({
      data: {
        clientId,
        apiKeyId,
        method: request.method,
        endpoint: pathname,
        statusCode,
        responseTime,
        ipAddress,
        userAgent,
        errorMessage,
      },
    });
  } catch (error) {
    console.error("Failed to log third-party access:", error);
  }
}

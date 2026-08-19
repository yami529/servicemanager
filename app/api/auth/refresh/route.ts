import { NextRequest, NextResponse } from "next/server";
import { verifyToken, generateToken } from "@/lib/auth/jwt";
import { parseJwtExpiresIn } from "@/lib/auth/jwt-utils";

/**
 * POST /api/auth/refresh
 * Refresh the admin session by verifying the existing token and issuing a new one.
 * Returns the new expiry timestamp so the client can sync its countdown.
 */
export async function POST(request: NextRequest) {
  try {
    const token = request.cookies.get("admin_token")?.value;

    if (!token) {
      return NextResponse.json(
        { error: "No token provided" },
        { status: 401 }
      );
    }

    const decoded = verifyToken(token);

    if (!decoded) {
      return NextResponse.json(
        { error: "Invalid or expired token" },
        { status: 401 }
      );
    }

    // Issue a new token with the same payload
    const newToken = generateToken({
      userId: decoded.userId,
      username: decoded.username,
      context: decoded.context,
      phoneNumber: decoded.phoneNumber,
    });

    const maxAgeSeconds = parseJwtExpiresIn(process.env.JWT_EXPIRES_IN || "24h");
    const expiresAt = new Date(Date.now() + maxAgeSeconds * 1000);

    const response = NextResponse.json({
      success: true,
      expiresAt: expiresAt.toISOString(),
    });

    // Update the cookie with the new token
    response.cookies.set({
      name: "admin_token",
      value: newToken,
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: maxAgeSeconds,
      path: "/",
    });

    return response;
  } catch (error) {
    console.error("Refresh error:", error);
    return NextResponse.json(
      { error: "An error occurred during refresh" },
      { status: 500 }
    );
  }
}

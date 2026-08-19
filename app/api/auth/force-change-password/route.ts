import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import bcrypt from "bcryptjs";
import { verifyToken, generateToken } from "@/lib/auth/jwt";
import { updatePasswordWithHistory, PasswordReuseError } from "@/lib/auth/password-history";
import { parseJwtExpiresIn } from "@/lib/auth/jwt-utils";

export async function POST(request: NextRequest) {
  try {
    const tokenValue = request.cookies.get("admin_token")?.value;
    if (!tokenValue) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const payload = verifyToken(tokenValue);
    if (!payload || payload.passwordExpired !== true) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { currentPassword, newPassword } = await request.json();

    if (!currentPassword || !newPassword) {
      return NextResponse.json(
        { error: "Current and new password are required" },
        { status: 400 }
      );
    }

    if (newPassword.length < 8) {
      return NextResponse.json(
        { error: "New password must be at least 8 characters" },
        { status: 400 }
      );
    }

    const user = await prisma.adminWebUser.findUnique({
      where: { id: payload.userId },
    });

    if (!user || !user.isActive) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const isValid = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!isValid) {
      return NextResponse.json(
        { error: "Current password is incorrect" },
        { status: 400 }
      );
    }

    try {
      await updatePasswordWithHistory(user.id, newPassword);
    } catch (err) {
      if (err instanceof PasswordReuseError) {
        return NextResponse.json({ error: err.message }, { status: 400 });
      }
      throw err;
    }

    const freshToken = generateToken({
      userId: user.id,
      username: user.email,
      context: payload.context,
      passwordExpired: false,
    });

    const response = NextResponse.json(
      { message: "Password changed successfully" },
      { status: 200 }
    );

    response.cookies.set({
      name: "admin_token",
      value: freshToken,
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: parseJwtExpiresIn(process.env.JWT_EXPIRES_IN || "24h"),
      path: "/",
    });

    return response;
  } catch (error) {
    console.error("Force change password error:", error);
    return NextResponse.json(
      { error: "An error occurred. Please try again." },
      { status: 500 }
    );
  }
}

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { updatePasswordWithHistory, PasswordReuseError } from "@/lib/auth/password-history";

export async function POST(request: NextRequest) {
  try {
    const { token, password } = await request.json();

    if (!token || !password) {
      return NextResponse.json(
        { error: "Token and password are required" },
        { status: 400 }
      );
    }

    if (password.length < 8) {
      return NextResponse.json(
        { error: "Password must be at least 8 characters long" },
        { status: 400 }
      );
    }

    const resetToken = await prisma.adminWebPasswordResetToken.findUnique({
      where: { token },
      include: { user: true },
    });

    if (!resetToken) {
      return NextResponse.json(
        { error: "Invalid or expired reset token" },
        { status: 400 }
      );
    }

    if (resetToken.usedAt) {
      return NextResponse.json(
        { error: "This reset token has already been used" },
        { status: 400 }
      );
    }

    if (new Date() > resetToken.expiresAt) {
      return NextResponse.json(
        { error: "This reset token has expired" },
        { status: 400 }
      );
    }

    const isFirstTimeSetup = resetToken.user.passwordHash === "";

    try {
      await updatePasswordWithHistory(resetToken.userId, password);
    } catch (err) {
      if (err instanceof PasswordReuseError) {
        return NextResponse.json({ error: err.message }, { status: 400 });
      }
      throw err;
    }

    await prisma.adminWebPasswordResetToken.update({
      where: { id: resetToken.id },
      data: { usedAt: new Date() },
    });

    if (isFirstTimeSetup) {
      await prisma.adminWebUser.update({
        where: { id: resetToken.userId },
        data: { isActive: true },
      });
    }

    return NextResponse.json({
      message: "Password set successfully. Your account is now active.",
    });
  } catch (error) {
    console.error("Reset password error:", error);
    return NextResponse.json(
      { error: "An error occurred. Please try again." },
      { status: 500 }
    );
  }
}

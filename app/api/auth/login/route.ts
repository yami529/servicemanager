import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import bcrypt from "bcryptjs";
import { generateToken } from "@/lib/auth/jwt";
import { ConfigurationService } from "@/lib/services/configuration-service";
import { auditLogger, AuditEventType, AuditUserType, AuditStatus } from "@/lib/audit";
import { parseJwtExpiresIn } from "@/lib/auth/jwt-utils";

const MAX_FAILED_ATTEMPTS = 3;

export async function POST(request: NextRequest) {
  try {
    const { email, password } = await request.json();

    const normalizedEmail =
      typeof email === "string" ? email.trim().toLowerCase() : "";

    // Validate input
    if (!normalizedEmail || typeof password !== "string" || !password) {
      return NextResponse.json(
        { error: "Email and password are required" },
        { status: 400 }
      );
    }

    // Find the admin user
    const user = await prisma.adminWebUser.findFirst({
      where: {
        email: {
          equals: normalizedEmail,
          mode: "insensitive",
        },
      },
    });

    if (!user) {
      console.warn("Admin login failed: user not found", {
        email: normalizedEmail,
      });
      return NextResponse.json(
        { error: "Invalid email or password" },
        { status: 401 }
      );
    }

    // Check if user is active
    if (!user.isActive) {
      console.warn("Admin login failed: user inactive", {
        userId: user.id,
        email: user.email,
      });
      return NextResponse.json(
        { error: "Account is not active" },
        { status: 401 }
      );
    }

    // Check if account is locked
    if (user.lockedAt) {
      console.warn("Admin login failed: account locked", {
        userId: user.id,
        email: user.email,
      });
      return NextResponse.json(
        { error: "Account locked. Please contact your administrator." },
        { status: 401 }
      );
    }

    // Verify password
    const isValidPassword = await bcrypt.compare(password, user.passwordHash);

    if (!isValidPassword) {
      const newCount = (user.failedLoginAttempts ?? 0) + 1;

      if (newCount >= MAX_FAILED_ATTEMPTS) {
        await prisma.adminWebUser.update({
          where: { id: user.id },
          data: { failedLoginAttempts: newCount, lockedAt: new Date() },
        });
        await auditLogger.log({
          eventType: AuditEventType.ADMIN_USER_LOCKED,
          userId: user.id,
          username: user.email,
          userType: AuditUserType.ADMIN,
          action: "Account locked after too many failed login attempts",
          status: AuditStatus.SUCCESS,
        });
        console.warn("Admin account locked after failed attempts", {
          userId: user.id,
          email: user.email,
          attempts: newCount,
        });
        return NextResponse.json(
          { error: "Account locked. Please contact your administrator." },
          { status: 401 }
        );
      }

      await prisma.adminWebUser.update({
        where: { id: user.id },
        data: { failedLoginAttempts: newCount },
      });
      console.warn("Admin login failed: invalid password", {
        userId: user.id,
        email: user.email,
        failedAttempts: newCount,
      });
      return NextResponse.json(
        { error: "Invalid email or password" },
        { status: 401 }
      );
    }

    // Successful login — reset counter and clear any lock
    await prisma.adminWebUser.update({
      where: { id: user.id },
      data: { failedLoginAttempts: 0, lockedAt: null },
    });

    let passwordExpired = false;
    const expiryDays = await ConfigurationService.getPasswordExpiryDays();
    if (expiryDays > 0) {
      const lastChanged = user.passwordChangedAt;
      if (!lastChanged) {
        passwordExpired = true;
      } else {
        const daysSince = (Date.now() - lastChanged.getTime()) / 86_400_000;
        passwordExpired = daysSince > expiryDays;
      }
    }

    // Generate JWT token
    const token = generateToken({
      userId: user.id,
      username: user.email,
      context: AuditUserType.ADMIN,
      passwordExpired,
    });

    // Create response with token
    const response = NextResponse.json(
      {
        message: "Login successful",
        passwordExpired,
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
        },
      },
      { status: 200 }
    );

    // Set HTTP-only cookie with the token
    response.cookies.set({
      name: "admin_token",
      value: token,
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: parseJwtExpiresIn(process.env.JWT_EXPIRES_IN || "24h"),
      path: "/",
      domain: undefined, // Let browser set domain automatically
    });

    return response;
  } catch (error) {
    console.error("Login error:", error);
    return NextResponse.json(
      { error: "An error occurred during login" },
      { status: 500 }
    );
  }
}

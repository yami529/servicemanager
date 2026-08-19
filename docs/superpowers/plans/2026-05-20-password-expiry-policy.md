# Password Expiry Policy Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Enforce a configurable global password-expiry policy for admin users — including history tracking (last 3), a JWT-claim gate via Next.js middleware, and a forced password-change page.

**Architecture:** A shared `updatePasswordWithHistory` utility handles all password writes; the login route stamps `passwordExpired: true` in the JWT when the policy fires; a root `middleware.ts` redirects any authenticated-but-expired user to `/force-change-password` before they can reach any dashboard route.

**Tech Stack:** Next.js 14 (App Router), Prisma (push-based schema workflow), bcryptjs, jsonwebtoken, Vitest, Radix/shadcn UI

---

## File Map

| File | Action |
|---|---|
| `prisma/schema/active/models/AdminWebUser.prisma` | Add `passwordChangedAt` + relation |
| `prisma/schema/active/models/AdminWebPasswordHistory.prisma` | **Create** |
| `lib/auth/jwt.ts` | Add `passwordExpired?: boolean` to `JWTPayload` |
| `lib/services/configuration-service.ts` | Add `getPasswordExpiryDays()` |
| `lib/auth/password-history.ts` | **Create** — `updatePasswordWithHistory` + `PasswordReuseError` |
| `__tests__/lib/auth/password-history.test.ts` | **Create** |
| `app/api/auth/reset-password/route.ts` | Use utility |
| `app/api/profile/change-password/route.ts` | Use utility |
| `lib/graphql/schema/resolvers/adminWebUser.ts` | Use utility in `adminWebResetPassword`; add expiry check in `adminWebLogin` |
| `lib/graphql/schema/typeDefs/admin.ts` | Add `passwordExpired: Boolean` to `AdminWebLoginResult` |
| `app/api/auth/login/route.ts` | Add expiry check + `passwordExpired` in response |
| `app/login/page.tsx` | Redirect to `/force-change-password` when `passwordExpired` |
| `middleware.ts` | **Create** — root Next.js middleware |
| `app/api/auth/force-change-password/route.ts` | **Create** |
| `__tests__/app/api/auth/force-change-password.test.ts` | **Create** |
| `app/(auth)/force-change-password/page.tsx` | **Create** |
| `app/(dashboard)/system/settings/actions.ts` | Add `updateSecurityPolicy` action |
| `app/(dashboard)/system/settings/settings-form.tsx` | Add Security Policy card |

---

## Task 1: Prisma Schema

**Files:**
- Modify: `prisma/schema/active/models/AdminWebUser.prisma`
- Create: `prisma/schema/active/models/AdminWebPasswordHistory.prisma`

- [ ] **Step 1: Add `passwordChangedAt` field and relation to `AdminWebUser.prisma`**

Replace the file content:

```prisma
model AdminWebUser {
  id                Int      @id @default(autoincrement())
  email             String   @unique @db.Text
  passwordHash      String   @db.Text
  name              String?  @db.Text
  isActive          Boolean  @default(true)
  roleId            Int?     @map("role_id")
  passwordChangedAt DateTime? @map("password_changed_at")
  createdAt         DateTime @default(now()) @map("created_at")
  updatedAt         DateTime @updatedAt @map("updated_at")

  role                   Role?                        @relation(fields: [roleId], references: [id])
  resetTokens            AdminWebPasswordResetToken[]
  processedRegistrations RequestedRegistration[]
  approvedCheckbooks     CheckbookRequest[]
  passkeys               AdminWebPasskey[]
  onboardedUsers         MobileUser[]                 @relation("OnboardedUsers")
  branches               BranchLocation[]             @relation("AdminBranches")
  passwordHistory        AdminWebPasswordHistory[]

  @@index([name])
  @@map("admin_web_users")
}
```

- [ ] **Step 2: Create `AdminWebPasswordHistory.prisma`**

```prisma
model AdminWebPasswordHistory {
  id           Int          @id @default(autoincrement())
  userId       Int          @map("user_id")
  passwordHash String       @db.Text
  createdAt    DateTime     @default(now()) @map("created_at")

  user AdminWebUser @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId, createdAt])
  @@map("admin_web_password_history")
}
```

- [ ] **Step 3: Push schema to database**

```bash
npx prisma db push
```

Expected: `Your database is now in sync with your Prisma schema.`

- [ ] **Step 4: Verify Prisma client regenerated**

```bash
npx tsc --noEmit 2>&1 | head -5
```

Expected: no output (zero errors).

- [ ] **Step 5: Commit**

```bash
git add prisma/schema/active/models/AdminWebUser.prisma \
        prisma/schema/active/models/AdminWebPasswordHistory.prisma
git commit -m "feat: add passwordChangedAt field and AdminWebPasswordHistory model"
```

---

## Task 2: JWT Payload + ConfigurationService Foundation

**Files:**
- Modify: `lib/auth/jwt.ts`
- Modify: `lib/services/configuration-service.ts`

- [ ] **Step 1: Add `passwordExpired` to `JWTPayload` in `lib/auth/jwt.ts`**

Change the `JWTPayload` interface from:

```ts
export interface JWTPayload {
  userId: number;
  username: string;
  context: string;
  phoneNumber?: string | null;
  iat?: number;
  exp?: number;
  iss?: string;
  sub?: string;
  temporal?: boolean;
}
```

to:

```ts
export interface JWTPayload {
  userId: number;
  username: string;
  context: string;
  phoneNumber?: string | null;
  iat?: number;
  exp?: number;
  iss?: string;
  sub?: string;
  temporal?: boolean;
  passwordExpired?: boolean;
}
```

- [ ] **Step 2: Add `getPasswordExpiryDays()` to `lib/services/configuration-service.ts`**

Add this method inside the `ConfigurationService` class, after `getOutboundSuspenseAccount()`:

```ts
static async getPasswordExpiryDays(): Promise<number> {
  const val = await this.get("password_expiry_days");
  if (val === null) return 90;
  const n = parseInt(val, 10);
  return isNaN(n) || n < 0 ? 90 : n;
}
```

- [ ] **Step 3: Type-check**

```bash
npx tsc --noEmit 2>&1 | head -5
```

Expected: no output.

- [ ] **Step 4: Commit**

```bash
git add lib/auth/jwt.ts lib/services/configuration-service.ts
git commit -m "feat: add passwordExpired JWT claim and getPasswordExpiryDays config helper"
```

---

## Task 3: `updatePasswordWithHistory` Utility

**Files:**
- Create: `lib/auth/password-history.ts`
- Create: `__tests__/lib/auth/password-history.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `__tests__/lib/auth/password-history.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    adminWebUser: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    adminWebPasswordHistory: {
      findMany: vi.fn(),
      create: vi.fn(),
      deleteMany: vi.fn(),
    },
    $transaction: vi.fn(),
  },
}));

vi.mock("bcryptjs", () => ({
  default: {
    compare: vi.fn(),
    hash: vi.fn(),
  },
}));

import { prisma } from "@/lib/db/prisma";
import bcrypt from "bcryptjs";
import { updatePasswordWithHistory, PasswordReuseError } from "@/lib/auth/password-history";

const userId = 1;
const currentHash = "$2b$12$currentHash";
const newPassword = "newSecurePass123";
const newHash = "$2b$12$newHash";

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(prisma.$transaction).mockImplementation(async (fn: any) => fn(prisma));
});

describe("updatePasswordWithHistory", () => {
  it("hashes and saves new password when no reuse", async () => {
    vi.mocked(prisma.adminWebUser.findUnique).mockResolvedValue({
      id: userId,
      passwordHash: currentHash,
    } as any);
    vi.mocked(prisma.adminWebPasswordHistory.findMany)
      .mockResolvedValueOnce([]) // history check
      .mockResolvedValueOnce([]); // prune check
    vi.mocked(bcrypt.compare as any).mockResolvedValue(false);
    vi.mocked(bcrypt.hash as any).mockResolvedValue(newHash);
    vi.mocked(prisma.adminWebPasswordHistory.create).mockResolvedValue({} as any);
    vi.mocked(prisma.adminWebUser.update).mockResolvedValue({} as any);

    await updatePasswordWithHistory(userId, newPassword);

    expect(bcrypt.hash).toHaveBeenCalledWith(newPassword, 12);
    expect(prisma.adminWebPasswordHistory.create).toHaveBeenCalledWith({
      data: { userId, passwordHash: currentHash },
    });
    expect(prisma.adminWebUser.update).toHaveBeenCalledWith({
      where: { id: userId },
      data: expect.objectContaining({ passwordHash: newHash }),
    });
  });

  it("throws PasswordReuseError when new password matches current hash", async () => {
    vi.mocked(prisma.adminWebUser.findUnique).mockResolvedValue({
      id: userId,
      passwordHash: currentHash,
    } as any);
    vi.mocked(prisma.adminWebPasswordHistory.findMany).mockResolvedValueOnce([]);
    vi.mocked(bcrypt.compare as any).mockResolvedValue(true); // matches current

    await expect(updatePasswordWithHistory(userId, newPassword)).rejects.toThrow(
      PasswordReuseError
    );
    expect(prisma.adminWebUser.update).not.toHaveBeenCalled();
  });

  it("throws PasswordReuseError when new password matches a history entry", async () => {
    vi.mocked(prisma.adminWebUser.findUnique).mockResolvedValue({
      id: userId,
      passwordHash: currentHash,
    } as any);
    vi.mocked(prisma.adminWebPasswordHistory.findMany).mockResolvedValueOnce([
      { passwordHash: "$2b$12$old1" },
      { passwordHash: "$2b$12$old2" },
    ] as any);
    vi.mocked(bcrypt.compare as any)
      .mockResolvedValueOnce(false) // current hash: no match
      .mockResolvedValueOnce(false) // old1: no match
      .mockResolvedValueOnce(true); // old2: match

    await expect(updatePasswordWithHistory(userId, newPassword)).rejects.toThrow(
      PasswordReuseError
    );
  });

  it("sets passwordChangedAt to now when saving", async () => {
    vi.mocked(prisma.adminWebUser.findUnique).mockResolvedValue({
      id: userId,
      passwordHash: currentHash,
    } as any);
    vi.mocked(prisma.adminWebPasswordHistory.findMany)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([]);
    vi.mocked(bcrypt.compare as any).mockResolvedValue(false);
    vi.mocked(bcrypt.hash as any).mockResolvedValue(newHash);
    vi.mocked(prisma.adminWebPasswordHistory.create).mockResolvedValue({} as any);
    vi.mocked(prisma.adminWebUser.update).mockResolvedValue({} as any);

    const before = new Date();
    await updatePasswordWithHistory(userId, newPassword);
    const after = new Date();

    const updateCall = vi.mocked(prisma.adminWebUser.update).mock.calls[0][0];
    const savedAt = updateCall.data.passwordChangedAt as Date;
    expect(savedAt.getTime()).toBeGreaterThanOrEqual(before.getTime());
    expect(savedAt.getTime()).toBeLessThanOrEqual(after.getTime());
  });

  it("prunes history beyond 3 entries", async () => {
    vi.mocked(prisma.adminWebUser.findUnique).mockResolvedValue({
      id: userId,
      passwordHash: currentHash,
    } as any);
    vi.mocked(prisma.adminWebPasswordHistory.findMany)
      .mockResolvedValueOnce([]) // history check (empty)
      .mockResolvedValueOnce([{ id: 99 }, { id: 100 }] as any); // prune: 2 old rows
    vi.mocked(bcrypt.compare as any).mockResolvedValue(false);
    vi.mocked(bcrypt.hash as any).mockResolvedValue(newHash);
    vi.mocked(prisma.adminWebPasswordHistory.create).mockResolvedValue({} as any);
    vi.mocked(prisma.adminWebUser.update).mockResolvedValue({} as any);
    vi.mocked(prisma.adminWebPasswordHistory.deleteMany).mockResolvedValue({ count: 2 } as any);

    await updatePasswordWithHistory(userId, newPassword);

    expect(prisma.adminWebPasswordHistory.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: [99, 100] } },
    });
  });

  it("throws if user not found", async () => {
    vi.mocked(prisma.adminWebUser.findUnique).mockResolvedValue(null);

    await expect(updatePasswordWithHistory(userId, newPassword)).rejects.toThrow("User not found");
  });
});
```

- [ ] **Step 2: Run tests to confirm they fail**

```bash
npx vitest run __tests__/lib/auth/password-history.test.ts
```

Expected: all tests fail with `Cannot find module '@/lib/auth/password-history'`.

- [ ] **Step 3: Implement `lib/auth/password-history.ts`**

```ts
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db/prisma";

export class PasswordReuseError extends Error {
  constructor() {
    super("You cannot reuse any of your last 3 passwords.");
    this.name = "PasswordReuseError";
  }
}

export async function updatePasswordWithHistory(
  userId: number,
  newPassword: string
): Promise<void> {
  const user = await prisma.adminWebUser.findUnique({
    where: { id: userId },
    select: { passwordHash: true },
  });
  if (!user) throw new Error("User not found");

  const history = await prisma.adminWebPasswordHistory.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: 3,
    select: { passwordHash: true },
  });

  const allHashes = [user.passwordHash, ...history.map((h) => h.passwordHash)];
  for (const hash of allHashes) {
    if (await bcrypt.compare(newPassword, hash)) {
      throw new PasswordReuseError();
    }
  }

  const newHash = await bcrypt.hash(newPassword, 12);

  await prisma.$transaction(async (tx) => {
    await tx.adminWebPasswordHistory.create({
      data: { userId, passwordHash: user.passwordHash },
    });

    const toDelete = await tx.adminWebPasswordHistory.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      skip: 3,
      select: { id: true },
    });
    if (toDelete.length > 0) {
      await tx.adminWebPasswordHistory.deleteMany({
        where: { id: { in: toDelete.map((r) => r.id) } },
      });
    }

    await tx.adminWebUser.update({
      where: { id: userId },
      data: { passwordHash: newHash, passwordChangedAt: new Date() },
    });
  });
}
```

- [ ] **Step 4: Run tests and confirm they pass**

```bash
npx vitest run __tests__/lib/auth/password-history.test.ts
```

Expected: `5 passed`.

- [ ] **Step 5: Commit**

```bash
git add lib/auth/password-history.ts __tests__/lib/auth/password-history.test.ts
git commit -m "feat: add updatePasswordWithHistory utility with reuse and history pruning"
```

---

## Task 4: Wire Utility into Existing Password Change Paths

**Files:**
- Modify: `app/api/auth/reset-password/route.ts`
- Modify: `app/api/profile/change-password/route.ts`
- Modify: `lib/graphql/schema/resolvers/adminWebUser.ts`

- [ ] **Step 1: Update `app/api/auth/reset-password/route.ts`**

Replace the hash + transaction block. The full file becomes:

```ts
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
```

- [ ] **Step 2: Update `app/api/profile/change-password/route.ts`**

Replace the file content:

```ts
import { NextRequest, NextResponse } from "next/server";
import { withAuth } from "@/lib/auth/middleware";
import { prisma } from "@/lib/db/prisma";
import bcrypt from "bcryptjs";
import { updatePasswordWithHistory, PasswordReuseError } from "@/lib/auth/password-history";

export const POST = withAuth(async (request: NextRequest, user: any) => {
  try {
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

    const adminUser = await prisma.adminWebUser.findUnique({
      where: { id: user.userId },
    });

    if (!adminUser) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const isValid = await bcrypt.compare(currentPassword, adminUser.passwordHash);
    if (!isValid) {
      return NextResponse.json(
        { error: "Current password is incorrect" },
        { status: 401 }
      );
    }

    try {
      await updatePasswordWithHistory(user.userId, newPassword);
    } catch (err) {
      if (err instanceof PasswordReuseError) {
        return NextResponse.json({ error: err.message }, { status: 400 });
      }
      throw err;
    }

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("Password change error:", error);
    return NextResponse.json(
      { error: "Failed to change password" },
      { status: 500 }
    );
  }
});
```

- [ ] **Step 3: Update `adminWebResetPassword` in `lib/graphql/schema/resolvers/adminWebUser.ts`**

Find the `adminWebResetPassword` resolver (currently around line 426). Replace the body with:

```ts
async adminWebResetPassword(
  _parent: unknown,
  args: { input: AdminWebPasswordResetInput },
) {
  const { token, newPassword } = args.input;

  const record = await prisma.adminWebPasswordResetToken.findUnique({
    where: { token },
    include: { user: true },
  });

  if (!record) unauthorized();
  if (!record.user) unauthorized();

  if (record.usedAt || record.expiresAt < new Date()) {
    unauthorized();
  }

  try {
    await updatePasswordWithHistory(record.userId, newPassword);
  } catch (err) {
    if (err instanceof PasswordReuseError) {
      throw new GraphQLError(err.message, {
        extensions: { code: "BAD_USER_INPUT" },
      });
    }
    throw err;
  }

  await prisma.adminWebPasswordResetToken.update({
    where: { id: record.id },
    data: { usedAt: new Date() },
  });

  return true;
},
```

Also add the import at the top of the file (alongside existing imports):

```ts
import { updatePasswordWithHistory, PasswordReuseError } from "@/lib/auth/password-history";
```

- [ ] **Step 4: Type-check**

```bash
npx tsc --noEmit 2>&1 | head -10
```

Expected: no output.

- [ ] **Step 5: Commit**

```bash
git add app/api/auth/reset-password/route.ts \
        app/api/profile/change-password/route.ts \
        lib/graphql/schema/resolvers/adminWebUser.ts
git commit -m "feat: use updatePasswordWithHistory in all password change paths"
```

---

## Task 5: Login Expiry Check + Login Page Redirect

**Files:**
- Modify: `app/api/auth/login/route.ts`
- Modify: `lib/graphql/schema/typeDefs/admin.ts`
- Modify: `lib/graphql/schema/resolvers/adminWebUser.ts`
- Modify: `app/login/page.tsx`

- [ ] **Step 1: Add `passwordExpired` field to GraphQL type in `lib/graphql/schema/typeDefs/admin.ts`**

Change:

```ts
type AdminWebLoginResult {
  success: Boolean!
  user: AdminWebUser
  token: String
  message: String
}
```

to:

```ts
type AdminWebLoginResult {
  success: Boolean!
  user: AdminWebUser
  token: String
  message: String
  passwordExpired: Boolean
}
```

- [ ] **Step 2: Add expiry check to `adminWebLogin` in `lib/graphql/schema/resolvers/adminWebUser.ts`**

The resolver already has a login check ending with `return { success: true, user: {...}, token, message: "Login successful" }`. Add the expiry check between the token generation and the return statement.

First, ensure `ConfigurationService` is imported at the top of the file. Add if missing:

```ts
import { ConfigurationService } from "@/lib/services/configuration-service";
```

Then replace the return block in `adminWebLogin` (the lines from `const token = generateToken(...)` through `return {...}`) with:

```ts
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

const token = generateToken({
  userId: user.id,
  username: user.email,
  context: "ADMIN_WEB",
  passwordExpired,
});

// Audit log successful admin login
auditLogger.logLogin({
  userId: user.id,
  username: user.email,
  success: true,
  method: 'PASSWORD',
  userType: AuditUserType.ADMIN,
});

return {
  success: true,
  user: {
    id: user.id,
    email: user.email,
    name: user.name,
    isActive: user.isActive,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  },
  token,
  message: "Login successful",
  passwordExpired,
};
```

- [ ] **Step 3: Update `app/api/auth/login/route.ts`**

Replace the file content:

```ts
import { AuditStatus, AuditUserType } from '@/types/enums';
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import bcrypt from "bcryptjs";
import { generateToken } from "@/lib/auth/jwt";
import { ConfigurationService } from "@/lib/services/configuration-service";

export async function POST(request: NextRequest) {
  try {
    const { email, password } = await request.json();

    const normalizedEmail =
      typeof email === "string" ? email.trim().toLowerCase() : "";

    if (!normalizedEmail || typeof password !== "string" || !password) {
      return NextResponse.json(
        { error: "Email and password are required" },
        { status: 400 }
      );
    }

    const user = await prisma.adminWebUser.findFirst({
      where: {
        email: { equals: normalizedEmail, mode: "insensitive" },
      },
    });

    if (!user) {
      console.warn("Admin login failed: user not found", { email: normalizedEmail });
      return NextResponse.json(
        { error: "Invalid email or password" },
        { status: 401 }
      );
    }

    if (!user.isActive) {
      console.warn("Admin login failed: user inactive", { userId: user.id, email: user.email });
      return NextResponse.json(
        { error: "Account is not active" },
        { status: 401 }
      );
    }

    const isValidPassword = await bcrypt.compare(password, user.passwordHash);

    if (!isValidPassword) {
      console.warn("Admin login failed: invalid password", { userId: user.id, email: user.email });
      return NextResponse.json(
        { error: "Invalid email or password" },
        { status: 401 }
      );
    }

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

    const token = generateToken({
      userId: user.id,
      username: user.email,
      context: AuditUserType.ADMIN,
      passwordExpired,
    });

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

    response.cookies.set({
      name: "admin_token",
      value: token,
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 60 * 5,
      path: "/",
      domain: undefined,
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
```

- [ ] **Step 4: Update `app/login/page.tsx` to redirect expired users**

In the `handleSubmit` function, replace the `if (response.ok)` block:

```ts
if (response.ok) {
  toast.success("Login successful! Redirecting...");
  await new Promise((resolve) => setTimeout(resolve, 100));

  if (data.passwordExpired) {
    window.location.href = "/force-change-password";
  } else {
    window.location.href = redirect;
  }
} else {
  toast.error(data.error || "Login failed. Please try again.");
  setIsLoading(false);
}
```

- [ ] **Step 5: Type-check**

```bash
npx tsc --noEmit 2>&1 | head -10
```

Expected: no output.

- [ ] **Step 6: Commit**

```bash
git add lib/graphql/schema/typeDefs/admin.ts \
        lib/graphql/schema/resolvers/adminWebUser.ts \
        app/api/auth/login/route.ts \
        app/login/page.tsx
git commit -m "feat: add password expiry check at login and redirect expired users"
```

---

## Task 6: Next.js Root Middleware

**Files:**
- Create: `middleware.ts` (project root, alongside `next.config.js`)

- [ ] **Step 1: Create `middleware.ts`**

```ts
import { NextRequest, NextResponse } from "next/server";

const FORCE_CHANGE_PATH = "/force-change-password";

const EXEMPT_PATHS = [
  FORCE_CHANGE_PATH,
  "/login",
  "/forgot-password",
  "/reset-password",
  "/setup-password",
  "/api/auth/force-change-password",
  "/api/auth/login",
  "/api/auth/logout",
  "/api/auth/refresh",
  "/api/auth/forgot-password",
  "/api/auth/reset-password",
  "/api/auth/validate-reset-token",
  "/api/auth/passkey",
];

function isExempt(pathname: string): boolean {
  return EXEMPT_PATHS.some(
    (p) => pathname === p || pathname.startsWith(p + "/")
  );
}

/**
 * Decode JWT payload from Base64 without signature verification.
 * Safe for middleware (Edge runtime — jsonwebtoken is not Edge-compatible).
 * All API routes re-verify the full token via requireAuth before acting.
 */
function decodeJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const payload = Buffer.from(parts[1], "base64url").toString("utf-8");
    return JSON.parse(payload);
  } catch {
    return null;
  }
}

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (isExempt(pathname)) {
    return NextResponse.next();
  }

  const token = request.cookies.get("admin_token")?.value;
  if (!token) {
    // No token — pass through; existing layout/page-level auth handles redirect to /login
    return NextResponse.next();
  }

  const payload = decodeJwtPayload(token);
  if (!payload) {
    return NextResponse.next();
  }

  if (payload.passwordExpired === true) {
    const url = request.nextUrl.clone();
    url.pathname = FORCE_CHANGE_PATH;
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|gif|svg|ico)$).*)",
  ],
};
```

- [ ] **Step 2: Type-check**

```bash
npx tsc --noEmit 2>&1 | head -10
```

Expected: no output.

- [ ] **Step 3: Commit**

```bash
git add middleware.ts
git commit -m "feat: add Next.js root middleware to gate password-expired sessions"
```

---

## Task 7: Force-Change Password API Route

**Files:**
- Create: `app/api/auth/force-change-password/route.ts`
- Create: `__tests__/app/api/auth/force-change-password.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `__tests__/app/api/auth/force-change-password.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    adminWebUser: {
      findUnique: vi.fn(),
    },
  },
}));

vi.mock("@/lib/auth/jwt", () => ({
  verifyToken: vi.fn(),
  generateToken: vi.fn().mockReturnValue("fresh-token"),
}));

vi.mock("bcryptjs", () => ({
  default: { compare: vi.fn() },
}));

vi.mock("@/lib/auth/password-history", () => ({
  updatePasswordWithHistory: vi.fn(),
  PasswordReuseError: class PasswordReuseError extends Error {
    constructor() { super("You cannot reuse any of your last 3 passwords."); }
  },
}));

import { prisma } from "@/lib/db/prisma";
import { verifyToken, generateToken } from "@/lib/auth/jwt";
import bcrypt from "bcryptjs";
import { updatePasswordWithHistory, PasswordReuseError } from "@/lib/auth/password-history";
import { POST } from "@/app/api/auth/force-change-password/route";

const makeRequest = (body: object, cookie?: string) => {
  const req = new NextRequest("http://localhost/api/auth/force-change-password", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(cookie ? { cookie: `admin_token=${cookie}` } : {}),
    },
    body: JSON.stringify(body),
  });
  return req;
};

const activeUser = {
  id: 1,
  email: "admin@example.com",
  passwordHash: "$2b$12$hash",
  isActive: true,
  passwordChangedAt: null,
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("POST /api/auth/force-change-password", () => {
  it("returns 401 when no token cookie", async () => {
    const req = makeRequest({ currentPassword: "old", newPassword: "newPass123" });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it("returns 401 when token does not have passwordExpired=true", async () => {
    vi.mocked(verifyToken).mockReturnValue({ userId: 1, username: "a@b.com", context: "ADMIN_WEB" } as any);
    const req = makeRequest(
      { currentPassword: "old", newPassword: "newPass123" },
      "some-valid-token"
    );
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it("returns 400 when current password is wrong", async () => {
    vi.mocked(verifyToken).mockReturnValue({ userId: 1, username: "a@b.com", context: "ADMIN_WEB", passwordExpired: true } as any);
    vi.mocked(prisma.adminWebUser.findUnique).mockResolvedValue(activeUser as any);
    vi.mocked(bcrypt.compare as any).mockResolvedValue(false);

    const req = makeRequest(
      { currentPassword: "wrongPass", newPassword: "newPass123" },
      "expired-token"
    );
    const res = await POST(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toMatch(/incorrect/i);
  });

  it("returns 400 with reuse message when PasswordReuseError is thrown", async () => {
    vi.mocked(verifyToken).mockReturnValue({ userId: 1, username: "a@b.com", context: "ADMIN_WEB", passwordExpired: true } as any);
    vi.mocked(prisma.adminWebUser.findUnique).mockResolvedValue(activeUser as any);
    vi.mocked(bcrypt.compare as any).mockResolvedValue(true);
    vi.mocked(updatePasswordWithHistory).mockRejectedValue(new PasswordReuseError());

    const req = makeRequest(
      { currentPassword: "correctOld", newPassword: "reusedPass" },
      "expired-token"
    );
    const res = await POST(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toMatch(/last 3/i);
  });

  it("returns 200 and sets fresh cookie on success", async () => {
    vi.mocked(verifyToken).mockReturnValue({ userId: 1, username: "a@b.com", context: "ADMIN_WEB", passwordExpired: true } as any);
    vi.mocked(prisma.adminWebUser.findUnique).mockResolvedValue(activeUser as any);
    vi.mocked(bcrypt.compare as any).mockResolvedValue(true);
    vi.mocked(updatePasswordWithHistory).mockResolvedValue(undefined);

    const req = makeRequest(
      { currentPassword: "correctOld", newPassword: "newSecure123" },
      "expired-token"
    );
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(generateToken).toHaveBeenCalledWith(
      expect.objectContaining({ passwordExpired: false })
    );
    const setCookie = res.headers.get("set-cookie");
    expect(setCookie).toContain("admin_token=fresh-token");
  });
});
```

- [ ] **Step 2: Run tests to confirm they fail**

```bash
npx vitest run __tests__/app/api/auth/force-change-password.test.ts
```

Expected: fails with `Cannot find module '@/app/api/auth/force-change-password/route'`.

- [ ] **Step 3: Create `app/api/auth/force-change-password/route.ts`**

```ts
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import bcrypt from "bcryptjs";
import { verifyToken, generateToken } from "@/lib/auth/jwt";
import { updatePasswordWithHistory, PasswordReuseError } from "@/lib/auth/password-history";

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
      maxAge: 60 * 5,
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
```

- [ ] **Step 4: Run tests and confirm they pass**

```bash
npx vitest run __tests__/app/api/auth/force-change-password.test.ts
```

Expected: `5 passed`.

- [ ] **Step 5: Commit**

```bash
git add app/api/auth/force-change-password/route.ts \
        __tests__/app/api/auth/force-change-password.test.ts
git commit -m "feat: add force-change-password API route"
```

---

## Task 8: Force-Change Password Page

**Files:**
- Create: `app/(auth)/force-change-password/page.tsx`

- [ ] **Step 1: Create `app/(auth)/force-change-password/page.tsx`**

```tsx
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Eye, EyeOff, ShieldAlert } from "lucide-react";
import { AuthSplitLayout } from "@/components/auth/auth-split-layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function ForceChangePasswordPage() {
  const router = useRouter();
  const [form, setForm] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [show, setShow] = useState({
    current: false,
    new: false,
    confirm: false,
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (form.newPassword !== form.confirmPassword) {
      setError("New passwords don't match.");
      return;
    }

    if (form.newPassword.length < 8) {
      setError("New password must be at least 8 characters.");
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/auth/force-change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          currentPassword: form.currentPassword,
          newPassword: form.newPassword,
        }),
      });

      const data = await response.json();

      if (response.ok) {
        toast.success("Password changed successfully.");
        await new Promise((resolve) => setTimeout(resolve, 100));
        window.location.href = "/";
      } else {
        setError(data.error || "Failed to change password. Please try again.");
      }
    } catch {
      setError("An error occurred. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const toggleShow = (field: keyof typeof show) =>
    setShow((prev) => ({ ...prev, [field]: !prev[field] }));

  const PasswordInput = ({
    id,
    label,
    field,
    showKey,
  }: {
    id: string;
    label: string;
    field: keyof typeof form;
    showKey: keyof typeof show;
  }) => (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="relative">
        <Input
          id={id}
          type={show[showKey] ? "text" : "password"}
          value={form[field]}
          onChange={(e) => setForm((prev) => ({ ...prev, [field]: e.target.value }))}
          required
          className="pr-10 h-11 rounded-lg"
        />
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="absolute right-0 top-0 h-full text-muted-foreground"
          onClick={() => toggleShow(showKey)}
        >
          {show[showKey] ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </Button>
      </div>
    </div>
  );

  return (
    <AuthSplitLayout>
      <div className="mx-auto max-w-lg flex-1 flex flex-col justify-center">
        <div className="text-center mb-8">
          <div className="flex justify-center mb-4">
            <ShieldAlert className="h-12 w-12 text-amber-500" />
          </div>
          <h2 className="text-3xl font-bold text-primary">Password Expired</h2>
          <p className="text-muted-foreground mt-2 text-sm">
            Your password has expired. Please set a new password to continue.
          </p>
        </div>

        {error && (
          <div className="mb-4 rounded-md bg-destructive/10 border border-destructive/20 px-4 py-3 text-sm text-destructive">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          <PasswordInput
            id="current-password"
            label="Current Password"
            field="currentPassword"
            showKey="current"
          />
          <PasswordInput
            id="new-password"
            label="New Password"
            field="newPassword"
            showKey="new"
          />
          <PasswordInput
            id="confirm-password"
            label="Confirm New Password"
            field="confirmPassword"
            showKey="confirm"
          />

          <p className="text-xs text-muted-foreground">
            You cannot reuse any of your last 3 passwords.
          </p>

          <Button
            type="submit"
            disabled={submitting}
            className="w-full bg-fdh-orange hover:bg-fdh-orange/90 text-white rounded-full py-3 h-auto text-lg font-semibold shadow-lg disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {submitting ? "Changing..." : "Change Password →"}
          </Button>
        </form>
      </div>
    </AuthSplitLayout>
  );
}
```

- [ ] **Step 2: Type-check**

```bash
npx tsc --noEmit 2>&1 | head -10
```

Expected: no output.

- [ ] **Step 3: Commit**

```bash
git add app/\(auth\)/force-change-password/page.tsx
git commit -m "feat: add force-change-password page for expired password flow"
```

---

## Task 9: Settings — Security Policy Card

**Files:**
- Modify: `app/(dashboard)/system/settings/actions.ts`
- Modify: `app/(dashboard)/system/settings/settings-form.tsx`

- [ ] **Step 1: Add `updateSecurityPolicy` to `actions.ts`**

Add after the `updateSuspenseAccounts` function (end of file):

```ts
export async function updateSecurityPolicy(prevState: unknown, formData: FormData) {
    try {
        const raw = formData.get("password_expiry_days");
        const expiryDays = raw !== null ? String(raw).trim() : "";

        const n = parseInt(expiryDays, 10);
        if (isNaN(n) || n < 0) {
            return { message: "Password expiry days must be a non-negative number", success: false };
        }

        const admin = await getAdminUser();
        if (!admin) return { message: "Unauthorized", success: false };

        const approvalCheck = await checkApprovalRequired(
            ApprovalRequestType.SYSTEM_SETTINGS_UPDATE,
            { settings: [{ key: "password_expiry_days", value: String(n) }] },
            String(admin.userId),
            (admin as any).name || null,
            (admin as any).email || admin.username || "",
            "SystemSetting",
            "password_expiry_days"
        );

        if (approvalCheck.approvalRequired) {
            return { success: false, approvalRequired: true, message: approvalCheck.message };
        }

        const oldValue = await ConfigurationService.get("password_expiry_days");

        await ConfigurationService.set(
            "password_expiry_days",
            String(n),
            "Number of days before admin passwords expire. 0 = disabled."
        );

        auditLogger.log({
            eventType: AuditEventType.ADMIN_CONFIG_CHANGED,
            userId: admin?.userId,
            username: admin?.username,
            userType: admin ? AuditUserType.ADMIN : AuditUserType.SYSTEM,
            action: "Updated password expiry policy",
            entityType: "SystemConfiguration",
            entityId: "password_expiry_days",
            status: AuditStatus.SUCCESS,
            details: { oldValue, newValue: String(n) },
        });

        revalidatePath("/system/settings");

        return { message: "Security policy updated successfully", success: true };
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : "Failed to update security policy";
        return { message, success: false };
    }
}
```

- [ ] **Step 2: Add Security Policy card to `settings-form.tsx`**

First, read the current expiry value from `ConfigurationService` in the page component (`settings-form`'s parent — `app/(dashboard)/system/settings/page.tsx`). Replace the page file content:

```ts
import { ConfigurationService } from "@/lib/services/configuration-service";
import { SettingsForm } from "./settings-form";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
    try {
        const inbound = await ConfigurationService.get("suspense_account_inbound");
        const initialInbound = inbound || await ConfigurationService.get("suspense_account") || "1520000114607";
        const outbound = await ConfigurationService.get("suspense_account_outbound");
        const passwordExpiryDays = await ConfigurationService.getPasswordExpiryDays();

        return (
            <SettingsForm
                inboundSuspenseAccount={initialInbound}
                outboundSuspenseAccount={outbound}
                passwordExpiryDays={passwordExpiryDays}
            />
        );
    } catch (error) {
        console.error("Error in SettingsPage:", error);
        return <div>Error loading settings. Please check logs.</div>;
    }
}
```

Then update `settings-form.tsx`. Add the `updateSecurityPolicy` import and `passwordExpiryDays` prop, and append the Security Policy card. At the top of the file, add to the existing imports:

```ts
import { updateSuspenseAccounts, updateSecurityPolicy } from "./actions";
```

Update the `SettingsFormProps` interface to add:

```ts
interface SettingsFormProps {
    inboundSuspenseAccount: string | null;
    outboundSuspenseAccount: string | null;
    passwordExpiryDays: number;
}
```

Update the component signature:

```ts
export function SettingsForm({ inboundSuspenseAccount, outboundSuspenseAccount, passwordExpiryDays }: SettingsFormProps) {
```

Add a second `useActionState` for the security policy action (after the existing one):

```ts
const [securityState, securityAction, isSecurityPending] = useActionState(updateSecurityPolicy, {
    message: "",
    success: false,
});
```

Add a second `useEffect` to show toasts for the security policy:

```ts
useEffect(() => {
    if (securityState.message) {
        if ((securityState as any).approvalRequired) {
            toast.success("Submitted for approval", { description: securityState.message });
            router.push("/administration/approvals");
        } else if (securityState.success) {
            toast.success("Success", { description: securityState.message });
        } else {
            toast.error("Error", { description: securityState.message });
        }
    }
}, [securityState, router]);
```

Append the Security Policy card after the closing `</div>` of the Suspense Accounts card (before the final `</div>` that closes the `grid gap-6` container):

```tsx
<Card>
    <CardHeader>
        <CardTitle>Security Policy</CardTitle>
        <CardDescription>
            Configure password rotation requirements for all admin users.
        </CardDescription>
    </CardHeader>
    <CardContent>
        <form action={securityAction} className="space-y-4">
            <div className="grid w-full max-w-sm items-center gap-1.5">
                <Label htmlFor="password_expiry_days">
                    Password Expiry (days)
                </Label>
                <Input
                    type="number"
                    id="password_expiry_days"
                    name="password_expiry_days"
                    min={0}
                    defaultValue={passwordExpiryDays}
                />
                <p className="text-xs text-muted-foreground">
                    Set to 0 to disable password expiry.
                </p>
            </div>
            <Button type="submit" disabled={isSecurityPending}>
                {isSecurityPending ? "Saving..." : "Save Security Policy"}
            </Button>
        </form>
    </CardContent>
</Card>
```

- [ ] **Step 3: Type-check**

```bash
npx tsc --noEmit 2>&1 | head -10
```

Expected: no output.

- [ ] **Step 4: Run full test suite**

```bash
npx vitest run
```

Expected: all tests pass (no regressions).

- [ ] **Step 5: Commit**

```bash
git add app/\(dashboard\)/system/settings/actions.ts \
        app/\(dashboard\)/system/settings/settings-form.tsx \
        app/\(dashboard\)/system/settings/page.tsx
git commit -m "feat: add Security Policy settings card with password expiry configuration"
```

---

## Self-Review

**Spec coverage:**

| Spec requirement | Task |
|---|---|
| `passwordChangedAt` on AdminWebUser | Task 1 |
| `AdminWebPasswordHistory` model | Task 1 |
| `password_expiry_days` config key | Task 9 |
| `getPasswordExpiryDays()` helper | Task 2 |
| `passwordExpired` JWT claim | Task 2, 5 |
| `updatePasswordWithHistory` utility | Task 3 |
| History check (last 3, reuse rejection) | Task 3 |
| History pruning (keep 3) | Task 3 |
| Wire utility into existing change paths | Task 4 |
| Login expiry check — REST route | Task 5 |
| Login expiry check — GraphQL resolver | Task 5 |
| Login page redirect on expired | Task 5 |
| Root middleware gate | Task 6 |
| Force-change API route | Task 7 |
| Force-change page with current password verify | Task 8 |
| Settings card + server action | Task 9 |
| Maker-checker for policy setting | Task 9 |
| `system_config` permission guard | Task 9 (via `SYSTEM_SETTINGS_UPDATE`) |

All requirements covered.

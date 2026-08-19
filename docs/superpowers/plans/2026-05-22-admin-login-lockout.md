# Admin Login Lockout Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Lock admin accounts after 3 consecutive wrong password attempts, requiring an admin to unlock via maker/checker approval before the user can log in again.

**Architecture:** Two new columns on `AdminWebUser` (`failedLoginAttempts`, `lockedAt`) drive all behaviour. The login route increments/clears the counter; a new `adminWebUnlockUser` GraphQL mutation (guarded by maker/checker) is the only unlock path. No self-recovery via password reset.

**Tech Stack:** Next.js App Router, Prisma (PostgreSQL), GraphQL Yoga, Vitest, Apollo Client (UI)

---

## File Map

| File | Change |
|---|---|
| `prisma/schema.prisma` | Add `failedLoginAttempts`, `lockedAt` to `AdminWebUser` |
| `lib/approval/types.ts` | Add `ADMIN_USER_UNLOCK` enum value |
| `lib/audit/audit-types.ts` | Add `ADMIN_USER_LOCKED`, `ADMIN_USER_UNLOCKED` enum values |
| `lib/graphql/schema/typeDefs/admin.ts` | Expose new fields; add `adminWebUnlockUser` mutation |
| `lib/graphql/schema/resolvers/adminWebUser.ts` | Add `adminWebUnlockUser` resolver |
| `app/api/auth/login/route.ts` | Lock check, counter increment, lock on 3rd failure |
| `app/api/auth/forgot-password/route.ts` | Silently skip locked accounts |
| `app/(dashboard)/admin-users/page.tsx` | Locked badge + Unlock action button |
| `__tests__/app/api/auth/login-lockout.test.ts` | Create — login lockout tests |
| `__tests__/app/api/auth/forgot-password-lockout.test.ts` | Create — forgot-password locked account test |

---

### Task 1: Prisma schema — add lockout columns

**Files:**
- Modify: `prisma/schema.prisma`

- [ ] **Step 1: Add fields to AdminWebUser model**

In `prisma/schema.prisma`, find the `model AdminWebUser` block and add two lines after the `passwordChangedAt` field:

```prisma
  failedLoginAttempts  Int       @default(0) @map("failed_login_attempts")
  lockedAt             DateTime?             @map("locked_at")
```

Full updated model (relevant section):

```prisma
model AdminWebUser {
  id                  Int       @id @default(autoincrement())
  email               String    @unique @db.Text
  passwordHash        String    @db.Text
  name                String?   @db.Text
  isActive            Boolean   @default(true)
  roleId              Int?      @map("role_id")
  passwordChangedAt   DateTime? @map("password_changed_at")
  failedLoginAttempts Int       @default(0) @map("failed_login_attempts")
  lockedAt            DateTime?             @map("locked_at")
  createdAt           DateTime  @default(now()) @map("created_at")
  updatedAt           DateTime  @updatedAt @map("updated_at")
  // ... relations unchanged
}
```

- [ ] **Step 2: Generate and apply migration**

```bash
cd /home/jimmy/projects/projects/active/fdh-bank-backend
npx prisma migrate dev --name admin_login_lockout
```

Expected output ends with:
```
The following migration(s) have been created and applied from new schema changes:
migrations/YYYYMMDDHHMMSS_admin_login_lockout/migration.sql
```

- [ ] **Step 3: Verify generated SQL**

```bash
cat prisma/migrations/$(ls prisma/migrations | grep admin_login_lockout)/migration.sql
```

Expected output:
```sql
ALTER TABLE "admin_web_users" ADD COLUMN "failed_login_attempts" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "admin_web_users" ADD COLUMN "locked_at" TIMESTAMP(3);
```

- [ ] **Step 4: Commit**

```bash
git add prisma/schema.prisma prisma/migrations/
git commit -m "feat: add failed_login_attempts and locked_at to admin_web_users"
```

---

### Task 2: Add approval type and audit events

**Files:**
- Modify: `lib/approval/types.ts`
- Modify: `lib/audit/audit-types.ts`

- [ ] **Step 1: Add ADMIN_USER_UNLOCK to approval types**

In `lib/approval/types.ts`, find the existing admin user entries:

```ts
ADMIN_USER_CREATE = "ADMIN_USER_CREATE",
ADMIN_USER_UPDATE = "ADMIN_USER_UPDATE",
ADMIN_USER_DELETE = "ADMIN_USER_DELETE",
ADMIN_USER_BRANCH_ASSIGN = "ADMIN_USER_BRANCH_ASSIGN",
```

Add after `ADMIN_USER_BRANCH_ASSIGN`:

```ts
ADMIN_USER_UNLOCK = "ADMIN_USER_UNLOCK",
```

- [ ] **Step 2: Add audit event types**

In `lib/audit/audit-types.ts`, find the existing admin user audit events:

```ts
ADMIN_USER_CREATED = 'admin.user_created',
ADMIN_USER_UPDATED = 'admin.user_updated',
ADMIN_USER_DELETED = 'admin.user_deleted',
```

Add after `ADMIN_USER_DELETED`:

```ts
ADMIN_USER_LOCKED   = 'admin.user_locked',
ADMIN_USER_UNLOCKED = 'admin.user_unlocked',
```

- [ ] **Step 3: Commit**

```bash
git add lib/approval/types.ts lib/audit/audit-types.ts
git commit -m "feat: add ADMIN_USER_UNLOCK approval type and lockout audit events"
```

---

### Task 3: GraphQL typeDefs — expose fields and mutation

**Files:**
- Modify: `lib/graphql/schema/typeDefs/admin.ts`

- [ ] **Step 1: Add fields to AdminWebUser type**

In `lib/graphql/schema/typeDefs/admin.ts`, find `type AdminWebUser` and add two fields:

```graphql
type AdminWebUser {
  id: ID!
  email: String!
  name: String
  isActive: Boolean!
  roleId: Int
  role: Role
  createdAt: String!
  updatedAt: String!
  approvalLock: EntityLock
  branches: [BranchLocation!]!
  lockedAt: String
  failedLoginAttempts: Int!
}
```

- [ ] **Step 2: Add mutation**

Find the `type Mutation` block in the same file and add alongside the other admin user mutations:

```graphql
adminWebUnlockUser(id: ID!): AdminWebUser!
```

- [ ] **Step 3: Expose fields in resolver mapping**

In `lib/graphql/schema/resolvers/adminWebUser.ts`, find the `adminWebUpdateUser` resolver return statement (around line 551). Confirm the resolver already spreads all model fields with `...user`. If not, ensure `lockedAt` and `failedLoginAttempts` are returned explicitly.

The existing pattern in `adminWebUpdateUser` is:
```ts
const user = await prisma.adminWebUser.update({ ... });
// returns user directly with toISOString on dates
```

No changes needed to the return shape — Prisma will include the new columns automatically.

- [ ] **Step 4: Commit**

```bash
git add lib/graphql/schema/typeDefs/admin.ts
git commit -m "feat: expose lockedAt and failedLoginAttempts on AdminWebUser; add adminWebUnlockUser mutation"
```

---

### Task 4: Unlock resolver with maker/checker

**Files:**
- Modify: `lib/graphql/schema/resolvers/adminWebUser.ts`

- [ ] **Step 1: Add adminWebUnlockUser resolver**

In `lib/graphql/schema/resolvers/adminWebUser.ts`, inside the `Mutation` object, add after the `adminWebUpdateUser` resolver:

```ts
async adminWebUnlockUser(
  _parent: unknown,
  args: { id: string },
  ctx: GraphQLContext,
) {
  await requireAdminPermission(ctx, "admin_users", "update");

  await assertEntityNotLocked("AdminWebUser", args.id);

  const approvalCheck = await checkApprovalRequired(
    ApprovalRequestType.ADMIN_USER_UNLOCK,
    args,
    ctx.adminUserId?.toString() ?? "",
    ctx.adminUser?.name ?? null,
    ctx.adminUser?.email ?? "",
    "AdminWebUser",
    args.id
  );

  if (approvalCheck.approvalRequired) {
    throw new GraphQLError(approvalCheck.message!, {
      extensions: {
        code: "APPROVAL_REQUIRED",
        requestId: approvalCheck.approvalRequest._id.toString(),
      },
    });
  }

  const userId = parseInt(args.id, 10);

  const user = await prisma.adminWebUser.update({
    where: { id: userId },
    data: { failedLoginAttempts: 0, lockedAt: null },
    include: { role: true },
  });

  await auditLogger.log({
    eventType: AuditEventType.ADMIN_USER_UNLOCKED,
    userId: ctx.adminUserId || ctx.adminUser?.id,
    username: ctx.adminUser?.email,
    userType: AuditUserType.ADMIN,
    action: "unlock",
    entityType: "admin_user",
    entityId: user.id.toString(),
    entityName: user.email,
    status: AuditStatus.SUCCESS,
    details: {},
  });

  return {
    ...user,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
    lockedAt: user.lockedAt?.toISOString() ?? null,
  };
},
```

- [ ] **Step 2: Commit**

```bash
git add lib/graphql/schema/resolvers/adminWebUser.ts
git commit -m "feat: add adminWebUnlockUser resolver with maker/checker guard"
```

---

### Task 5: Login route — lockout logic

**Files:**
- Modify: `app/api/auth/login/route.ts`
- Create: `__tests__/app/api/auth/login-lockout.test.ts`

- [ ] **Step 1: Write failing tests**

Create `__tests__/app/api/auth/login-lockout.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    adminWebUser: {
      findFirst: vi.fn(),
      update: vi.fn(),
    },
  },
}));

vi.mock("bcryptjs", () => ({
  default: { compare: vi.fn() },
}));

vi.mock("@/lib/auth/jwt", () => ({
  generateToken: vi.fn(() => "mock-token"),
}));

vi.mock("@/lib/services/configuration-service", () => ({
  ConfigurationService: { getPasswordExpiryDays: vi.fn().mockResolvedValue(0) },
}));

vi.mock("@/lib/audit", () => ({
  auditLogger: { log: vi.fn() },
  AuditEventType: {
    ADMIN_USER_LOCKED: "admin.user_locked",
    ADMIN_LOGIN: "admin.login",
    ADMIN_LOGIN_FAILED: "admin.login_failed",
  },
  AuditUserType: { ADMIN: "ADMIN" },
  AuditStatus: { SUCCESS: "SUCCESS", FAILURE: "FAILURE" },
}));

import { POST } from "@/app/api/auth/login/route";
import { prisma } from "@/lib/db/prisma";
import bcrypt from "bcryptjs";

function makeRequest(body: object) {
  return new NextRequest("http://localhost/api/auth/login", {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
  });
}

const baseUser = {
  id: 1,
  email: "admin@example.com",
  name: "Admin",
  passwordHash: "hashed",
  isActive: true,
  lockedAt: null,
  failedLoginAttempts: 0,
  passwordChangedAt: new Date(),
};

beforeEach(() => vi.clearAllMocks());

describe("POST /api/auth/login — lockout", () => {
  it("returns 401 with locked message when lockedAt is set", async () => {
    (prisma.adminWebUser.findFirst as any).mockResolvedValue({
      ...baseUser,
      lockedAt: new Date(),
    });

    const res = await POST(makeRequest({ email: "admin@example.com", password: "any" }));
    const body = await res.json();

    expect(res.status).toBe(401);
    expect(body.error).toBe(
      "Account locked. Please contact your administrator."
    );
    expect(prisma.adminWebUser.update).not.toHaveBeenCalled();
  });

  it("increments failedLoginAttempts on wrong password (below threshold)", async () => {
    (prisma.adminWebUser.findFirst as any).mockResolvedValue({
      ...baseUser,
      failedLoginAttempts: 1,
    });
    (bcrypt.compare as any).mockResolvedValue(false);
    (prisma.adminWebUser.update as any).mockResolvedValue({});

    const res = await POST(makeRequest({ email: "admin@example.com", password: "wrong" }));
    const body = await res.json();

    expect(res.status).toBe(401);
    expect(body.error).toBe("Invalid email or password");
    expect(prisma.adminWebUser.update).toHaveBeenCalledWith({
      where: { id: 1 },
      data: { failedLoginAttempts: 2 },
    });
  });

  it("locks account and returns locked message on 3rd wrong attempt", async () => {
    (prisma.adminWebUser.findFirst as any).mockResolvedValue({
      ...baseUser,
      failedLoginAttempts: 2,
    });
    (bcrypt.compare as any).mockResolvedValue(false);
    (prisma.adminWebUser.update as any).mockResolvedValue({});

    const res = await POST(makeRequest({ email: "admin@example.com", password: "wrong" }));
    const body = await res.json();

    expect(res.status).toBe(401);
    expect(body.error).toBe(
      "Account locked. Please contact your administrator."
    );
    expect(prisma.adminWebUser.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 1 },
        data: expect.objectContaining({
          failedLoginAttempts: 3,
          lockedAt: expect.any(Date),
        }),
      })
    );
  });

  it("resets counter and clears lockedAt on successful login", async () => {
    (prisma.adminWebUser.findFirst as any).mockResolvedValue({
      ...baseUser,
      failedLoginAttempts: 2,
    });
    (bcrypt.compare as any).mockResolvedValue(true);
    (prisma.adminWebUser.update as any).mockResolvedValue({});

    const res = await POST(makeRequest({ email: "admin@example.com", password: "correct" }));

    expect(res.status).toBe(200);
    expect(prisma.adminWebUser.update).toHaveBeenCalledWith({
      where: { id: 1 },
      data: { failedLoginAttempts: 0, lockedAt: null },
    });
  });
});
```

- [ ] **Step 2: Run tests — verify they fail**

```bash
cd /home/jimmy/projects/projects/active/fdh-bank-backend
npx vitest run __tests__/app/api/auth/login-lockout.test.ts
```

Expected: 4 FAIL (lockout logic not yet implemented)

- [ ] **Step 3: Update login route**

Replace `app/api/auth/login/route.ts` with:

```ts
import { AuditStatus, AuditUserType, auditLogger, AuditEventType } from "@/lib/audit";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import bcrypt from "bcryptjs";
import { generateToken } from "@/lib/auth/jwt";
import { ConfigurationService } from "@/lib/services/configuration-service";

const MAX_FAILED_ATTEMPTS = 3;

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
      console.warn("Admin login failed: user inactive", { userId: user.id });
      return NextResponse.json(
        { error: "Account is not active" },
        { status: 401 }
      );
    }

    if (user.lockedAt) {
      console.warn("Admin login failed: account locked", { userId: user.id });
      return NextResponse.json(
        { error: "Account locked. Please contact your administrator." },
        { status: 401 }
      );
    }

    const isValidPassword = await bcrypt.compare(password, user.passwordHash);

    if (!isValidPassword) {
      const newCount = user.failedLoginAttempts + 1;

      if (newCount >= MAX_FAILED_ATTEMPTS) {
        await prisma.adminWebUser.update({
          where: { id: user.id },
          data: { failedLoginAttempts: newCount, lockedAt: new Date() },
        });
        auditLogger.log({
          eventType: AuditEventType.ADMIN_USER_LOCKED,
          userId: user.id,
          username: user.email,
          userType: AuditUserType.ADMIN,
          action: "lock",
          entityType: "admin_user",
          entityId: user.id.toString(),
          entityName: user.email,
          status: AuditStatus.SUCCESS,
          details: { reason: "max_failed_attempts" },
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

      console.warn("Admin login failed: invalid password", { userId: user.id });
      return NextResponse.json(
        { error: "Invalid email or password" },
        { status: 401 }
      );
    }

    // Successful login — reset lockout state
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
        user: { id: user.id, email: user.email, name: user.name },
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

- [ ] **Step 4: Run tests — verify they pass**

```bash
npx vitest run __tests__/app/api/auth/login-lockout.test.ts
```

Expected: 4 PASS

- [ ] **Step 5: Commit**

```bash
git add app/api/auth/login/route.ts __tests__/app/api/auth/login-lockout.test.ts
git commit -m "feat: lock admin account after 3 failed login attempts"
```

---

### Task 6: Forgot-password — skip locked accounts

**Files:**
- Modify: `app/api/auth/forgot-password/route.ts`
- Create: `__tests__/app/api/auth/forgot-password-lockout.test.ts`

- [ ] **Step 1: Write failing test**

Create `__tests__/app/api/auth/forgot-password-lockout.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    adminWebUser: { findUnique: vi.fn() },
    adminWebPasswordResetToken: {
      deleteMany: vi.fn(),
      create: vi.fn(),
    },
  },
}));

vi.mock("@/lib/services/email", () => ({
  emailService: { sendEmail: vi.fn() },
}));

import { POST } from "@/app/api/auth/forgot-password/route";
import { prisma } from "@/lib/db/prisma";

function makeRequest(body: object) {
  return new NextRequest("http://localhost/api/auth/forgot-password", {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
  });
}

beforeEach(() => vi.clearAllMocks());

describe("POST /api/auth/forgot-password — locked accounts", () => {
  it("returns generic success without sending email when account is locked", async () => {
    (prisma.adminWebUser.findUnique as any).mockResolvedValue({
      id: 1,
      email: "admin@example.com",
      name: "Admin",
      isActive: true,
      lockedAt: new Date(),
    });

    const res = await POST(makeRequest({ email: "admin@example.com" }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.message).toBe("If an account exists, a reset link has been sent.");
    expect(prisma.adminWebPasswordResetToken.create).not.toHaveBeenCalled();
  });

  it("sends reset email normally for active unlocked account", async () => {
    (prisma.adminWebUser.findUnique as any).mockResolvedValue({
      id: 1,
      email: "admin@example.com",
      name: "Admin",
      isActive: true,
      lockedAt: null,
    });
    (prisma.adminWebPasswordResetToken.deleteMany as any).mockResolvedValue({});
    (prisma.adminWebPasswordResetToken.create as any).mockResolvedValue({ token: "tok" });

    const res = await POST(makeRequest({ email: "admin@example.com" }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(prisma.adminWebPasswordResetToken.create).toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run tests — verify they fail**

```bash
npx vitest run __tests__/app/api/auth/forgot-password-lockout.test.ts
```

Expected: test 1 FAIL (locked account still processes reset), test 2 PASS

- [ ] **Step 3: Add locked account check to forgot-password route**

In `app/api/auth/forgot-password/route.ts`, after the existing `if (!user.isActive)` block, add:

```ts
// Silently skip locked accounts — lockout can only be cleared by an admin
if (user.lockedAt) {
  return NextResponse.json({
    message: "If an account exists, a reset link has been sent.",
  });
}
```

- [ ] **Step 4: Run tests — verify they pass**

```bash
npx vitest run __tests__/app/api/auth/forgot-password-lockout.test.ts
```

Expected: 2 PASS

- [ ] **Step 5: Run full test suite**

```bash
npx vitest run
```

Expected: all existing tests still pass

- [ ] **Step 6: Commit**

```bash
git add app/api/auth/forgot-password/route.ts __tests__/app/api/auth/forgot-password-lockout.test.ts
git commit -m "feat: skip locked accounts in forgot-password flow"
```

---

### Task 7: Admin UI — locked badge and unlock button

**Files:**
- Modify: `app/(dashboard)/admin-users/page.tsx`

- [ ] **Step 1: Add LockOpen to lucide-react imports**

Find the existing import at the top of `app/(dashboard)/admin-users/page.tsx`:

```ts
import { Plus, Mail, Calendar, Key, Shield, MapPin } from "lucide-react";
```

Replace with:

```ts
import { Plus, Mail, Calendar, Key, Shield, MapPin, LockOpen } from "lucide-react";
```

- [ ] **Step 2: Add lockedAt and failedLoginAttempts to GraphQL query**

Find `ADMIN_WEB_USERS_QUERY` and add the two fields inside `data { ... }`:

```graphql
const ADMIN_WEB_USERS_QUERY = gql`
  query GetAdminWebUsers($page: Int, $pageSize: Int, $search: String) {
    adminWebUsers(page: $page, pageSize: $pageSize, search: $search) {
      data {
        id
        email
        name
        isActive
        createdAt
        roleId
        lockedAt
        failedLoginAttempts
        role {
          id
          name
        }
        approvalLock {
          requestId
          type
          currentLevel
          requiredLevels
          status
        }
        branches {
          id
          name
        }
      }
      pagination {
        page
        pageSize
        total
        totalPages
      }
    }
  }
`;
```

- [ ] **Step 3: Add unlock mutation**

After the existing `ADMIN_WEB_SEND_PASSWORD_RESET_LINK_MUTATION`, add:

```ts
const ADMIN_WEB_UNLOCK_USER_MUTATION = gql`
  mutation UnlockAdminWebUser($id: ID!) {
    adminWebUnlockUser(id: $id) {
      id
      lockedAt
      failedLoginAttempts
    }
  }
`;
```

- [ ] **Step 4: Update AdminUser interface**

Find the `AdminUser` interface (around line 191) and add two fields:

```ts
interface AdminUser {
  id: number;
  email: string;
  name?: string;
  isActive: boolean;
  roleId?: number;
  role?: { id: number; name: string };
  createdAt: string;
  lockedAt?: string;
  failedLoginAttempts: number;
  approvalLock?: {
    requestId: string;
    type: string;
    currentLevel: number;
    requiredLevels: number;
    status: string;
  };
  branches?: { id: number; name: string }[];
}
```

- [ ] **Step 5: Wire up unlock mutation**

Inside the component function, after the existing `useApprovalMutation` calls, add:

```ts
const [unlockUser] = useApprovalMutation(ADMIN_WEB_UNLOCK_USER_MUTATION, {
  checkSuccess: (data) => data?.adminWebUnlockUser?.id != null,
  onSuccess: () => {
    toast.success("Account unlocked successfully");
    refetchUsers();
  },
});

const handleUnlock = (userId: number, userName?: string) => {
  unlockUser({ variables: { id: String(userId) } });
};
```

- [ ] **Step 6: Add Locked badge to status column**

Find the column definition that renders `isActive` status (search for the column with `isActive` in the accessor). Add a Locked badge alongside the existing status display:

```tsx
{
  id: "status",
  header: "Status",
  accessor: (user) => (
    <div className="flex flex-col items-center gap-1">
      <StatusBadge status={user.isActive ? "active" : "inactive"} />
      {user.lockedAt && (
        <Badge variant="destructive" className="text-xs">
          Locked
        </Badge>
      )}
    </div>
  ),
  alignCenter: true,
},
```

- [ ] **Step 7: Add Unlock button to actions column**

In the actions column accessor, inside `<ApprovalGuardedActions>`, add the unlock button after the existing Reset Password button, conditionally shown only when `lockedAt` is set:

```tsx
{user.lockedAt && (
  <FdhActionButton
    type="button"
    variant="destructive"
    size="sm"
    onClick={() => handleUnlock(user.id, user.name)}
    title="Unlock Account"
  >
    <LockOpen className="mr-2 h-4 w-4" />
    Unlock
  </FdhActionButton>
)}
```

- [ ] **Step 8: Build check**

```bash
cd /home/jimmy/projects/projects/active/fdh-bank-backend
npm run build 2>&1 | tail -20
```

Expected: build completes with no TypeScript errors

- [ ] **Step 9: Commit**

```bash
git add app/(dashboard)/admin-users/page.tsx
git commit -m "feat: show locked badge and unlock action on admin users list"
```

---

### Task 8: Push

- [ ] **Step 1: Run full test suite one final time**

```bash
npx vitest run
```

Expected: all tests pass

- [ ] **Step 2: Push**

```bash
git push
```

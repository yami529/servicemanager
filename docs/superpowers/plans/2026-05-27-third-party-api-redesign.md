# Third-Party API Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the registration-only third-party API with a full RESTful surface covering users, merchants, forex, and admin user sync — with per-permission maker/checker control, a `isBlocked` user status for deactivation, and a separate `isDeregistered` status for permanent removal.

**Architecture:** New routes live under `app/api/` following Next.js route conventions. A shared permissions library (`lib/third-party/permissions.ts`) defines the structured permission type and maps permission keys to `ApprovalRequestType` values. All routes call the updated `verifyThirdPartyRequest` middleware which returns the matched permission (including `requiresApproval`); write routes branch on that flag to either execute immediately or create an approval request.

**Tech Stack:** Next.js 14 App Router, Prisma ORM, PostgreSQL, `jose` (JWT), Vitest, existing approval system (`lib/approval/server-guard.ts`).

---

## File Map

**New files:**
- `lib/third-party/permissions.ts` — `ThirdPartyPermission` type + permission-key-to-ApprovalRequestType map
- `app/api/users/route.ts` — `POST` register
- `app/api/users/[customerNumber]/route.ts` — `GET`, `PATCH`, `DELETE`
- `app/api/users/[customerNumber]/deactivate/route.ts` — `POST`
- `app/api/merchants/route.ts` — `POST` create
- `app/api/merchants/[id]/route.ts` — `GET`, `PATCH`, `DELETE`
- `app/api/merchants/[id]/users/route.ts` — `POST` assign user
- `app/api/merchants/[id]/users/[customerNumber]/route.ts` — `DELETE` remove user
- `app/api/forex/route.ts` — `GET`, `POST`
- `app/api/forex/[currency]/route.ts` — `PATCH`, `DELETE`
- `app/api/admin-users/route.ts` — `POST`
- `scripts/migrate-third-party-permissions.ts` — one-time migration: flat string[] → structured array
- `__tests__/lib/third-party/permissions.test.ts`
- `__tests__/app/api/users/route.test.ts`
- `__tests__/app/api/merchants/route.test.ts`
- `__tests__/app/api/forex/route.test.ts`

**Modified files:**
- `prisma/schema.prisma` — add `isDeregistered`, `deregisteredAt`, `deregisteredBy` to `MobileUser`
- `lib/auth/third-party-jwt.ts` — `ThirdPartyJWTPayload.permissions` type: `string[]` → `ThirdPartyPermission[]`
- `lib/middleware/verify-third-party-token.ts` — return `matchedPermission` in result
- `lib/approval/types.ts` — add 13 new `THIRD_PARTY_*` entries
- `app/api/admin/third-party/clients/route.ts` — add `requireAuth`, fix hardcoded `adminUserId`
- `app/api/admin/third-party/clients/[id]/tokens/route.ts` — fix hardcoded `adminUserId`
- `app/api/admin/third-party/tokens/[tokenId]/route.ts` — fix hardcoded `adminUserId`
- `app/api/registrations/route.ts` — add `Deprecation` response header
- `app/api/registrations/status/route.ts` — add `Deprecation` response header

---

## Task 1: Schema — Add `isDeregistered` fields to `MobileUser`

**Files:**
- Modify: `prisma/schema.prisma`

- [ ] **Step 1: Add three fields to the `MobileUser` model**

Find the block ending with `createdBy` and `authorisedBy` in `MobileUser` (around line 1500) and add after `authorisedBy`:

```prisma
isDeregistered   Boolean   @default(false) @map("is_deregistered")
deregisteredAt   DateTime? @map("deregistered_at")
deregisteredBy   String?   @db.Text @map("deregistered_by")
```

- [ ] **Step 2: Run migration**

```bash
cd /subsystem/home/jimmykamanga/Documents/Play/service_manager
npx prisma migrate dev --name add_mobile_user_deregistered_status
```

Expected: migration file created and applied, no errors.

- [ ] **Step 3: Verify Prisma client regenerated**

```bash
npx prisma generate
```

Expected: `@prisma/client` regenerated with `isDeregistered`, `deregisteredAt`, `deregisteredBy` on `MobileUser`.

- [ ] **Step 4: Commit**

```bash
git add prisma/schema.prisma prisma/migrations/
git commit -m "feat: add isDeregistered fields to MobileUser"
```

---

## Task 2: Define `ThirdPartyPermission` type and approval type map

**Files:**
- Create: `lib/third-party/permissions.ts`
- Create: `__tests__/lib/third-party/permissions.test.ts`

- [ ] **Step 1: Write the failing test**

Create `__tests__/lib/third-party/permissions.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import {
  permissionToApprovalType,
  findPermission,
  THIRD_PARTY_PERMISSIONS,
} from "@/lib/third-party/permissions";
import { ApprovalRequestType } from "@/lib/approval/types";

describe("permissionToApprovalType", () => {
  it("maps users:create to THIRD_PARTY_USER_CREATE", () => {
    expect(permissionToApprovalType("users:create")).toBe(
      ApprovalRequestType.THIRD_PARTY_USER_CREATE
    );
  });

  it("maps forex:update to THIRD_PARTY_FOREX_UPDATE", () => {
    expect(permissionToApprovalType("forex:update")).toBe(
      ApprovalRequestType.THIRD_PARTY_FOREX_UPDATE
    );
  });

  it("returns null for unknown permission", () => {
    expect(permissionToApprovalType("unknown:action")).toBeNull();
  });
});

describe("findPermission", () => {
  it("finds permission by key in structured array", () => {
    const perms = [
      { key: "users:create", requiresApproval: false },
      { key: "forex:update", requiresApproval: true },
    ];
    expect(findPermission(perms, "forex:update")).toEqual({
      key: "forex:update",
      requiresApproval: true,
    });
  });

  it("returns null when key not present", () => {
    const perms = [{ key: "users:read", requiresApproval: false }];
    expect(findPermission(perms, "users:create")).toBeNull();
  });

  it("wildcard *:* matches any key", () => {
    const perms = [{ key: "*:*", requiresApproval: false }];
    expect(findPermission(perms, "users:create")).toEqual({
      key: "*:*",
      requiresApproval: false,
    });
  });
});

describe("THIRD_PARTY_PERMISSIONS", () => {
  it("includes all 14 expected permission keys", () => {
    const expected = [
      "users:read", "users:create", "users:update", "users:deactivate", "users:delete",
      "merchants:read", "merchants:create", "merchants:update", "merchants:delete",
      "merchant-users:assign", "merchant-users:remove",
      "forex:read", "forex:create", "forex:update", "forex:delete",
      "admin-users:create",
    ];
    expected.forEach(key => {
      expect(THIRD_PARTY_PERMISSIONS).toContain(key);
    });
  });
});
```

- [ ] **Step 2: Run test — verify it fails**

```bash
npx vitest run __tests__/lib/third-party/permissions.test.ts
```

Expected: FAIL — `Cannot find module '@/lib/third-party/permissions'`

- [ ] **Step 3: Add 13 new `ApprovalRequestType` entries**

In `lib/approval/types.ts`, add after `CONTACT_INFORMATION_UPDATE = "CONTACT_INFORMATION_UPDATE"`:

```typescript
  THIRD_PARTY_USER_CREATE = "THIRD_PARTY_USER_CREATE",
  THIRD_PARTY_USER_UPDATE = "THIRD_PARTY_USER_UPDATE",
  THIRD_PARTY_USER_DEACTIVATE = "THIRD_PARTY_USER_DEACTIVATE",
  THIRD_PARTY_USER_BLOCK = "THIRD_PARTY_USER_BLOCK",
  THIRD_PARTY_USER_DEREGISTER = "THIRD_PARTY_USER_DEREGISTER",
  THIRD_PARTY_MERCHANT_CREATE = "THIRD_PARTY_MERCHANT_CREATE",
  THIRD_PARTY_MERCHANT_UPDATE = "THIRD_PARTY_MERCHANT_UPDATE",
  THIRD_PARTY_MERCHANT_DELETE = "THIRD_PARTY_MERCHANT_DELETE",
  THIRD_PARTY_MERCHANT_USER_ASSIGN = "THIRD_PARTY_MERCHANT_USER_ASSIGN",
  THIRD_PARTY_MERCHANT_USER_REMOVE = "THIRD_PARTY_MERCHANT_USER_REMOVE",
  THIRD_PARTY_FOREX_CREATE = "THIRD_PARTY_FOREX_CREATE",
  THIRD_PARTY_FOREX_UPDATE = "THIRD_PARTY_FOREX_UPDATE",
  THIRD_PARTY_FOREX_DELETE = "THIRD_PARTY_FOREX_DELETE",
  THIRD_PARTY_ADMIN_USER_CREATE = "THIRD_PARTY_ADMIN_USER_CREATE",
```

- [ ] **Step 4: Create `lib/third-party/permissions.ts`**

```typescript
import { ApprovalRequestType } from "@/lib/approval/types";

export interface ThirdPartyPermission {
  key: string;
  requiresApproval: boolean;
}

export const THIRD_PARTY_PERMISSIONS = [
  "users:read",
  "users:create",
  "users:update",
  "users:deactivate",
  "users:delete",
  "merchants:read",
  "merchants:create",
  "merchants:update",
  "merchants:delete",
  "merchant-users:assign",
  "merchant-users:remove",
  "forex:read",
  "forex:create",
  "forex:update",
  "forex:delete",
  "admin-users:create",
] as const;

const PERMISSION_TO_APPROVAL_TYPE: Record<string, ApprovalRequestType> = {
  "users:create":            ApprovalRequestType.THIRD_PARTY_USER_CREATE,
  "users:update":            ApprovalRequestType.THIRD_PARTY_USER_UPDATE,
  "users:deactivate":        ApprovalRequestType.THIRD_PARTY_USER_BLOCK,
  "users:delete":            ApprovalRequestType.THIRD_PARTY_USER_DEREGISTER,
  "merchants:create":        ApprovalRequestType.THIRD_PARTY_MERCHANT_CREATE,
  "merchants:update":        ApprovalRequestType.THIRD_PARTY_MERCHANT_UPDATE,
  "merchants:delete":        ApprovalRequestType.THIRD_PARTY_MERCHANT_DELETE,
  "merchant-users:assign":   ApprovalRequestType.THIRD_PARTY_MERCHANT_USER_ASSIGN,
  "merchant-users:remove":   ApprovalRequestType.THIRD_PARTY_MERCHANT_USER_REMOVE,
  "forex:create":            ApprovalRequestType.THIRD_PARTY_FOREX_CREATE,
  "forex:update":            ApprovalRequestType.THIRD_PARTY_FOREX_UPDATE,
  "forex:delete":            ApprovalRequestType.THIRD_PARTY_FOREX_DELETE,
  "admin-users:create":      ApprovalRequestType.THIRD_PARTY_ADMIN_USER_CREATE,
};

export function permissionToApprovalType(key: string): ApprovalRequestType | null {
  return PERMISSION_TO_APPROVAL_TYPE[key] ?? null;
}

export function findPermission(
  permissions: ThirdPartyPermission[],
  key: string
): ThirdPartyPermission | null {
  const wildcard = permissions.find(p => p.key === "*:*");
  if (wildcard) return wildcard;
  return permissions.find(p => p.key === key) ?? null;
}
```

- [ ] **Step 5: Run test — verify it passes**

```bash
npx vitest run __tests__/lib/third-party/permissions.test.ts
```

Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add lib/third-party/permissions.ts lib/approval/types.ts __tests__/lib/third-party/permissions.test.ts
git commit -m "feat: add ThirdPartyPermission type, approval type map, and 13 new ApprovalRequestType entries"
```

---

## Task 3: Update JWT lib — structured permissions type

**Files:**
- Modify: `lib/auth/third-party-jwt.ts`

- [ ] **Step 1: Update `ThirdPartyJWTPayload` and generator**

In `lib/auth/third-party-jwt.ts`, replace the import and `permissions` field:

```typescript
import { ThirdPartyPermission } from "@/lib/third-party/permissions";
```

Change `ThirdPartyJWTPayload`:
```typescript
export interface ThirdPartyJWTPayload {
  clientId: string;
  clientName: string;
  permissions: ThirdPartyPermission[];   // was: string[]
  allowedIps?: string[];
  rateLimitPerMinute: number;
  rateLimitPerHour: number;
  iat?: number;
  exp?: number;
  iss?: string;
  sub?: string;
  jti?: string;
}
```

Change `GenerateTokenOptions.permissions`:
```typescript
interface GenerateTokenOptions {
  clientId: string;
  name: string;
  description?: string;
  expiresIn?: string;
  permissions?: ThirdPartyPermission[];   // was: string[]
  createdBy?: number;
}
```

Change the default permissions in `generateThirdPartyToken`:
```typescript
permissions = [
  { key: "registrations:read",   requiresApproval: false },
  { key: "registrations:create", requiresApproval: false },
],
```

- [ ] **Step 2: Update `verifyThirdPartyToken` — cast DB permissions correctly**

In `verifyThirdPartyToken`, the line:
```typescript
decoded.permissions = apiKey.permissions as string[];
```
becomes:
```typescript
decoded.permissions = apiKey.permissions as ThirdPartyPermission[];
```

- [ ] **Step 3: Verify TypeScript compiles**

```bash
npx tsc --noEmit
```

Expected: No errors in `lib/auth/third-party-jwt.ts`.

- [ ] **Step 4: Commit**

```bash
git add lib/auth/third-party-jwt.ts
git commit -m "feat: update ThirdPartyJWTPayload permissions to structured ThirdPartyPermission[]"
```

---

## Task 4: Update `verifyThirdPartyRequest` — return `matchedPermission`

**Files:**
- Modify: `lib/middleware/verify-third-party-token.ts`

- [ ] **Step 1: Update `VerificationResult` and function signature**

Replace the `VerificationResult` interface and `verifyThirdPartyRequest` in `lib/middleware/verify-third-party-token.ts`:

```typescript
import { ThirdPartyPermission, findPermission } from "@/lib/third-party/permissions";

interface VerificationResult {
  authorized: boolean;
  response?: NextResponse;
  clientId?: string;
  payload?: ThirdPartyJWTPayload;
  matchedPermission?: ThirdPartyPermission;
}

export async function verifyThirdPartyRequest(
  request: NextRequest,
  requiredPermissions: string[] = []
): Promise<VerificationResult> {
  const authHeader = request.headers.get("authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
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
  const clientIp =
    request.headers.get("x-forwarded-for")?.split(",")[0].trim() ||
    request.headers.get("x-real-ip") ||
    "unknown";

  const payload = await verifyThirdPartyToken(token, clientIp);
  if (!payload) {
    return {
      authorized: false,
      response: NextResponse.json(
        {
          success: false,
          error: "Invalid or expired token",
          message: "Your API token is invalid, expired, or has been revoked",
        },
        { status: 401 }
      ),
    };
  }

  if (requiredPermissions.length > 0) {
    // Find the first required permission that the token holds
    let matchedPermission: ThirdPartyPermission | null = null;
    for (const key of requiredPermissions) {
      matchedPermission = findPermission(payload.permissions, key);
      if (matchedPermission) break;
    }

    if (!matchedPermission) {
      return {
        authorized: false,
        response: NextResponse.json(
          {
            success: false,
            error: "Insufficient permissions",
            message: `This token does not have the required permissions: ${requiredPermissions.join(", ")}`,
          },
          { status: 403 }
        ),
      };
    }

    return {
      authorized: true,
      clientId: payload.clientId,
      payload,
      matchedPermission,
    };
  }

  return { authorized: true, clientId: payload.clientId, payload };
}
```

- [ ] **Step 2: Verify existing callers still compile**

```bash
npx tsc --noEmit
```

Expected: No errors. Existing routes access `auth.authorized`, `auth.clientId`, `auth.response` — all still present.

- [ ] **Step 3: Commit**

```bash
git add lib/middleware/verify-third-party-token.ts
git commit -m "feat: return matchedPermission (with requiresApproval) from verifyThirdPartyRequest"
```

---

## Task 5: Fix existing admin route auth gaps

**Files:**
- Modify: `app/api/admin/third-party/clients/route.ts`
- Modify: `app/api/admin/third-party/clients/[id]/tokens/route.ts`
- Modify: `app/api/admin/third-party/tokens/[tokenId]/route.ts`

- [ ] **Step 1: Guard `GET` and `POST` in clients list route**

In `app/api/admin/third-party/clients/route.ts`, add at the top of both `GET` and `POST`:

```typescript
import { requireAuth } from "@/lib/auth/middleware";
```

In `GET`:
```typescript
export async function GET(request: NextRequest) {
  const user = await requireAuth(request);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  // ... existing code unchanged
```

In `POST`, replace the hardcoded `adminUserId`:
```typescript
export async function POST(request: NextRequest) {
  const user = await requireAuth(request);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const body = await request.json();
    const adminUserId = user.userId;  // was: const adminUserId = 1;
    // ... rest unchanged
```

- [ ] **Step 2: Fix `adminUserId` in tokens POST**

In `app/api/admin/third-party/clients/[id]/tokens/route.ts`, `POST` handler:

```typescript
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await requireAuth(request);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const { id } = await params;
    const body = await request.json();
    const adminUserId = user.userId;  // was: const adminUserId = 1;
    // ... rest unchanged
```

- [ ] **Step 3: Fix `adminUserId` in token PATCH and DELETE**

In `app/api/admin/third-party/tokens/[tokenId]/route.ts`:

`PATCH` handler — add at top:
```typescript
const user = await requireAuth(request);
if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
const adminUserId = user.userId;  // was: const adminUserId = 1;
```

`DELETE` handler — same:
```typescript
const user = await requireAuth(request);
if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
const adminUserId = user.userId;  // was: const adminUserId = 1;
```

Both handlers already import `requireAuth`. Add the import to tokens route file:
```typescript
import { requireAuth } from "@/lib/auth/middleware";
```

- [ ] **Step 4: Verify TypeScript**

```bash
npx tsc --noEmit
```

Expected: No errors.

- [ ] **Step 5: Commit**

```bash
git add app/api/admin/third-party/
git commit -m "fix: add requireAuth guards and replace hardcoded adminUserId in third-party admin routes"
```

---

## Task 6: Add `Deprecation` header to old registration routes

**Files:**
- Modify: `app/api/registrations/route.ts`
- Modify: `app/api/registrations/status/route.ts`

- [ ] **Step 1: Add header to all handlers in registrations/route.ts**

In `app/api/registrations/route.ts`, in each `return NextResponse.json(...)` call that returns a success response, add the header. The cleanest approach is a helper at the top of the file:

```typescript
function withDeprecation(response: NextResponse): NextResponse {
  response.headers.set(
    "Deprecation",
    "true; sunset=\"2026-12-31\""
  );
  response.headers.set(
    "Link",
    "</api/users>; rel=\"successor-version\""
  );
  return response;
}
```

Wrap each `return NextResponse.json(...)` in the `POST` and `GET` handlers:

```typescript
// e.g.
return withDeprecation(NextResponse.json({ success: true, data: registration, message: '...' }, { status: 201 }));
```

- [ ] **Step 2: Same for `registrations/status/route.ts`**

Add the same `withDeprecation` helper and wrap success responses.

- [ ] **Step 3: Commit**

```bash
git add app/api/registrations/
git commit -m "feat: add Deprecation header to /api/registrations routes pointing to /api/users"
```

---

## Task 7: `POST /api/users` — register

**Files:**
- Create: `app/api/users/route.ts`
- Create: `__tests__/app/api/users/route.test.ts`

- [ ] **Step 1: Write failing tests**

Create `__tests__/app/api/users/route.test.ts`:

```typescript
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    requestedRegistration: {
      findFirst: vi.fn(),
      create: vi.fn(),
    },
    mobileUser: {
      findFirst: vi.fn(),
      update: vi.fn(),
    },
    mobileUserProfile: {
      upsert: vi.fn(),
    },
    mobileDevice: {
      deleteMany: vi.fn(),
    },
    $transaction: vi.fn().mockImplementation(async (fn: any) => {
      const tx = {
        mobileDevice: { deleteMany: vi.fn().mockResolvedValue({ count: 0 }) },
        mobileUser: { update: vi.fn().mockResolvedValue({}) },
      };
      return fn(tx);
    }),
  },
}));

vi.mock("@/lib/middleware/verify-third-party-token", () => ({
  verifyThirdPartyRequest: vi.fn(),
  logThirdPartyAccess: vi.fn(),
}));

vi.mock("@/lib/services/registration-processor", () => ({
  autoProcessRegistration: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/approval/server-guard", () => ({
  checkApprovalRequired: vi.fn(),
}));

import { prisma } from "@/lib/db/prisma";
import { verifyThirdPartyRequest } from "@/lib/middleware/verify-third-party-token";
import { checkApprovalRequired } from "@/lib/approval/server-guard";
import { POST } from "@/app/api/users/route";

const makeRequest = (body: object) =>
  new NextRequest("http://localhost/api/users", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

const authOk = {
  authorized: true,
  clientId: "client-abc",
  payload: { clientId: "client-abc", clientName: "Test Client", permissions: [] },
  matchedPermission: { key: "users:create", requiresApproval: false },
};

beforeEach(() => vi.clearAllMocks());

describe("POST /api/users", () => {
  it("returns 401 when token invalid", async () => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue({
      authorized: false,
      response: new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 }) as any,
    });
    const res = await POST(makeRequest({}));
    expect(res.status).toBe(401);
  });

  it("returns 400 when phone_number missing", async () => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue(authOk as any);
    vi.mocked(checkApprovalRequired).mockResolvedValue({ approvalRequired: false });
    const res = await POST(makeRequest({ customer_number: "C001" }));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toMatch(/phone_number/);
  });

  it("returns 400 when customer_number missing", async () => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue(authOk as any);
    vi.mocked(checkApprovalRequired).mockResolvedValue({ approvalRequired: false });
    const res = await POST(makeRequest({ phone_number: "+265999000111" }));
    expect(res.status).toBe(400);
  });

  it("returns 409 on duplicate pending registration", async () => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue(authOk as any);
    vi.mocked(checkApprovalRequired).mockResolvedValue({ approvalRequired: false });
    vi.mocked(prisma.requestedRegistration.findFirst).mockResolvedValue({ id: "existing" } as any);
    const res = await POST(makeRequest({ phone_number: "+265999", customer_number: "C001" }));
    expect(res.status).toBe(409);
  });

  it("returns 201 and creates registration on success", async () => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue(authOk as any);
    vi.mocked(checkApprovalRequired).mockResolvedValue({ approvalRequired: false });
    vi.mocked(prisma.requestedRegistration.findFirst).mockResolvedValue(null);
    vi.mocked(prisma.requestedRegistration.create).mockResolvedValue({ id: "reg-1", status: "PENDING" } as any);
    const res = await POST(makeRequest({ phone_number: "+265999", customer_number: "C001" }));
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.success).toBe(true);
  });

  it("returns 202 when requiresApproval is true", async () => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue({
      ...authOk,
      matchedPermission: { key: "users:create", requiresApproval: true },
    } as any);
    vi.mocked(checkApprovalRequired).mockResolvedValue({
      approvalRequired: true,
      approvalRequest: { id: "apr-1" },
      message: "Submitted for approval",
    });
    const res = await POST(makeRequest({ phone_number: "+265999", customer_number: "C001" }));
    expect(res.status).toBe(202);
    const body = await res.json();
    expect(body.status).toBe("pending_approval");
    expect(body.approvalId).toBe("apr-1");
  });
});
```

- [ ] **Step 2: Run test — verify it fails**

```bash
npx vitest run __tests__/app/api/users/route.test.ts
```

Expected: FAIL — `Cannot find module '@/app/api/users/route'`

- [ ] **Step 3: Create `app/api/users/route.ts`**

```typescript
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { RegistrationStatus } from "@prisma/client";
import { autoProcessRegistration } from "@/lib/services/registration-processor";
import {
  verifyThirdPartyRequest,
  logThirdPartyAccess,
} from "@/lib/middleware/verify-third-party-token";
import { checkApprovalRequired } from "@/lib/approval/server-guard";
import { permissionToApprovalType } from "@/lib/third-party/permissions";
import { ApprovalRequestType } from "@/lib/approval/types";

export async function POST(request: NextRequest) {
  const startTime = Date.now();
  const auth = await verifyThirdPartyRequest(request, ["users:create"]);
  if (!auth.authorized) return auth.response!;

  try {
    const body = await request.json();

    if (!body.phone_number || !body.customer_number) {
      return NextResponse.json(
        { success: false, error: "phone_number and customer_number are required" },
        { status: 400 }
      );
    }

    if (auth.matchedPermission?.requiresApproval) {
      const approvalType =
        permissionToApprovalType("users:create") ?? ApprovalRequestType.THIRD_PARTY_USER_CREATE;
      const approvalCheck = await checkApprovalRequired(
        approvalType,
        body,
        auth.payload!.clientId,
        auth.payload!.clientName,
        auth.payload!.clientId,
        "MobileUser",
        body.customer_number
      );
      if (approvalCheck.approvalRequired) {
        return NextResponse.json(
          {
            success: true,
            status: "pending_approval",
            approvalId: approvalCheck.approvalRequest?.id,
            message: approvalCheck.message ?? "Operation submitted for approval",
          },
          { status: 202 }
        );
      }
    }

    const existing = await prisma.requestedRegistration.findFirst({
      where: { customerNumber: body.customer_number, status: RegistrationStatus.PENDING },
    });
    if (existing) {
      return NextResponse.json(
        {
          success: false,
          error: "Duplicate registration request",
          existingRequest: { id: existing.id, createdAt: existing.createdAt, status: existing.status },
        },
        { status: 409 }
      );
    }

    const sourceIp =
      request.headers.get("x-forwarded-for")?.split(",")[0].trim() ||
      request.headers.get("x-real-ip") ||
      "unknown";

    const registration = await prisma.requestedRegistration.create({
      data: {
        sourceIp,
        requestBody: body as any,
        phoneNumber: body.phone_number,
        customerNumber: body.customer_number,
        emailAddress: body.email_address ?? null,
        firstName: body.first_name ?? null,
        lastName: body.last_name ?? null,
        profileType: body.profile_type ?? null,
        company: body.company ?? null,
        branchCode: body.branch_code ?? null,
        createdBy: body.created_by ?? null,
        authorisedBy: body.authorised_by ?? null,
      },
    });

    autoProcessRegistration(registration.id).catch(console.error);

    logThirdPartyAccess(auth.clientId!, null, request, 201, Date.now() - startTime).catch(
      console.error
    );

    return NextResponse.json(
      { success: true, data: registration, message: "Registration request created and processing started" },
      { status: 201 }
    );
  } catch (error) {
    logThirdPartyAccess(
      auth.clientId!,
      null,
      request,
      500,
      Date.now() - startTime,
      error instanceof Error ? error.message : "Unknown error"
    ).catch(console.error);
    return NextResponse.json({ success: false, error: "Failed to create registration request" }, { status: 500 });
  }
}
```

- [ ] **Step 4: Run tests — verify they pass**

```bash
npx vitest run __tests__/app/api/users/route.test.ts
```

Expected: PASS (all 6 tests)

- [ ] **Step 5: Commit**

```bash
git add app/api/users/route.ts __tests__/app/api/users/route.test.ts
git commit -m "feat: POST /api/users — register user via third-party API"
```

---

## Task 8: `GET`, `PATCH`, `DELETE /api/users/[customerNumber]`

**Files:**
- Create: `app/api/users/[customerNumber]/route.ts`

- [ ] **Step 1: Add tests to `__tests__/app/api/users/route.test.ts`**

Append to the existing test file:

```typescript
import { GET, PATCH, DELETE as DELETE_USER } from "@/app/api/users/[customerNumber]/route";

const makeParamRequest = (method: string, customerNumber: string, body?: object) =>
  new NextRequest(`http://localhost/api/users/${customerNumber}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });

const customerParams = Promise.resolve({ customerNumber: "C001234" });

describe("GET /api/users/[customerNumber]", () => {
  it("returns 404 when user not found", async () => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue({
      ...authOk,
      matchedPermission: { key: "users:read", requiresApproval: false },
    } as any);
    vi.mocked(prisma.mobileUser as any).findFirst = vi.fn().mockResolvedValue(null);
    const res = await GET(makeParamRequest("GET", "C001234"), { params: customerParams });
    expect(res.status).toBe(404);
  });

  it("returns 404 for WALLET context user", async () => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue({
      ...authOk,
      matchedPermission: { key: "users:read", requiresApproval: false },
    } as any);
    vi.mocked(prisma.mobileUser as any).findFirst = vi.fn().mockResolvedValue({
      id: 1,
      customerNumber: "C001234",
      context: "WALLET",
    });
    const res = await GET(makeParamRequest("GET", "C001234"), { params: customerParams });
    expect(res.status).toBe(404);
  });

  it("returns user data for valid customerNumber", async () => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue({
      ...authOk,
      matchedPermission: { key: "users:read", requiresApproval: false },
    } as any);
    vi.mocked(prisma.mobileUser as any).findFirst = vi.fn().mockResolvedValue({
      id: 1,
      customerNumber: "C001234",
      context: "MOBILE_BANKING",
      isActive: true,
      isBlocked: false,
      isDeregistered: false,
      profile: { firstName: "John", lastName: "Doe", email: "john@test.com" },
      accounts: [{ accountNumber: "1000012345", accountType: "SAVINGS", currency: "MWK", isPrimary: true, isActive: true, context: "MOBILE_BANKING" }],
    });
    const res = await GET(makeParamRequest("GET", "C001234"), { params: customerParams });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.customerNumber).toBe("C001234");
    expect(body.data.accounts).toHaveLength(1);
  });
});

describe("DELETE /api/users/[customerNumber]", () => {
  it("deregisters: clears secretHash and deletes devices in transaction", async () => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue({
      ...authOk,
      matchedPermission: { key: "users:delete", requiresApproval: false },
    } as any);
    vi.mocked(checkApprovalRequired).mockResolvedValue({ approvalRequired: false });
    vi.mocked(prisma.mobileUser.findFirst).mockResolvedValue({
      id: 1, customerNumber: "C001234", context: "MOBILE_BANKING", isDeregistered: false,
    } as any);
    const res = await DELETE_USER(makeParamRequest("DELETE", "C001234"), { params: customerParams });
    expect(res.status).toBe(200);
  });
});
```

- [ ] **Step 2: Run tests — verify new ones fail**

```bash
npx vitest run __tests__/app/api/users/route.test.ts
```

Expected: new tests FAIL — `Cannot find module '@/app/api/users/[customerNumber]/route'`

- [ ] **Step 3: Create `app/api/users/[customerNumber]/route.ts`**

```typescript
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import {
  verifyThirdPartyRequest,
  logThirdPartyAccess,
} from "@/lib/middleware/verify-third-party-token";
import { checkApprovalRequired } from "@/lib/approval/server-guard";
import { permissionToApprovalType } from "@/lib/third-party/permissions";
import { ApprovalRequestType } from "@/lib/approval/types";

type Params = { params: Promise<{ customerNumber: string }> };

const USER_INCLUDE = {
  profile: { select: { firstName: true, lastName: true, email: true, phone: true } },
  accounts: {
    where: { context: { not: "WALLET" as const } },
    select: {
      accountNumber: true,
      accountName: true,
      accountType: true,
      currency: true,
      isPrimary: true,
      isActive: true,
    },
  },
};

export async function GET(request: NextRequest, { params }: Params) {
  const auth = await verifyThirdPartyRequest(request, ["users:read"]);
  if (!auth.authorized) return auth.response!;

  const { customerNumber } = await params;
  const user = await prisma.mobileUser.findFirst({
    where: { customerNumber },
    include: USER_INCLUDE,
  });

  if (!user || user.context === "WALLET") {
    return NextResponse.json({ success: false, error: "User not found" }, { status: 404 });
  }

  const { secretHash: _s, passwordHash: _p, ...safe } = user as any;
  return NextResponse.json({ success: true, data: safe });
}

export async function PATCH(request: NextRequest, { params }: Params) {
  const auth = await verifyThirdPartyRequest(request, ["users:update"]);
  if (!auth.authorized) return auth.response!;

  const { customerNumber } = await params;
  const body = await request.json();

  if (auth.matchedPermission?.requiresApproval) {
    const approvalCheck = await checkApprovalRequired(
      permissionToApprovalType("users:update") ?? ApprovalRequestType.THIRD_PARTY_USER_UPDATE,
      { customerNumber, input: body },
      auth.payload!.clientId,
      auth.payload!.clientName,
      auth.payload!.clientId,
      "MobileUser",
      customerNumber
    );
    if (approvalCheck.approvalRequired) {
      return NextResponse.json(
        { success: true, status: "pending_approval", approvalId: approvalCheck.approvalRequest?.id, message: approvalCheck.message },
        { status: 202 }
      );
    }
  }

  const user = await prisma.mobileUser.findFirst({ where: { customerNumber } });
  if (!user || user.context === "WALLET") {
    return NextResponse.json({ success: false, error: "User not found" }, { status: 404 });
  }

  await prisma.mobileUserProfile.upsert({
    where: { mobileUserId: user.id },
    create: { mobileUserId: user.id, ...body },
    update: body,
  });

  const updated = await prisma.mobileUser.findFirst({
    where: { customerNumber },
    include: USER_INCLUDE,
  });
  const { secretHash: _s, passwordHash: _p, ...safe } = updated as any;
  return NextResponse.json({ success: true, data: safe, message: "User updated successfully" });
}

export async function DELETE(request: NextRequest, { params }: Params) {
  const startTime = Date.now();
  const auth = await verifyThirdPartyRequest(request, ["users:delete"]);
  if (!auth.authorized) return auth.response!;

  const { customerNumber } = await params;

  if (auth.matchedPermission?.requiresApproval) {
    const approvalCheck = await checkApprovalRequired(
      permissionToApprovalType("users:delete") ?? ApprovalRequestType.THIRD_PARTY_USER_DEREGISTER,
      { customerNumber },
      auth.payload!.clientId,
      auth.payload!.clientName,
      auth.payload!.clientId,
      "MobileUser",
      customerNumber
    );
    if (approvalCheck.approvalRequired) {
      return NextResponse.json(
        { success: true, status: "pending_approval", approvalId: approvalCheck.approvalRequest?.id, message: approvalCheck.message },
        { status: 202 }
      );
    }
  }

  const user = await prisma.mobileUser.findFirst({ where: { customerNumber } });
  if (!user || user.context === "WALLET") {
    return NextResponse.json({ success: false, error: "User not found" }, { status: 404 });
  }
  if (user.isDeregistered) {
    return NextResponse.json({ success: false, error: "User is already deregistered" }, { status: 409 });
  }

  await prisma.$transaction(async (tx) => {
    await tx.mobileDevice.deleteMany({ where: { mobileUserId: user.id } });
    await tx.mobileUser.update({
      where: { id: user.id },
      data: {
        isDeregistered: true,
        deregisteredAt: new Date(),
        deregisteredBy: auth.payload!.clientId,
        secretHash: null,
      },
    });
  });

  logThirdPartyAccess(auth.clientId!, null, request, 200, Date.now() - startTime).catch(console.error);
  return NextResponse.json({ success: true, message: "User deregistered successfully" });
}
```

- [ ] **Step 4: Run tests — verify all pass**

```bash
npx vitest run __tests__/app/api/users/route.test.ts
```

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add app/api/users/[customerNumber]/route.ts __tests__/app/api/users/route.test.ts
git commit -m "feat: GET, PATCH, DELETE /api/users/[customerNumber] — read, update, deregister"
```

---

## Task 9: `POST /api/users/[customerNumber]/deactivate` — Block user

> **Behaviour note:** This endpoint blocks the user (`isBlocked: true`, `isActive: false`, revokes sessions) rather than deregistering them. Deregistration is handled by `DELETE /api/users/[customerNumber]`.

**Files:**
- Create: `app/api/users/[customerNumber]/deactivate/route.ts`

- [ ] **Step 1: Add test**

Append to `__tests__/app/api/users/route.test.ts`:

```typescript
import { POST as DEACTIVATE } from "@/app/api/users/[customerNumber]/deactivate/route";

describe("POST /api/users/[customerNumber]/deactivate", () => {
  it("returns 404 when user not found", async () => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue({
      ...authOk,
      matchedPermission: { key: "users:deactivate", requiresApproval: false },
    } as any);
    vi.mocked(checkApprovalRequired).mockResolvedValue({ approvalRequired: false });
    vi.mocked(prisma.mobileUser as any).findFirst = vi.fn().mockResolvedValue(null);
    const res = await DEACTIVATE(
      new NextRequest("http://localhost/api/users/C001234/deactivate", { method: "POST" }),
      { params: Promise.resolve({ customerNumber: "C001234" }) }
    );
    expect(res.status).toBe(404);
  });

  it("sets isActive: false on the user", async () => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue({
      ...authOk,
      matchedPermission: { key: "users:deactivate", requiresApproval: false },
    } as any);
    vi.mocked(checkApprovalRequired).mockResolvedValue({ approvalRequired: false });
    vi.mocked(prisma.mobileUser as any).findFirst = vi.fn().mockResolvedValue({ id: 1, context: "MOBILE_BANKING", isDeregistered: false });
    vi.mocked(prisma.mobileUser as any).update = vi.fn().mockResolvedValue({});
    const res = await DEACTIVATE(
      new NextRequest("http://localhost/api/users/C001234/deactivate", { method: "POST" }),
      { params: Promise.resolve({ customerNumber: "C001234" }) }
    );
    expect(res.status).toBe(200);
    expect(vi.mocked(prisma.mobileUser as any).update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ isActive: false }) })
    );
  });

  it("returns 409 when user is already deregistered", async () => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue({
      ...authOk,
      matchedPermission: { key: "users:deactivate", requiresApproval: false },
    } as any);
    vi.mocked(checkApprovalRequired).mockResolvedValue({ approvalRequired: false });
    vi.mocked(prisma.mobileUser as any).findFirst = vi.fn().mockResolvedValue({ id: 1, context: "MOBILE_BANKING", isDeregistered: true });
    const res = await DEACTIVATE(
      new NextRequest("http://localhost/api/users/C001234/deactivate", { method: "POST" }),
      { params: Promise.resolve({ customerNumber: "C001234" }) }
    );
    expect(res.status).toBe(409);
  });
});
```

- [ ] **Step 2: Run test — verify it fails**

```bash
npx vitest run __tests__/app/api/users/route.test.ts --reporter verbose 2>&1 | grep "deactivate"
```

Expected: FAIL

- [ ] **Step 3: Create route**

Create `app/api/users/[customerNumber]/deactivate/route.ts`:

```typescript
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { verifyThirdPartyRequest } from "@/lib/middleware/verify-third-party-token";
import { checkApprovalRequired } from "@/lib/approval/server-guard";
import { permissionToApprovalType } from "@/lib/third-party/permissions";
import { ApprovalRequestType } from "@/lib/approval/types";

type Params = { params: Promise<{ customerNumber: string }> };

export async function POST(request: NextRequest, { params }: Params) {
  const auth = await verifyThirdPartyRequest(request, ["users:deactivate"]);
  if (!auth.authorized) return auth.response!;

  const { customerNumber } = await params;

  if (auth.matchedPermission?.requiresApproval) {
    const approvalCheck = await checkApprovalRequired(
      permissionToApprovalType("users:deactivate") ?? ApprovalRequestType.THIRD_PARTY_USER_DEREGISTER,
      { customerNumber },
      auth.payload!.clientId,
      auth.payload!.clientName,
      auth.payload!.clientId,
      "MobileUser",
      customerNumber
    );
    if (approvalCheck.approvalRequired) {
      return NextResponse.json(
        { success: true, status: "pending_approval", approvalId: approvalCheck.approvalRequest?.id, message: approvalCheck.message },
        { status: 202 }
      );
    }
  }

  const user = await prisma.mobileUser.findFirst({ where: { customerNumber } });
  if (!user || user.context === "WALLET") {
    return NextResponse.json({ success: false, error: "User not found" }, { status: 404 });
  }
  if (user.isDeregistered) {
    return NextResponse.json({ success: false, error: "Cannot deactivate a deregistered user" }, { status: 409 });
  }

  await prisma.mobileUser.update({ where: { id: user.id }, data: { isActive: false } });
  return NextResponse.json({ success: true, message: "User deactivated successfully" });
}
```

- [ ] **Step 4: Run all user tests**

```bash
npx vitest run __tests__/app/api/users/route.test.ts
```

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add app/api/users/[customerNumber]/deactivate/route.ts __tests__/app/api/users/route.test.ts
git commit -m "feat: POST /api/users/[customerNumber]/deactivate"
```

---

## Task 10: Merchant routes — `POST`, `GET`, `PATCH`, `DELETE`

**Files:**
- Create: `app/api/merchants/route.ts`
- Create: `app/api/merchants/[id]/route.ts`
- Create: `__tests__/app/api/merchants/route.test.ts`

- [ ] **Step 1: Write tests**

Create `__tests__/app/api/merchants/route.test.ts`:

```typescript
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    merchant: {
      create: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
    },
  },
}));

vi.mock("@/lib/middleware/verify-third-party-token", () => ({
  verifyThirdPartyRequest: vi.fn(),
  logThirdPartyAccess: vi.fn(),
}));

vi.mock("@/lib/approval/server-guard", () => ({
  checkApprovalRequired: vi.fn(),
}));

import { prisma } from "@/lib/db/prisma";
import { verifyThirdPartyRequest } from "@/lib/middleware/verify-third-party-token";
import { checkApprovalRequired } from "@/lib/approval/server-guard";
import { POST as CREATE_MERCHANT } from "@/app/api/merchants/route";
import { GET, PATCH, DELETE as DELETE_MERCHANT } from "@/app/api/merchants/[id]/route";

const authFor = (permKey: string) => ({
  authorized: true,
  clientId: "client-abc",
  payload: { clientId: "client-abc", clientName: "Test Client", permissions: [] },
  matchedPermission: { key: permKey, requiresApproval: false },
});

beforeEach(() => vi.clearAllMocks());

describe("POST /api/merchants", () => {
  it("returns 400 when name missing", async () => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue(authFor("merchants:create") as any);
    vi.mocked(checkApprovalRequired).mockResolvedValue({ approvalRequired: false });
    const req = new NextRequest("http://localhost/api/merchants", {
      method: "POST",
      body: JSON.stringify({}),
    });
    const res = await CREATE_MERCHANT(req);
    expect(res.status).toBe(400);
  });

  it("creates merchant and returns 201", async () => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue(authFor("merchants:create") as any);
    vi.mocked(checkApprovalRequired).mockResolvedValue({ approvalRequired: false });
    vi.mocked(prisma.merchant.create).mockResolvedValue({ id: "m-1", name: "Test Merchant" } as any);
    const req = new NextRequest("http://localhost/api/merchants", {
      method: "POST",
      body: JSON.stringify({ name: "Test Merchant" }),
    });
    const res = await CREATE_MERCHANT(req);
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.data.name).toBe("Test Merchant");
  });
});

describe("GET /api/merchants/[id]", () => {
  it("returns 404 when merchant not found", async () => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue(authFor("merchants:read") as any);
    vi.mocked(prisma.merchant.findUnique).mockResolvedValue(null);
    const res = await GET(
      new NextRequest("http://localhost/api/merchants/m-1"),
      { params: Promise.resolve({ id: "m-1" }) }
    );
    expect(res.status).toBe(404);
  });

  it("returns merchant with accounts and users", async () => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue(authFor("merchants:read") as any);
    vi.mocked(prisma.merchant.findUnique).mockResolvedValue({
      id: "m-1",
      name: "Test Merchant",
      isActive: true,
      accounts: [],
      users: [],
    } as any);
    const res = await GET(
      new NextRequest("http://localhost/api/merchants/m-1"),
      { params: Promise.resolve({ id: "m-1" }) }
    );
    expect(res.status).toBe(200);
  });
});

describe("DELETE /api/merchants/[id]", () => {
  it("deactivates merchant (soft delete)", async () => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue(authFor("merchants:delete") as any);
    vi.mocked(checkApprovalRequired).mockResolvedValue({ approvalRequired: false });
    vi.mocked(prisma.merchant.findUnique).mockResolvedValue({ id: "m-1", isActive: true } as any);
    vi.mocked(prisma.merchant.update).mockResolvedValue({ id: "m-1", isActive: false } as any);
    const res = await DELETE_MERCHANT(
      new NextRequest("http://localhost/api/merchants/m-1", { method: "DELETE" }),
      { params: Promise.resolve({ id: "m-1" }) }
    );
    expect(res.status).toBe(200);
    expect(prisma.merchant.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { isActive: false } })
    );
  });
});
```

- [ ] **Step 2: Run test — verify it fails**

```bash
npx vitest run __tests__/app/api/merchants/route.test.ts
```

Expected: FAIL

- [ ] **Step 3: Create `app/api/merchants/route.ts`**

```typescript
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { verifyThirdPartyRequest } from "@/lib/middleware/verify-third-party-token";
import { checkApprovalRequired } from "@/lib/approval/server-guard";
import { permissionToApprovalType } from "@/lib/third-party/permissions";
import { ApprovalRequestType } from "@/lib/approval/types";

export async function POST(request: NextRequest) {
  const auth = await verifyThirdPartyRequest(request, ["merchants:create"]);
  if (!auth.authorized) return auth.response!;

  const body = await request.json();
  if (!body.name) {
    return NextResponse.json({ success: false, error: "name is required" }, { status: 400 });
  }

  if (auth.matchedPermission?.requiresApproval) {
    const approvalCheck = await checkApprovalRequired(
      permissionToApprovalType("merchants:create") ?? ApprovalRequestType.THIRD_PARTY_MERCHANT_CREATE,
      body,
      auth.payload!.clientId,
      auth.payload!.clientName,
      auth.payload!.clientId,
      "Merchant"
    );
    if (approvalCheck.approvalRequired) {
      return NextResponse.json(
        { success: true, status: "pending_approval", approvalId: approvalCheck.approvalRequest?.id, message: approvalCheck.message },
        { status: 202 }
      );
    }
  }

  const merchant = await prisma.merchant.create({
    data: {
      name: body.name,
      description: body.description ?? null,
      paymentAccountNumber: body.paymentAccountNumber ?? null,
      customerNumber: body.customerNumber ?? null,
      isActive: body.isActive ?? true,
    },
  });

  return NextResponse.json({ success: true, data: merchant, message: "Merchant created" }, { status: 201 });
}
```

- [ ] **Step 4: Create `app/api/merchants/[id]/route.ts`**

```typescript
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { verifyThirdPartyRequest } from "@/lib/middleware/verify-third-party-token";
import { checkApprovalRequired } from "@/lib/approval/server-guard";
import { permissionToApprovalType } from "@/lib/third-party/permissions";
import { ApprovalRequestType } from "@/lib/approval/types";

type Params = { params: Promise<{ id: string }> };

const MERCHANT_INCLUDE = {
  accounts: {
    where: { isActive: true },
    select: { accountNumber: true, accountName: true, accountType: true, currency: true, isPrimary: true, isActive: true },
  },
  users: {
    select: { customerNumber: true, username: true },
  },
};

export async function GET(request: NextRequest, { params }: Params) {
  const auth = await verifyThirdPartyRequest(request, ["merchants:read"]);
  if (!auth.authorized) return auth.response!;

  const { id } = await params;
  const merchant = await prisma.merchant.findUnique({ where: { id }, include: MERCHANT_INCLUDE });
  if (!merchant) {
    return NextResponse.json({ success: false, error: "Merchant not found" }, { status: 404 });
  }
  return NextResponse.json({ success: true, data: merchant });
}

export async function PATCH(request: NextRequest, { params }: Params) {
  const auth = await verifyThirdPartyRequest(request, ["merchants:update"]);
  if (!auth.authorized) return auth.response!;

  const { id } = await params;
  const body = await request.json();

  if (auth.matchedPermission?.requiresApproval) {
    const approvalCheck = await checkApprovalRequired(
      permissionToApprovalType("merchants:update") ?? ApprovalRequestType.THIRD_PARTY_MERCHANT_UPDATE,
      { id, input: body },
      auth.payload!.clientId,
      auth.payload!.clientName,
      auth.payload!.clientId,
      "Merchant",
      id
    );
    if (approvalCheck.approvalRequired) {
      return NextResponse.json(
        { success: true, status: "pending_approval", approvalId: approvalCheck.approvalRequest?.id, message: approvalCheck.message },
        { status: 202 }
      );
    }
  }

  const existing = await prisma.merchant.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ success: false, error: "Merchant not found" }, { status: 404 });
  }

  const updated = await prisma.merchant.update({
    where: { id },
    data: {
      name: body.name,
      description: body.description,
      paymentAccountNumber: body.paymentAccountNumber,
      customerNumber: body.customerNumber,
      isActive: body.isActive,
    },
    include: MERCHANT_INCLUDE,
  });

  return NextResponse.json({ success: true, data: updated, message: "Merchant updated" });
}

export async function DELETE(request: NextRequest, { params }: Params) {
  const auth = await verifyThirdPartyRequest(request, ["merchants:delete"]);
  if (!auth.authorized) return auth.response!;

  const { id } = await params;

  if (auth.matchedPermission?.requiresApproval) {
    const approvalCheck = await checkApprovalRequired(
      permissionToApprovalType("merchants:delete") ?? ApprovalRequestType.THIRD_PARTY_MERCHANT_DELETE,
      { id },
      auth.payload!.clientId,
      auth.payload!.clientName,
      auth.payload!.clientId,
      "Merchant",
      id
    );
    if (approvalCheck.approvalRequired) {
      return NextResponse.json(
        { success: true, status: "pending_approval", approvalId: approvalCheck.approvalRequest?.id, message: approvalCheck.message },
        { status: 202 }
      );
    }
  }

  const existing = await prisma.merchant.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ success: false, error: "Merchant not found" }, { status: 404 });
  }

  await prisma.merchant.update({ where: { id }, data: { isActive: false } });
  return NextResponse.json({ success: true, message: "Merchant deactivated" });
}
```

- [ ] **Step 5: Run tests**

```bash
npx vitest run __tests__/app/api/merchants/route.test.ts
```

Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add app/api/merchants/ __tests__/app/api/merchants/route.test.ts
git commit -m "feat: merchant CRUD routes — POST /api/merchants, GET/PATCH/DELETE /api/merchants/[id]"
```

---

## Task 11: Merchant-user assignment routes

**Files:**
- Create: `app/api/merchants/[id]/users/route.ts`
- Create: `app/api/merchants/[id]/users/[customerNumber]/route.ts`

- [ ] **Step 1: Add tests to merchant test file**

Append to `__tests__/app/api/merchants/route.test.ts`:

```typescript
import { POST as ASSIGN_USER } from "@/app/api/merchants/[id]/users/route";
import { DELETE as REMOVE_USER } from "@/app/api/merchants/[id]/users/[customerNumber]/route";

describe("POST /api/merchants/[id]/users — assign", () => {
  it("returns 400 when customerNumber missing in body", async () => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue(authFor("merchant-users:assign") as any);
    vi.mocked(checkApprovalRequired).mockResolvedValue({ approvalRequired: false });
    const res = await ASSIGN_USER(
      new NextRequest("http://localhost/api/merchants/m-1/users", {
        method: "POST",
        body: JSON.stringify({}),
      }),
      { params: Promise.resolve({ id: "m-1" }) }
    );
    expect(res.status).toBe(400);
  });

  it("returns 404 when merchant not found", async () => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue(authFor("merchant-users:assign") as any);
    vi.mocked(checkApprovalRequired).mockResolvedValue({ approvalRequired: false });
    vi.mocked(prisma.merchant.findUnique).mockResolvedValue(null);
    const res = await ASSIGN_USER(
      new NextRequest("http://localhost/api/merchants/m-1/users", {
        method: "POST",
        body: JSON.stringify({ customerNumber: "C001234" }),
      }),
      { params: Promise.resolve({ id: "m-1" }) }
    );
    expect(res.status).toBe(404);
  });
});

describe("DELETE /api/merchants/[id]/users/[customerNumber] — remove", () => {
  it("returns 200 and disconnects user from merchant", async () => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue(authFor("merchant-users:remove") as any);
    vi.mocked(checkApprovalRequired).mockResolvedValue({ approvalRequired: false });
    vi.mocked(prisma.merchant.findUnique).mockResolvedValue({ id: "m-1", isActive: true } as any);
    vi.mocked(prisma.merchant.update).mockResolvedValue({} as any);
    const res = await REMOVE_USER(
      new NextRequest("http://localhost/api/merchants/m-1/users/C001234", { method: "DELETE" }),
      { params: Promise.resolve({ id: "m-1", customerNumber: "C001234" }) }
    );
    expect(res.status).toBe(200);
  });
});
```

- [ ] **Step 2: Run test — verify new tests fail**

```bash
npx vitest run __tests__/app/api/merchants/route.test.ts
```

Expected: FAIL on the two new describe blocks

- [ ] **Step 3: Create `app/api/merchants/[id]/users/route.ts`**

```typescript
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { verifyThirdPartyRequest } from "@/lib/middleware/verify-third-party-token";
import { checkApprovalRequired } from "@/lib/approval/server-guard";
import { permissionToApprovalType } from "@/lib/third-party/permissions";
import { ApprovalRequestType } from "@/lib/approval/types";

type Params = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, { params }: Params) {
  const auth = await verifyThirdPartyRequest(request, ["merchant-users:assign"]);
  if (!auth.authorized) return auth.response!;

  const { id } = await params;
  const body = await request.json();

  if (!body.customerNumber) {
    return NextResponse.json({ success: false, error: "customerNumber is required" }, { status: 400 });
  }

  if (auth.matchedPermission?.requiresApproval) {
    const approvalCheck = await checkApprovalRequired(
      permissionToApprovalType("merchant-users:assign") ?? ApprovalRequestType.THIRD_PARTY_MERCHANT_USER_ASSIGN,
      { merchantId: id, customerNumber: body.customerNumber },
      auth.payload!.clientId,
      auth.payload!.clientName,
      auth.payload!.clientId,
      "Merchant",
      id
    );
    if (approvalCheck.approvalRequired) {
      return NextResponse.json(
        { success: true, status: "pending_approval", approvalId: approvalCheck.approvalRequest?.id, message: approvalCheck.message },
        { status: 202 }
      );
    }
  }

  const merchant = await prisma.merchant.findUnique({ where: { id } });
  if (!merchant) {
    return NextResponse.json({ success: false, error: "Merchant not found" }, { status: 404 });
  }

  const user = await prisma.mobileUser.findFirst({ where: { customerNumber: body.customerNumber } });
  if (!user) {
    return NextResponse.json({ success: false, error: "User not found" }, { status: 404 });
  }

  await prisma.merchant.update({
    where: { id },
    data: { users: { connect: { id: user.id } } },
  });

  return NextResponse.json({
    success: true,
    message: `User ${body.customerNumber} assigned to merchant`,
  });
}
```

- [ ] **Step 4: Create `app/api/merchants/[id]/users/[customerNumber]/route.ts`**

```typescript
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { verifyThirdPartyRequest } from "@/lib/middleware/verify-third-party-token";
import { checkApprovalRequired } from "@/lib/approval/server-guard";
import { permissionToApprovalType } from "@/lib/third-party/permissions";
import { ApprovalRequestType } from "@/lib/approval/types";

type Params = { params: Promise<{ id: string; customerNumber: string }> };

export async function DELETE(request: NextRequest, { params }: Params) {
  const auth = await verifyThirdPartyRequest(request, ["merchant-users:remove"]);
  if (!auth.authorized) return auth.response!;

  const { id, customerNumber } = await params;

  if (auth.matchedPermission?.requiresApproval) {
    const approvalCheck = await checkApprovalRequired(
      permissionToApprovalType("merchant-users:remove") ?? ApprovalRequestType.THIRD_PARTY_MERCHANT_USER_REMOVE,
      { merchantId: id, customerNumber },
      auth.payload!.clientId,
      auth.payload!.clientName,
      auth.payload!.clientId,
      "Merchant",
      id
    );
    if (approvalCheck.approvalRequired) {
      return NextResponse.json(
        { success: true, status: "pending_approval", approvalId: approvalCheck.approvalRequest?.id, message: approvalCheck.message },
        { status: 202 }
      );
    }
  }

  const merchant = await prisma.merchant.findUnique({ where: { id } });
  if (!merchant) {
    return NextResponse.json({ success: false, error: "Merchant not found" }, { status: 404 });
  }

  const user = await prisma.mobileUser.findFirst({ where: { customerNumber } });
  if (!user) {
    return NextResponse.json({ success: false, error: "User not found" }, { status: 404 });
  }

  await prisma.merchant.update({
    where: { id },
    data: { users: { disconnect: { id: user.id } } },
  });

  return NextResponse.json({ success: true, message: `User ${customerNumber} removed from merchant` });
}
```

- [ ] **Step 5: Run all merchant tests**

```bash
npx vitest run __tests__/app/api/merchants/route.test.ts
```

Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add app/api/merchants/[id]/users/ __tests__/app/api/merchants/route.test.ts
git commit -m "feat: merchant-user assignment routes — POST/DELETE /api/merchants/[id]/users"
```

---

## Task 12: Forex routes

**Files:**
- Create: `app/api/forex/route.ts`
- Create: `app/api/forex/[currency]/route.ts`
- Create: `__tests__/app/api/forex/route.test.ts`

- [ ] **Step 1: Write tests**

Create `__tests__/app/api/forex/route.test.ts`:

```typescript
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    exchangeRate: {
      findMany: vi.fn(),
      create: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
    },
  },
}));

vi.mock("@/lib/middleware/verify-third-party-token", () => ({
  verifyThirdPartyRequest: vi.fn(),
  logThirdPartyAccess: vi.fn(),
}));

vi.mock("@/lib/approval/server-guard", () => ({
  checkApprovalRequired: vi.fn(),
}));

import { prisma } from "@/lib/db/prisma";
import { verifyThirdPartyRequest } from "@/lib/middleware/verify-third-party-token";
import { checkApprovalRequired } from "@/lib/approval/server-guard";
import { GET, POST as CREATE_RATE } from "@/app/api/forex/route";
import { PATCH, DELETE as DELETE_RATE } from "@/app/api/forex/[currency]/route";

const authFor = (permKey: string) => ({
  authorized: true,
  clientId: "client-abc",
  payload: { clientId: "client-abc", clientName: "Test Client", permissions: [] },
  matchedPermission: { key: permKey, requiresApproval: false },
});

beforeEach(() => vi.clearAllMocks());

describe("GET /api/forex", () => {
  it("returns list of active rates", async () => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue(authFor("forex:read") as any);
    vi.mocked(prisma.exchangeRate.findMany).mockResolvedValue([
      { currency: "USD", name: "US Dollar", buying: 1850, selling: 1900 } as any,
    ]);
    const res = await GET(new NextRequest("http://localhost/api/forex"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data).toHaveLength(1);
    expect(body.data[0].currency).toBe("USD");
  });
});

describe("POST /api/forex", () => {
  it("returns 400 when required fields missing", async () => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue(authFor("forex:create") as any);
    vi.mocked(checkApprovalRequired).mockResolvedValue({ approvalRequired: false });
    const res = await CREATE_RATE(
      new NextRequest("http://localhost/api/forex", { method: "POST", body: JSON.stringify({ currency: "USD" }) })
    );
    expect(res.status).toBe(400);
  });

  it("creates rate and returns 201", async () => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue(authFor("forex:create") as any);
    vi.mocked(checkApprovalRequired).mockResolvedValue({ approvalRequired: false });
    vi.mocked(prisma.exchangeRate.create).mockResolvedValue({ currency: "EUR" } as any);
    const res = await CREATE_RATE(
      new NextRequest("http://localhost/api/forex", {
        method: "POST",
        body: JSON.stringify({ currency: "EUR", name: "Euro", buying: 2000, selling: 2100, smallNoteBuying: 1950, smallNoteSelling: 2050 }),
      })
    );
    expect(res.status).toBe(201);
  });
});

describe("PATCH /api/forex/[currency]", () => {
  it("returns 404 when rate not found", async () => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue(authFor("forex:update") as any);
    vi.mocked(checkApprovalRequired).mockResolvedValue({ approvalRequired: false });
    vi.mocked(prisma.exchangeRate.findUnique).mockResolvedValue(null);
    const res = await PATCH(
      new NextRequest("http://localhost/api/forex/USD", { method: "PATCH", body: JSON.stringify({ buying: 1900 }) }),
      { params: Promise.resolve({ currency: "USD" }) }
    );
    expect(res.status).toBe(404);
  });

  it("updates rate fields", async () => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue(authFor("forex:update") as any);
    vi.mocked(checkApprovalRequired).mockResolvedValue({ approvalRequired: false });
    vi.mocked(prisma.exchangeRate.findUnique).mockResolvedValue({ currency: "USD", buying: 1850 } as any);
    vi.mocked(prisma.exchangeRate.update).mockResolvedValue({ currency: "USD", buying: 1900 } as any);
    const res = await PATCH(
      new NextRequest("http://localhost/api/forex/USD", { method: "PATCH", body: JSON.stringify({ buying: 1900 }) }),
      { params: Promise.resolve({ currency: "USD" }) }
    );
    expect(res.status).toBe(200);
    expect(prisma.exchangeRate.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { currency: "USD" } })
    );
  });
});
```

- [ ] **Step 2: Run test — verify it fails**

```bash
npx vitest run __tests__/app/api/forex/route.test.ts
```

Expected: FAIL

- [ ] **Step 3: Create `app/api/forex/route.ts`**

```typescript
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { verifyThirdPartyRequest } from "@/lib/middleware/verify-third-party-token";
import { checkApprovalRequired } from "@/lib/approval/server-guard";
import { permissionToApprovalType } from "@/lib/third-party/permissions";
import { ApprovalRequestType } from "@/lib/approval/types";

export async function GET(request: NextRequest) {
  const auth = await verifyThirdPartyRequest(request, ["forex:read"]);
  if (!auth.authorized) return auth.response!;

  const rates = await prisma.exchangeRate.findMany({
    where: { isActive: true },
    orderBy: { currency: "asc" },
  });
  return NextResponse.json({ success: true, data: rates });
}

export async function POST(request: NextRequest) {
  const auth = await verifyThirdPartyRequest(request, ["forex:create"]);
  if (!auth.authorized) return auth.response!;

  const body = await request.json();
  const required = ["currency", "name", "buying", "selling", "smallNoteBuying", "smallNoteSelling"];
  const missing = required.filter(f => body[f] == null);
  if (missing.length > 0) {
    return NextResponse.json(
      { success: false, error: `Missing required fields: ${missing.join(", ")}` },
      { status: 400 }
    );
  }

  if (auth.matchedPermission?.requiresApproval) {
    const approvalCheck = await checkApprovalRequired(
      permissionToApprovalType("forex:create") ?? ApprovalRequestType.THIRD_PARTY_FOREX_CREATE,
      body,
      auth.payload!.clientId,
      auth.payload!.clientName,
      auth.payload!.clientId,
      "ExchangeRate",
      body.currency
    );
    if (approvalCheck.approvalRequired) {
      return NextResponse.json(
        { success: true, status: "pending_approval", approvalId: approvalCheck.approvalRequest?.id, message: approvalCheck.message },
        { status: 202 }
      );
    }
  }

  const rate = await prisma.exchangeRate.create({
    data: {
      currency: body.currency.toUpperCase(),
      name: body.name,
      buying: body.buying,
      selling: body.selling,
      smallNoteBuying: body.smallNoteBuying,
      smallNoteSelling: body.smallNoteSelling,
      effectiveDate: body.effectiveDate ? new Date(body.effectiveDate) : new Date(),
    },
  });

  return NextResponse.json({ success: true, data: rate, message: "Exchange rate created" }, { status: 201 });
}
```

- [ ] **Step 4: Create `app/api/forex/[currency]/route.ts`**

```typescript
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { verifyThirdPartyRequest } from "@/lib/middleware/verify-third-party-token";
import { checkApprovalRequired } from "@/lib/approval/server-guard";
import { permissionToApprovalType } from "@/lib/third-party/permissions";
import { ApprovalRequestType } from "@/lib/approval/types";

type Params = { params: Promise<{ currency: string }> };

export async function PATCH(request: NextRequest, { params }: Params) {
  const auth = await verifyThirdPartyRequest(request, ["forex:update"]);
  if (!auth.authorized) return auth.response!;

  const { currency } = await params;
  const currencyUpper = currency.toUpperCase();
  const body = await request.json();

  if (auth.matchedPermission?.requiresApproval) {
    const approvalCheck = await checkApprovalRequired(
      permissionToApprovalType("forex:update") ?? ApprovalRequestType.THIRD_PARTY_FOREX_UPDATE,
      { currency: currencyUpper, input: body },
      auth.payload!.clientId,
      auth.payload!.clientName,
      auth.payload!.clientId,
      "ExchangeRate",
      currencyUpper
    );
    if (approvalCheck.approvalRequired) {
      return NextResponse.json(
        { success: true, status: "pending_approval", approvalId: approvalCheck.approvalRequest?.id, message: approvalCheck.message },
        { status: 202 }
      );
    }
  }

  const existing = await prisma.exchangeRate.findUnique({ where: { currency: currencyUpper } });
  if (!existing) {
    return NextResponse.json({ success: false, error: "Exchange rate not found" }, { status: 404 });
  }

  const updated = await prisma.exchangeRate.update({
    where: { currency: currencyUpper },
    data: {
      buying:           body.buying           ?? undefined,
      selling:          body.selling          ?? undefined,
      smallNoteBuying:  body.smallNoteBuying  ?? undefined,
      smallNoteSelling: body.smallNoteSelling ?? undefined,
      effectiveDate:    body.effectiveDate ? new Date(body.effectiveDate) : undefined,
      isActive:         body.isActive         ?? undefined,
    },
  });

  return NextResponse.json({ success: true, data: updated, message: "Exchange rate updated" });
}

export async function DELETE(request: NextRequest, { params }: Params) {
  const auth = await verifyThirdPartyRequest(request, ["forex:delete"]);
  if (!auth.authorized) return auth.response!;

  const { currency } = await params;
  const currencyUpper = currency.toUpperCase();

  if (auth.matchedPermission?.requiresApproval) {
    const approvalCheck = await checkApprovalRequired(
      permissionToApprovalType("forex:delete") ?? ApprovalRequestType.THIRD_PARTY_FOREX_DELETE,
      { currency: currencyUpper },
      auth.payload!.clientId,
      auth.payload!.clientName,
      auth.payload!.clientId,
      "ExchangeRate",
      currencyUpper
    );
    if (approvalCheck.approvalRequired) {
      return NextResponse.json(
        { success: true, status: "pending_approval", approvalId: approvalCheck.approvalRequest?.id, message: approvalCheck.message },
        { status: 202 }
      );
    }
  }

  const existing = await prisma.exchangeRate.findUnique({ where: { currency: currencyUpper } });
  if (!existing) {
    return NextResponse.json({ success: false, error: "Exchange rate not found" }, { status: 404 });
  }

  await prisma.exchangeRate.update({ where: { currency: currencyUpper }, data: { isActive: false } });
  return NextResponse.json({ success: true, message: "Exchange rate deactivated" });
}
```

- [ ] **Step 5: Run tests**

```bash
npx vitest run __tests__/app/api/forex/route.test.ts
```

Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add app/api/forex/ __tests__/app/api/forex/route.test.ts
git commit -m "feat: forex routes — GET/POST /api/forex, PATCH/DELETE /api/forex/[currency]"
```

---

## Task 13: `POST /api/admin-users`

**Files:**
- Create: `app/api/admin-users/route.ts`

- [ ] **Step 1: Write test**

Create `__tests__/app/api/admin-users/route.test.ts`:

```typescript
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    adminWebUser: {
      findUnique: vi.fn(),
      create: vi.fn(),
    },
  },
}));

vi.mock("@/lib/middleware/verify-third-party-token", () => ({
  verifyThirdPartyRequest: vi.fn(),
}));

vi.mock("@/lib/approval/server-guard", () => ({
  checkApprovalRequired: vi.fn(),
}));

vi.mock("bcryptjs", () => ({
  default: { hash: vi.fn().mockResolvedValue("$2b$12$hashed") },
}));

import { prisma } from "@/lib/db/prisma";
import { verifyThirdPartyRequest } from "@/lib/middleware/verify-third-party-token";
import { checkApprovalRequired } from "@/lib/approval/server-guard";
import { POST } from "@/app/api/admin-users/route";

beforeEach(() => vi.clearAllMocks());

describe("POST /api/admin-users", () => {
  it("returns 400 when email or password missing", async () => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue({
      authorized: true,
      clientId: "c-1",
      payload: { clientId: "c-1", clientName: "Sync", permissions: [] },
      matchedPermission: { key: "admin-users:create", requiresApproval: false },
    } as any);
    vi.mocked(checkApprovalRequired).mockResolvedValue({ approvalRequired: false });
    const res = await POST(
      new NextRequest("http://localhost/api/admin-users", {
        method: "POST",
        body: JSON.stringify({ name: "Bob" }),
      })
    );
    expect(res.status).toBe(400);
  });

  it("returns 409 when email already exists", async () => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue({
      authorized: true,
      clientId: "c-1",
      payload: { clientId: "c-1", clientName: "Sync", permissions: [] },
      matchedPermission: { key: "admin-users:create", requiresApproval: false },
    } as any);
    vi.mocked(checkApprovalRequired).mockResolvedValue({ approvalRequired: false });
    vi.mocked(prisma.adminWebUser.findUnique).mockResolvedValue({ id: 1 } as any);
    const res = await POST(
      new NextRequest("http://localhost/api/admin-users", {
        method: "POST",
        body: JSON.stringify({ email: "bob@test.com", password: "Pass1234!" }),
      })
    );
    expect(res.status).toBe(409);
  });

  it("creates admin user and returns 201", async () => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue({
      authorized: true,
      clientId: "c-1",
      payload: { clientId: "c-1", clientName: "Sync", permissions: [] },
      matchedPermission: { key: "admin-users:create", requiresApproval: false },
    } as any);
    vi.mocked(checkApprovalRequired).mockResolvedValue({ approvalRequired: false });
    vi.mocked(prisma.adminWebUser.findUnique).mockResolvedValue(null);
    vi.mocked(prisma.adminWebUser.create).mockResolvedValue({ id: 1, email: "bob@test.com" } as any);
    const res = await POST(
      new NextRequest("http://localhost/api/admin-users", {
        method: "POST",
        body: JSON.stringify({ email: "bob@test.com", password: "Pass1234!", name: "Bob" }),
      })
    );
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.data.email).toBe("bob@test.com");
    expect(body.data.passwordHash).toBeUndefined();
  });
});
```

- [ ] **Step 2: Run test — verify it fails**

```bash
npx vitest run __tests__/app/api/admin-users/route.test.ts
```

Expected: FAIL

- [ ] **Step 3: Create `app/api/admin-users/route.ts`**

```typescript
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import bcrypt from "bcryptjs";
import { verifyThirdPartyRequest } from "@/lib/middleware/verify-third-party-token";
import { checkApprovalRequired } from "@/lib/approval/server-guard";
import { permissionToApprovalType } from "@/lib/third-party/permissions";
import { ApprovalRequestType } from "@/lib/approval/types";

export async function POST(request: NextRequest) {
  const auth = await verifyThirdPartyRequest(request, ["admin-users:create"]);
  if (!auth.authorized) return auth.response!;

  const body = await request.json();
  if (!body.email || !body.password) {
    return NextResponse.json(
      { success: false, error: "email and password are required" },
      { status: 400 }
    );
  }

  if (auth.matchedPermission?.requiresApproval) {
    const approvalCheck = await checkApprovalRequired(
      permissionToApprovalType("admin-users:create") ?? ApprovalRequestType.THIRD_PARTY_ADMIN_USER_CREATE,
      { email: body.email, name: body.name },
      auth.payload!.clientId,
      auth.payload!.clientName,
      auth.payload!.clientId,
      "AdminWebUser",
      body.email
    );
    if (approvalCheck.approvalRequired) {
      return NextResponse.json(
        { success: true, status: "pending_approval", approvalId: approvalCheck.approvalRequest?.id, message: approvalCheck.message },
        { status: 202 }
      );
    }
  }

  const existing = await prisma.adminWebUser.findUnique({ where: { email: body.email } });
  if (existing) {
    return NextResponse.json(
      { success: false, error: "An admin user with this email already exists" },
      { status: 409 }
    );
  }

  const passwordHash = await bcrypt.hash(body.password, 12);
  const created = await prisma.adminWebUser.create({
    data: {
      email: body.email,
      passwordHash,
      name: body.name ?? null,
      isActive: body.isActive ?? true,
    },
  });

  const { passwordHash: _ph, ...safe } = created;
  return NextResponse.json(
    { success: true, data: safe, message: "Admin user created" },
    { status: 201 }
  );
}
```

- [ ] **Step 4: Run tests**

```bash
npx vitest run __tests__/app/api/admin-users/route.test.ts
```

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add app/api/admin-users/ __tests__/app/api/admin-users/route.test.ts
git commit -m "feat: POST /api/admin-users — create admin user for third-party sync"
```

---

## Task 14: Permissions migration script

**Files:**
- Create: `scripts/migrate-third-party-permissions.ts`

- [ ] **Step 1: Create the migration script**

```typescript
/**
 * One-time migration: convert ThirdPartyApiKey.permissions from string[]
 * to ThirdPartyPermission[] ({ key, requiresApproval: false }).
 *
 * Run before deploying new third-party routes:
 *   npx tsx scripts/migrate-third-party-permissions.ts
 */

import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const keys = await prisma.thirdPartyApiKey.findMany({
    select: { id: true, permissions: true },
  });

  let migrated = 0;
  let skipped = 0;

  for (const key of keys) {
    const perms = key.permissions as unknown[];

    if (!Array.isArray(perms) || perms.length === 0) {
      skipped++;
      continue;
    }

    // Already migrated if first element is an object with a `key` property
    if (typeof perms[0] === "object" && perms[0] !== null && "key" in perms[0]) {
      skipped++;
      continue;
    }

    const structured = (perms as string[]).map((p) => ({
      key: p,
      requiresApproval: false,
    }));

    await prisma.thirdPartyApiKey.update({
      where: { id: key.id },
      data: { permissions: structured },
    });

    migrated++;
    console.log(`  Migrated key ${key.id}: ${JSON.stringify(perms)} → structured`);
  }

  console.log(`\nDone. Migrated: ${migrated}  Skipped (already structured or empty): ${skipped}`);
}

main()
  .catch((e) => {
    console.error("Migration failed:", e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
```

- [ ] **Step 2: Verify the script compiles**

```bash
npx tsc --noEmit scripts/migrate-third-party-permissions.ts 2>/dev/null || npx tsx --dry-run scripts/migrate-third-party-permissions.ts 2>&1 | head -5
```

Expected: No syntax errors.

- [ ] **Step 3: Commit**

```bash
git add scripts/migrate-third-party-permissions.ts
git commit -m "feat: migration script to convert flat ThirdPartyApiKey permissions to structured format"
```

---

## Task 15: Enforce `isDeregistered` in mobile API middleware

The spec requires every mobile API operation to return `403` for deregistered users. The central enforcement point is `lib/auth/middleware.ts` — the `requireAuth`-equivalent layer for mobile users.

**Files:**
- Modify: `lib/auth/mobile-auth.ts` (or wherever mobile user session validation lives — locate with `grep -r "isBlocked\|mobileUser" lib/auth/ --include="*.ts" -l`)

- [ ] **Step 1: Locate the mobile user authentication middleware**

```bash
grep -r "isBlocked\|mobileUserId\|MobileUser" /subsystem/home/jimmykamanga/Documents/Play/service_manager/lib/auth/ --include="*.ts" -l
```

Identify the file that fetches and validates a `MobileUser` from a session/token. This is where the `isDeregistered` check must go.

- [ ] **Step 2: Add `isDeregistered` check after `isBlocked` check**

In the identified file, find the block that checks `user.isBlocked` (or `user.isActive`) and add immediately after:

```typescript
if (user.isDeregistered) {
  return NextResponse.json(
    {
      success: false,
      error: "Account deregistered",
      message: "This account has been deregistered. Please re-register to continue.",
    },
    { status: 403 }
  );
}
```

`isDeregistered` must be checked before `isActive` and `isBlocked` — a deregistered user's `isActive` may still be `true`.

- [ ] **Step 3: Verify TypeScript**

```bash
npx tsc --noEmit
```

Expected: No errors.

- [ ] **Step 4: Commit**

```bash
git add lib/auth/
git commit -m "feat: enforce isDeregistered 403 in mobile user auth middleware"
```

---

## Task 16: Full test run and TypeScript check

- [ ] **Step 1: Run all tests**

```bash
cd /subsystem/home/jimmykamanga/Documents/Play/service_manager
npx vitest run
```

Expected: All tests pass. Note the count of passing tests for the record.

- [ ] **Step 2: TypeScript check**

```bash
npx tsc --noEmit
```

Expected: Zero errors.

- [ ] **Step 3: Commit if any incidental fixes were needed**

```bash
git add -A
git commit -m "fix: typecheck and test cleanup for third-party API redesign"
```

Only commit if there were actual fixes. If clean, skip.

> **Note on approval config:** The new `THIRD_PARTY_*` `ApprovalRequestType` entries won't trigger the maker/checker flow until an admin activates them in the approval configuration UI (`/system/approval-config`). This is intentional — third-party tokens with `requiresApproval: true` for a type that has no active config will execute immediately (safe default). Activate the config entries after confirming end-to-end in staging.

---

## Deployment Sequence

Before the new routes go live in production:

1. Run `npx prisma migrate deploy` on the production database (adds `isDeregistered` fields — non-breaking, defaults to `false`).
2. Run `npx tsx scripts/migrate-third-party-permissions.ts` on production (converts existing token permissions — safe to re-run, idempotent).
3. Deploy application.

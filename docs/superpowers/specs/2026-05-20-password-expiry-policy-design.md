# Password Expiry Policy — Design Spec

**Date:** 2026-05-20
**Status:** Approved

---

## Overview

Admin users must rotate their password on a configurable schedule. When a password expires the user can still log in, but is immediately redirected to a forced password-change page and cannot access any other route until the change is complete. The last three password hashes are stored and rejected on reuse.

---

## Section 1 — Data Model

### 1.1 `AdminWebUser` — new field

```prisma
passwordChangedAt DateTime? @map("password_changed_at")
```

- `null` means the password was set before this feature existed and is treated as **never changed** (immediately expired when a policy is active).
- Set to `now()` on every successful password change (all three change paths).

### 1.2 New model `AdminWebPasswordHistory`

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

- One row per historical hash; rows beyond the most recent 3 are pruned on each password change.
- Stores bcrypt hashes — never plaintext.

### 1.3 `SystemConfiguration` — new key

| Key | Type | Default | Meaning |
|---|---|---|---|
| `password_expiry_days` | integer (stored as string) | `"90"` | Days before a password expires. `"0"` disables the policy. |

No new Prisma model needed — the existing `SystemConfiguration` key/value table is used via `ConfigurationService`.

---

## Section 2 — Policy Configuration UI

### 2.1 Settings page card

A new **"Security Policy"** card is added to `app/(dashboard)/system/settings/settings-form.tsx` alongside the existing Suspense Accounts card.

**Field:** Password Expiry (days) — numeric input, helper text: "Set to 0 to disable password expiry."

### 2.2 Server action

A new `updateSecurityPolicy` server action in `app/(dashboard)/system/settings/actions.ts` (alongside the existing `updateSuspenseAccounts`):

- Permission guard: `system_config` → `update`
- Approval type: `SYSTEM_SETTINGS_UPDATE` (existing — no new type needed)
- On approval bypass: calls `ConfigurationService.set("password_expiry_days", value, description, updatedBy)`
- On approval required: throws approval error, redirects to approvals page

### 2.3 ConfigurationService helper

```ts
static async getPasswordExpiryDays(): Promise<number> {
  const val = await this.get("password_expiry_days");
  if (val === null) return 90;       // default
  const n = parseInt(val, 10);
  return isNaN(n) || n < 0 ? 90 : n;
}
```

---

## Section 3 — Password Change Tracking

### 3.1 Shared utility

New file: `lib/auth/password-history.ts`

```ts
export async function updatePasswordWithHistory(
  userId: number,
  newPassword: string
): Promise<void>
```

Steps (all in a single Prisma transaction):

1. Fetch user's current `passwordHash`.
2. Fetch the last 3 `AdminWebPasswordHistory` rows for this user (ordered by `createdAt` desc).
3. Check `newPassword` against current hash + all history hashes using `bcrypt.compare`. If any match → throw `Error("PASSWORD_REUSED")` with message "You cannot reuse any of your last 3 passwords."
4. Hash the new password: `bcrypt.hash(newPassword, 12)`.
5. Insert the **current** (old) hash into `AdminWebPasswordHistory`.
6. Delete all `AdminWebPasswordHistory` rows for this user beyond the 3 most recent (keeping exactly 3 in history).
7. Update `AdminWebUser`: set `passwordHash = newHash`, `passwordChangedAt = now()`.

### 3.2 Integration points

All three existing password-change paths are updated to call `updatePasswordWithHistory` instead of performing a raw `prisma.adminWebUser.update`:

| File | Mutation/Route |
|---|---|
| `lib/graphql/schema/resolvers/adminWebUser.ts` | `adminWebResetPassword` |
| `app/api/auth/reset-password/route.ts` | `POST /api/auth/reset-password` |
| `app/api/profile/change-password/route.ts` | `POST /api/profile/change-password` |

The profile change-password route already verifies the current password before calling the update — this is unchanged. The `PASSWORD_REUSED` error is caught and returned as a `400` with the user-facing message.

---

## Section 4 — Login Expiry Check

### 4.1 JWT payload

`JWTPayload` in `lib/auth/jwt.ts` gets a new optional field:

```ts
passwordExpired?: boolean;
```

### 4.2 Login check (both entry points)

Applied after successful credential verification in:
- `lib/graphql/schema/resolvers/adminWebUser.ts` → `adminWebLogin`
- `app/api/auth/login/route.ts` → `POST /api/auth/login`

Logic:

```ts
const expiryDays = await ConfigurationService.getPasswordExpiryDays();
let passwordExpired = false;

if (expiryDays > 0) {
  const lastChanged = user.passwordChangedAt;
  if (!lastChanged) {
    passwordExpired = true; // null = never changed = expired
  } else {
    const daysSince = (Date.now() - lastChanged.getTime()) / 86_400_000;
    passwordExpired = daysSince > expiryDays;
  }
}
```

If `passwordExpired` is `true`:
- JWT is generated with `{ ..., passwordExpired: true }`.
- Login response JSON includes `passwordExpired: true`.
- The client (login page) redirects to `/force-change-password` on seeing this flag.

If `passwordExpired` is `false`: normal flow, no change.

---

## Section 5 — Middleware Gate

### 5.1 New file: `middleware.ts` (Next.js root)

The project currently has no root `middleware.ts`. This file is created at the repo root alongside `next.config.js`.

```
/middleware.ts   ← new
```

Logic:

1. Extract and verify `admin_token` cookie.
2. If token is valid and `payload.passwordExpired === true`:
   - Allow through: `/force-change-password`, `/api/auth/force-change-password`, `/api/auth/login`, `/api/auth/logout`, `/api/auth/refresh`, `/login`, `/api/auth/passkey/**`
   - Redirect everything else to `/force-change-password`
3. If token is absent or invalid: existing auth handling (redirect to `/login`).

### 5.2 Matcher config

```ts
export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.png$).*)"],
};
```

---

## Section 6 — Forced Password Change Page + API Route

### 6.1 Page: `app/(auth)/force-change-password/page.tsx`

- Sits in the existing `(auth)` route group alongside `reset-password` and `setup-password` — inherits the same `AuthSplitLayout` shell (no dashboard sidebar/nav).
- Three fields: **Current password**, **New password**, **Confirm new password**.
- Submits to `POST /api/auth/force-change-password`.
- Inline error display for:
  - Wrong current password
  - Password reuse (last 3)
  - Passwords don't match
  - Min length < 8
- On `200`: the response sets a new cookie (fresh JWT). Client redirects to `/`.

### 6.2 API route: `app/api/auth/force-change-password/route.ts`

Steps:

1. Extract and verify `admin_token` cookie. If absent or `passwordExpired !== true` → `401` (guards direct calls without an expired token).
2. Parse `{ currentPassword, newPassword }` from request body.
3. Fetch user by `userId` from JWT. If not found or inactive → `401`.
4. `bcrypt.compare(currentPassword, user.passwordHash)`. If mismatch → `400 "Current password is incorrect"`.
5. Call `updatePasswordWithHistory(user.id, newPassword)`. If throws `PASSWORD_REUSED` → `400` with the reuse message.
6. Generate a fresh JWT without `passwordExpired` and set it as the `admin_token` cookie (same cookie config as login).
7. Return `200 { message: "Password changed successfully" }`.

---

## Key Invariants

- `passwordChangedAt = null` is always treated as expired when a policy is active.
- History pruning keeps exactly the 3 most recent **previous** hashes (not including the current one about to be set).
- The middleware is the authoritative security gate — the page-level redirect from the login response is a UX convenience only.
- `password_expiry_days = 0` disables expiry globally; existing `passwordChangedAt` values are preserved.
- The `SYSTEM_SETTINGS_UPDATE` approval type already exists in the maker-checker system; no new approval type is required.
- The `updatePasswordWithHistory` utility runs all DB writes in a single transaction to prevent partial state.

---

## Files Created / Modified

| File | Action |
|---|---|
| `prisma/schema/active/models/AdminWebUser.prisma` | Add `passwordChangedAt` field |
| `prisma/schema/active/models/AdminWebPasswordHistory.prisma` | Create |
| `lib/auth/jwt.ts` | Add `passwordExpired?: boolean` to `JWTPayload` |
| `lib/auth/password-history.ts` | Create — `updatePasswordWithHistory` utility |
| `lib/services/configuration-service.ts` | Add `getPasswordExpiryDays()` |
| `lib/graphql/schema/resolvers/adminWebUser.ts` | Add expiry check in `adminWebLogin`, update `adminWebResetPassword` |
| `app/api/auth/login/route.ts` | Add expiry check |
| `app/api/auth/reset-password/route.ts` | Use `updatePasswordWithHistory` |
| `app/api/auth/force-change-password/route.ts` | Create |
| `app/api/profile/change-password/route.ts` | Use `updatePasswordWithHistory` |
| `app/(auth)/force-change-password/page.tsx` | Create |
| `app/(dashboard)/system/settings/settings-form.tsx` | Add Security Policy card |
| `app/(dashboard)/system/settings/actions.ts` | Add `updateSecurityPolicy` action |
| `middleware.ts` | Create (Next.js root middleware) |

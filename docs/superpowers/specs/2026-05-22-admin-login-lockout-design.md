# Admin Login Lockout Design

**Date:** 2026-05-22
**Status:** Approved

## Overview

Admin accounts currently have no brute-force protection — an attacker can attempt unlimited passwords with no consequence. This design adds a 3-attempt lockout with admin-only unlock via the existing maker/checker approval flow.

## Behaviour

- 3 consecutive wrong passwords lock the account (`lockedAt` is set)
- A locked account cannot log in and cannot self-recover
- Only an admin can unlock the account, subject to maker/checker approval
- A successful login before reaching 3 failures resets the counter to 0 and clears any stale `lockedAt`

## States

| `isActive` | `lockedAt` | Meaning | Recovery |
|---|---|---|---|
| `true` | `null` | Active, normal | — |
| `true` | set | Locked by failed attempts | Admin unlock (maker/checker) |
| `false` | any | Deactivated by admin | Admin re-enables |

These are independent flags. The login route checks `isActive` first, then `lockedAt`, so deactivated accounts always show the deactivation message regardless of lock state.

## Schema Changes

Two new columns on `admin_web_users` via Prisma migration:

```prisma
failedLoginAttempts  Int       @default(0)   @map("failed_login_attempts")
lockedAt             DateTime?               @map("locked_at")
```

`isActive` is unchanged and continues to represent explicit admin deactivation.

## Login Route (`app/api/auth/login/route.ts`)

Order of checks:

1. User not found → `"Invalid email or password"` (401)
2. `isActive = false` → `"Account is not active"` (401)
3. `lockedAt` is set → `"Account locked. Please contact your administrator."` (401) — no counter increment, no email
4. Wrong password:
   - Increment `failedLoginAttempts`
   - If count reaches 3: set `lockedAt = now()`, return locked message (401)
   - Below 3: return `"Invalid email or password"` (401) — no hint that a lockout is approaching
5. Correct password:
   - Reset `failedLoginAttempts = 0`, clear `lockedAt = null`
   - Continue with existing JWT/cookie flow

## Forgot-Password Route (`app/api/auth/forgot-password/route.ts`)

Add a check for `lockedAt`: if set, return the same generic response (`"If an account exists, a reset link has been sent."`) without generating a token or sending an email. This prevents a locked user from resetting their password and being confused when they still cannot log in.

## Reset-Password Route (`app/api/auth/reset-password/route.ts`)

No changes. Completing a password reset does **not** clear the lockout. `lockedAt` stays set until an admin explicitly unlocks the account.

## Admin Unlock Mutation

### New approval type
```ts
ADMIN_USER_UNLOCK = "ADMIN_USER_UNLOCK"
```

### New audit event
```ts
ADMIN_USER_UNLOCKED = 'admin.user_unlocked'
```

### New GraphQL mutation: `adminWebUnlockUser(id: ID!): AdminWebUser!`

Follows the same pattern as `adminWebUpdateUser`:

1. `requireAdminPermission(ctx, "admin_users", "update")`
2. `assertEntityNotLocked("AdminWebUser", id)` — blocks if another approval is already pending on this user
3. `checkApprovalRequired(ADMIN_USER_UNLOCK, ...)` — routes through maker/checker if configured
4. On execution: set `failedLoginAttempts = 0`, `lockedAt = null`
5. Audit log `ADMIN_USER_UNLOCKED`

## GraphQL Type Changes (`typeDefs/admin.ts`)

Expose new fields on `AdminWebUser`:

```graphql
lockedAt:             DateTime
failedLoginAttempts:  Int!
```

Add mutation:

```graphql
adminWebUnlockUser(id: ID!): AdminWebUser!
```

## Admin UI

- **Locked badge:** Display a `Locked` status badge (with `lockedAt` timestamp) alongside the existing Active/Inactive indicator on the admin user list and detail pages.
- **Unlock button:** Shown when `lockedAt` is set. Calls `adminWebUnlockUser`. The existing approval UI handles the maker/checker flow automatically — no special UI needed for the approval step.
- **Attempt count:** Optionally display `failedLoginAttempts` on the user detail page for context.

## Files to Change

| File | Change |
|---|---|
| `prisma/schema.prisma` | Add `failedLoginAttempts`, `lockedAt` to `AdminWebUser` |
| `prisma/migrations/...` | New migration |
| `app/api/auth/login/route.ts` | Lock check, counter increment, lock on 3rd failure |
| `app/api/auth/forgot-password/route.ts` | Skip locked accounts |
| `lib/approval/types.ts` | Add `ADMIN_USER_UNLOCK` |
| `lib/audit/audit-types.ts` | Add `ADMIN_USER_UNLOCKED` |
| `lib/graphql/schema/typeDefs/admin.ts` | Expose `lockedAt`, `failedLoginAttempts`, add mutation |
| `lib/graphql/schema/resolvers/adminWebUser.ts` | Add `adminWebUnlockUser` resolver |
| Admin UI (admin users list/detail) | Locked badge + Unlock action button |

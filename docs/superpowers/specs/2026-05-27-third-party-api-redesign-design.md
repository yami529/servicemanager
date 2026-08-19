# Third-Party API Redesign

**Date:** 2026-05-27
**Status:** Approved

---

## Problem Statement

The current third-party API surface is limited to a single registration flow (`/api/registrations`, `/api/registrations/status`). It cannot service user lifecycle management, merchant operations, forex, or admin user sync. The path structure is action-noun rather than resource-oriented, making it inconsistent and hard to extend.

Three additional gaps exist in the auth layer:
1. `GET /api/admin/third-party/clients` and `POST /api/admin/third-party/clients` have no `requireAuth` guard.
2. `adminUserId` is hardcoded to `1` in three routes (token generation, client creation, token revocation).
3. CIDR IP whitelist checking is stubbed — `ipInCidr` always returns `false`.

---

## Goals

- Replace the registration-only surface with a full resource-oriented API covering users, merchants, merchant-user relationships, forex, and admin user creation.
- Identify every resource by `customerNumber` (users) or `id` (merchants) — no phone/username ambiguity.
- Per-permission maker/checker control: each permission on a token can independently require approval before execution.
- Consistent `{ success, data, message }` response envelope across all endpoints.
- No API versioning in the path — routes live directly under `/api/`.
- Deprecate (not remove) `/api/registrations` and `/api/registrations/status` with a `Deprecation` response header.

---

## Non-Goals

- Wallet-context users — excluded from all user endpoints.
- Rate limiting enforcement — fields exist in the DB/JWT but enforcement middleware is out of scope here.
- CIDR IP checking fix — tracked separately.

---

## Route Map

### Users (`MobileUser`, contexts: `MOBILE_BANKING`, `AGENT`, `MERCHANT`, `VILLAGE_BANKING`)

| Method | Path | Permission | Description |
|--------|------|-----------|-------------|
| `POST` | `/api/users` | `users:create` | Register a new user (creates `RequestedRegistration`, processes immediately, returns resulting `MobileUser` or `pending` status if async) |
| `GET` | `/api/users/:customerNumber` | `users:read` | Get user + status + context + accounts |
| `PATCH` | `/api/users/:customerNumber` | `users:update` | Update profile fields |
| `POST` | `/api/users/:customerNumber/deactivate` | `users:deactivate` | Block user — sets `isBlocked: true`, `isActive: false`, revokes active sessions; accepts optional `blockReason`. Does **not** delete devices or clear `secretHash`. Use `DELETE /api/users/:customerNumber` to deregister. |
| `DELETE` | `/api/users/:customerNumber` | `users:delete` | Deregister user — sets `isDeregistered: true`, deletes all devices, clears memo word (`secretHash`); no hard deletion. Blocks all mobile operations until re-registered. |

### Merchants

| Method | Path | Permission | Description |
|--------|------|-----------|-------------|
| `POST` | `/api/merchants` | `merchants:create` | Create merchant |
| `GET` | `/api/merchants/:id` | `merchants:read` | Get merchant + accounts + assigned users |
| `PATCH` | `/api/merchants/:id` | `merchants:update` | Update merchant details |
| `DELETE` | `/api/merchants/:id` | `merchants:delete` | Deactivate merchant |

### Merchant ↔ User

| Method | Path | Permission | Description |
|--------|------|-----------|-------------|
| `POST` | `/api/merchants/:id/users` | `merchant-users:assign` | Assign user to merchant — body: `{ customerNumber: string }` |
| `DELETE` | `/api/merchants/:id/users/:customerNumber` | `merchant-users:remove` | Remove user from merchant |

### Forex

| Method | Path | Permission | Description |
|--------|------|-----------|-------------|
| `GET` | `/api/forex` | `forex:read` | List all active rates |
| `POST` | `/api/forex` | `forex:create` | Create a new currency rate |
| `PATCH` | `/api/forex/:currency` | `forex:update` | Update rate values for a currency |
| `DELETE` | `/api/forex/:currency` | `forex:delete` | Deactivate a currency rate |

### Admin Users (sync only)

| Method | Path | Permission | Description |
|--------|------|-----------|-------------|
| `POST` | `/api/admin-users` | `admin-users:create` | Create an admin user for sync |

---

## Auth & Permissions

### Permission structure on `ThirdPartyApiKey.permissions`

The `permissions` JSON field changes from a flat string array to a structured array. Each entry carries a `requiresApproval` flag that controls whether the operation goes through the maker/checker approval system.

```json
[
  { "key": "users:create",          "requiresApproval": false },
  { "key": "users:deactivate",      "requiresApproval": true  },
  { "key": "forex:update",          "requiresApproval": true  },
  { "key": "merchants:create",      "requiresApproval": false },
  { "key": "admin-users:create",    "requiresApproval": false }
]
```

This structure is **DB-authoritative** — the verify middleware already reads permissions from the DB on every request (overriding JWT payload), so toggling `requiresApproval` on a live token takes effect immediately without reissuing it.

### Full permission set

| Resource | Permissions |
|----------|-------------|
| `users` | `users:read` `users:create` `users:update` `users:deactivate` `users:delete` |
| `merchants` | `merchants:read` `merchants:create` `merchants:update` `merchants:delete` |
| `merchant-users` | `merchant-users:assign` `merchant-users:remove` |
| `forex` | `forex:read` `forex:create` `forex:update` `forex:delete` |
| `admin-users` | `admin-users:create` |

### Maker/checker flow

When `requiresApproval: true` for the matched permission:
1. Endpoint captures the full request payload.
2. Creates an approval request via the existing approval system (`ApprovalRequestType`).
3. Returns `202 Accepted`:

```json
{
  "success": true,
  "status": "pending_approval",
  "approvalId": "clx...",
  "message": "Operation submitted for approval"
}
```

4. When an admin approves, the dispatcher executes the captured payload against the same endpoint logic.

When `requiresApproval: false` — direct write, standard `200`/`201` response.

### Token generation UI (admin)

The token generation screen shows a checkbox matrix:

```
Permission              Allowed    Requires Approval
users:create              ☑            ☐
users:deactivate          ☑            ☑
users:delete              ☐            —
forex:read                ☑            ☐
forex:update              ☑            ☑
merchants:create          ☑            ☐
admin-users:create        ☑            ☐
```

"Requires Approval" is disabled and unchecked when "Allowed" is unchecked.

---

## Response Shapes

### Standard envelope

```json
{ "success": true,  "data": { ... }, "message": "..." }
{ "success": false, "error": "...", "message": "..." }
```

### `GET /api/users/:customerNumber`

```json
{
  "success": true,
  "data": {
    "id": 42,
    "customerNumber": "C001234",
    "username": "john.doe",
    "phoneNumber": "+265999000111",
    "context": "MOBILE_BANKING",
    "isActive": true,
    "isBlocked": false,
    "blockReason": null,
    "profile": {
      "firstName": "John",
      "lastName": "Doe",
      "email": "john@example.com"
    },
    "accounts": [
      {
        "accountNumber": "1000012345",
        "accountName": "John Doe",
        "accountType": "SAVINGS",
        "currency": "MWK",
        "isPrimary": true,
        "isActive": true
      }
    ],
    "createdAt": "2024-01-15T10:30:00Z",
    "updatedAt": "2024-05-20T08:00:00Z"
  }
}
```

Wallet accounts are excluded from `accounts[]`. Wallet-context users return `404`.

### `GET /api/merchants/:id`

```json
{
  "success": true,
  "data": {
    "id": "clx...",
    "name": "FDH Merchant Ltd",
    "customerNumber": "M00123",
    "isActive": true,
    "accounts": [
      {
        "accountNumber": "2000099999",
        "currency": "MWK",
        "isPrimary": true,
        "isActive": true
      }
    ],
    "users": [
      { "customerNumber": "C001234", "username": "john.doe" }
    ],
    "createdAt": "2024-03-01T00:00:00Z"
  }
}
```

### `GET /api/forex`

```json
{
  "success": true,
  "data": [
    {
      "currency": "USD",
      "name": "United States Dollar",
      "buying": "1850.000000",
      "selling": "1900.000000",
      "smallNoteBuying": "1800.000000",
      "smallNoteSelling": "1850.000000",
      "effectiveDate": "2026-05-27T00:00:00Z"
    }
  ]
}
```

---

## File Structure

New route files under `app/api/`:

```
app/api/
  users/
    route.ts                              POST (register), guarded by users:create
    [customerNumber]/
      route.ts                            GET (users:read), PATCH (users:update), DELETE (users:delete)
      deactivate/
        route.ts                          POST (users:deactivate)
  merchants/
    route.ts                              POST (merchants:create)
    [id]/
      route.ts                            GET (merchants:read), PATCH (merchants:update), DELETE (merchants:delete)
      users/
        route.ts                          POST (merchant-users:assign)
        [customerNumber]/
          route.ts                        DELETE (merchant-users:remove)
  forex/
    route.ts                              GET (forex:read), POST (forex:create)
    [currency]/
      route.ts                            PATCH (forex:update), DELETE (forex:delete)
  admin-users/
    route.ts                              POST (admin-users:create)
```

Existing routes modified:
- `app/api/registrations/route.ts` — add `Deprecation` header, keep logic intact.
- `app/api/registrations/status/route.ts` — add `Deprecation` header, keep logic intact.

---

## Changes to Existing Third-Party Infrastructure

### `lib/auth/third-party-jwt.ts`
- `ThirdPartyJWTPayload.permissions` type changes from `string[]` to `{ key: string; requiresApproval: boolean }[]`.
- `generateThirdPartyToken` accepts the new structured format.
- `verifyThirdPartyToken` returns the structured permissions — consumers check `requiresApproval` per operation.

### `lib/middleware/verify-third-party-token.ts`
- `verifyThirdPartyRequest` returns a `permission` object for the matched permission (including `requiresApproval`).
- Callers use this to decide whether to execute immediately or create an approval request.

### `app/api/admin/third-party/clients/route.ts`
- Add `requireAuth` to both `GET` and `POST` handlers (currently unguarded).
- Replace hardcoded `adminUserId = 1` with actual user from session.

### `app/api/admin/third-party/clients/[id]/tokens/route.ts`
- Replace hardcoded `adminUserId = 1` in `POST` handler.

### `app/api/admin/third-party/tokens/[tokenId]/route.ts`
- Replace hardcoded `adminUserId = 1` in `PATCH` and `DELETE` handlers.

### `lib/approval/types.ts`
- Add new `ApprovalRequestType` entries for each write permission that can require approval.

---

## Blocked User Status

### New fields on `MobileUser`

```prisma
isBlocked     Boolean   @default(false) @map("is_blocked")
blockedAt     DateTime? @map("blocked_at")
blockedBy     Int?      @map("blocked_by") // admin or system actor
blockReason   String?   @db.Text @map("block_reason")
```

### What `POST /api/users/:customerNumber/deactivate` does

Blocking is a reversible, non-destructive action. In a single transaction:

1. Set `isBlocked: true`, `isActive: false`, `blockedAt: now()`
2. Set `blockReason` from the request body (optional)
3. Revoke all active `DeviceSession` records for the user (`isActive: false`, `revokedAt: now()`)
4. Leave `MobileDevice` records, `secretHash`, accounts, profile, and transaction history untouched
5. The user remains in the database and can be reactivated / unblocked later

### Enforcement

Mobile API operations should check `isBlocked` after `isDeregistered` and before allowing the operation. If `true`, return `403` with:

```json
{
  "success": false,
  "error": "Account blocked",
  "message": "This account has been blocked. Please contact support."
}
```

### Unblock / reactivation path

A blocked user can be unblocked via the admin portal or by deregistering and then reactivating through `POST /api/users/:customerNumber/reactivate`. Reactivation clears the block state and sets `isActive: true`.

### `GET /api/users/:customerNumber` response when blocked

```json
{
  "success": true,
  "data": {
    ...
    "isActive": false,
    "isBlocked": true,
    "blockedAt": "2026-05-27T10:00:00Z",
    "blockReason": "Suspicious activity",
    "accounts": [...],
    "profile": {...}
  }
}
```

---

## Deregistered User Status

### New fields on `MobileUser`

```prisma
isDeregistered   Boolean   @default(false) @map("is_deregistered")
deregisteredAt   DateTime? @map("deregistered_at")
deregisteredBy   String?   @db.Text @map("deregistered_by") // actor identifier
```

### What `DELETE /api/users/:customerNumber` does

Deregistration is a destructive but reversible action. In a single transaction:

1. Set `isDeregistered: true`, `deregisteredAt: now()`, `deregisteredBy: <clientId from token>`
2. Delete all `MobileDevice` records for the user — removes push tokens, passkey credentials, FCM tokens, all registered devices
3. Clear `secretHash` (set to `null`) — memo word is wiped
4. Leave `isActive`, `isBlocked`, accounts, profile, and transaction history untouched

### Enforcement

Every mobile API operation (login, transactions, account queries) must check `isDeregistered` before proceeding. If `true`, return `403` with:

```json
{
  "success": false,
  "error": "Account deregistered",
  "message": "This account has been deregistered. Please re-register to continue."
}
```

`isDeregistered` takes precedence over `isActive` and `isBlocked` in the check order.

### Re-registration path

A deregistered user re-registers through the normal `POST /api/users` flow (or the existing mobile registration flow). When the `RequestedRegistration` is processed and approved:

1. Set `isDeregistered: false`, clear `deregisteredAt` and `deregisteredBy`
2. The user sets a new memo word on first login
3. Devices re-register normally through the existing device verification flow

### `GET /api/users/:customerNumber` response when deregistered

```json
{
  "success": true,
  "data": {
    ...
    "isDeregistered": true,
    "deregisteredAt": "2026-05-27T10:00:00Z",
    "accounts": [...],
    "profile": {...}
  }
}
```

Profile and accounts are still returned — the record exists, only active operations are blocked.

---

## Migration Notes

- Existing tokens with flat string permissions (`["registrations:read"]`) must be migrated to the structured format on deploy. A one-time migration script reads all `ThirdPartyApiKey` records, converts string arrays to `{ key, requiresApproval: false }[]`, and writes back.
- `isDeregistered`, `deregisteredAt`, `deregisteredBy` are new nullable/defaulted fields — Prisma migration is non-breaking (no downtime required).
- All existing mobile API middleware must add an `isDeregistered` check after this migration deploys.

# Approval System Hardening — Implementation Analysis

## Current State Assessment

### Section 1: Dispatcher Fixes & Dead Code Removal

**1a. MOBILE_USER_PASSWORD_RESET Dispatcher — MISSING**
- `lib/approval/dispatcher.ts` has NO dispatcher registered for `MOBILE_USER_PASSWORD_RESET`
- `lib/graphql/schema/resolvers/auth.ts:702` calls `checkApprovalRequired(MOBILE_USER_PASSWORD_RESET, ...)` and throws `APPROVAL_REQUIRED` if needed
- The actual reset logic lives in `auth.ts:730–782`:
  - Generates 6-digit password for WALLET context, 8-char alphanumeric otherwise
  - `bcrypt.hash(tempPassword, 12)`
  - `prisma.mobileUser.update({ passwordHash })`
  - `redis.set(\`RESET_PASSWORD:\${user.id}\`, "true")`
  - Sends SMS via `ESBSMSService.sendSMS()`
  - Sends email via `emailService.sendTemporaryPassword()`
  - Returns `{ success: true, tempPassword, message }`

**Impact:** When a `MOBILE_USER_PASSWORD_RESET` request is fully approved, `executeApprovalRequest` throws `"No dispatcher registered"` and the request goes to `FAILED` status. The password is never reset.

**1b. WALLET_USER_DELETE — DEAD CODE**
- `ApprovalRequestType.WALLET_USER_DELETE` exists in:
  - `lib/approval/types.ts:57`
  - `lib/approval/config.ts` (has a default config entry)
  - `lib/approval/dispatcher.ts:537–540` (registered dispatcher that does `prisma.walletTier.delete` — WRONG TABLE, should be `mobileUser` anyway)
  - `lib/graphql/schema/typeDefs/approvals.ts:77`
- No code path ever creates a `WALLET_USER_DELETE` approval request
- The dispatcher deletes from `walletTier` instead of `mobileUser` — clearly buggy/dead

---

### Section 2: New Guards + Dispatchers

**2a. External Banks**
- `EXTERNAL_BANK_UPDATE` already exists in types, config, and typeDefs
- `EXTERNAL_BANK_CREATE` and `EXTERNAL_BANK_DELETE` are MISSING from all 4 locations
- `app/(dashboard)/system/external-banks/actions.ts`:
  - `upsertExternalBank()` does direct `prisma.externalBank.update()` or `.create()` with NO approval check
  - `deleteExternalBank()` does direct `prisma.externalBank.delete()` with NO approval check
  - No `checkApprovalRequired` import exists in this file

**2b. Database Migration**
- `lib/graphql/schema/resolvers/migration.ts:177–398` — `runMutation` resolver
  - Sets status to `RUNNING` immediately
  - Executes the full migration logic inline
  - NO approval check anywhere
  - The spec says to extract execution logic to `lib/services/migration-executor.ts`

**2c. Backup Restore**
- `lib/graphql/schema/resolvers/backup.ts:127–153` — `restoreBackup` resolver
  - Calls `jobWorker.enqueue("RESTORE_BACKUP", ...)` immediately
  - NO approval check anywhere

---

### Section 3: Redis-First Lock Metadata

**Current State:**
- `lib/approval/redis-lock.ts`:
  - `setEntityLock(entityType, entityId, approvalRequestId, ttlSeconds)` stores plain string ID
  - `checkEntityLock()` returns `string | null` (the ID)
  - `batchCheckEntityLocks()` returns `Map<string, string>`
  - `rebuildLocksFromPendingRequests()` writes plain ID strings
- `lib/approval/check-lock.ts`:
  - `checkEntityApprovalLock()` gets Redis ID → then queries MongoDB for request details
  - Every lock check = 1 Redis read + 1 MongoDB read
- `lib/approval/service.ts`:
  - `createRequest()` calls `setEntityLock(..., request._id.toString(), ...)`
  - `approveRequest()` calls `castVote()` then `executeFullyApprovedRequest()` — no lock update mid-approval

**Target State:**
- Store JSON blob `{ requestId, type, currentLevel, requiredLevels, requestedBy, status }`
- `checkEntityApprovalLock()` reads full metadata from Redis, zero MongoDB reads
- `approveRequest()` updates lock level after each vote
- MongoDB fallback only for Redis restart / cache miss scenarios

---

### Section 4: UI Cross-operation Blocking

**Current State:**
- `hooks/use-entity-approval-lock.ts`:
  - GraphQL query does NOT request `type` field
  - Subscription does NOT request `type` field
  - Hook return interface has no `type` property
- `components/approvals/approval-guard.tsx`:
  - Hardcoded English text: `"Pending L{level}/{total}"`
  - Hardcoded amber colors: `bg-amber-50 text-amber-700 border-amber-200`
  - No `useI18n()` usage
  - Badge text is generic — doesn't say WHAT operation is pending
- `lib/i18n/dictionaries/en/approvals.ts`:
  - No `guard` section
  - No operation label mappings
- `lib/i18n/dictionaries/pt/approvals.ts`:
  - Same gaps as English

**Target State:**
- Hook returns `type` from request
- Badge shows operation name (e.g., "Reset Password pending L1/2")
- All text is i18n-translated
- Colors use theme tokens

---

## Files to Modify (Final Count: 20+)

### Section 1
1. `lib/approval/dispatcher.ts` — Add MOBILE_USER_PASSWORD_RESET dispatcher, remove WALLET_USER_DELETE
2. `lib/approval/types.ts` — Remove WALLET_USER_DELETE
3. `lib/approval/config.ts` — Remove WALLET_USER_DELETE default config
4. `lib/graphql/schema/typeDefs/approvals.ts` — Remove WALLET_USER_DELETE from GraphQL enum

### Section 2
5. `lib/approval/types.ts` — Add EXTERNAL_BANK_CREATE, EXTERNAL_BANK_DELETE
6. `lib/approval/config.ts` — Add default configs for EXTERNAL_BANK_CREATE/DELETE
7. `lib/approval/dispatcher.ts` — Add EXTERNAL_BANK_CREATE/UPDATE/DELETE, DATABASE_MIGRATION, BACKUP_RESTORE dispatchers
8. `lib/graphql/schema/typeDefs/approvals.ts` — Add EXTERNAL_BANK_CREATE/DELETE to GraphQL enum
9. `app/(dashboard)/system/external-banks/actions.ts` — Add approval guards to upsert/delete
10. `lib/graphql/schema/resolvers/migration.ts` — Add approval guard to runMigration
11. `lib/services/migration-executor.ts` — **NEW** — extracted migration execution
12. `lib/graphql/schema/resolvers/backup.ts` — Add approval guard to restoreBackup

### Section 3
13. `lib/approval/redis-lock.ts` — Store JSON blobs, add getEntityLockMetadata, updateEntityLockLevel
14. `lib/approval/check-lock.ts` — Use Redis metadata first, MongoDB fallback
15. `lib/approval/service.ts` — Pass metadata to setEntityLock, update lock level after vote
16. `lib/services/background/approval-redis-sync.ts` — Write JSON blobs on rebuild
17. `lib/graphql/schema/resolvers/approvals.ts` — entityPendingApproval uses Redis first

### Section 4
18. `lib/approval/operation-labels.ts` — **NEW** — type → operation key mapping
19. `hooks/use-entity-approval-lock.ts` — Add type to query/subscription/return
20. `components/approvals/approval-guard.tsx` — Type-aware i18n badge
21. `lib/i18n/dictionaries/en/approvals.ts` — Add guard section
22. `lib/i18n/dictionaries/pt/approvals.ts` — Add guard section (Portuguese)
23. `components/approvals/pending-approval-badge.tsx` — Check for same hardcoded text

### Audit (Section 4e)
24. Multiple `app/(dashboard)/**/[id]/page.tsx` files — Add ApprovalGuardedActions where missing

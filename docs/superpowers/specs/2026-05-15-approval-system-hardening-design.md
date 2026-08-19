# Approval System Hardening Design

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix silent dispatcher failures, add missing approval guards for high-risk system operations, make entity lock checks Redis-only, and make UI blocking type-aware with full i18n support.

**Architecture:** Four independent improvements that build on the existing maker/checker foundation: (1) dispatcher correctness fixes and dead code removal, (2) new guards + dispatchers for external banks, database migrations, and backup restore, (3) Redis JSON blobs replace the current ID-only lock storage so all lock checks are served from cache with zero MongoDB reads, (4) UI components become type-aware and fully translated.

**Tech Stack:** MongoDB (approval documents), Redis (lock blobs with JSON metadata), Prisma/PostgreSQL (dispatchers), GraphQL Yoga (resolver guards), Next.js Server Actions (external bank guards), TypeScript i18n dictionaries (en + pt).

---

## Section 1: Dispatcher Fixes & Dead Code Removal

### 1a. MOBILE_USER_PASSWORD_RESET Dispatcher

**Problem:** `checkApprovalRequired(MOBILE_USER_PASSWORD_RESET, ...)` in `auth.ts:702` creates an approval request correctly, but no dispatcher is registered. When the request reaches full approval, `executeApprovalRequest` throws `"No dispatcher registered"` and the request silently goes to `FAILED` status — the password reset never happens.

**Fix:** Register a dispatcher in `lib/approval/dispatcher.ts` that reproduces the reset logic from `auth.ts:730–742`:

- Fetch `mobileUser` by `userId` from payload `{ input: { userId: string } }`
- Generate temp password: 6-digit numeric for `context === "WALLET"`, 8-char alphanumeric otherwise
- `bcrypt.hash(tempPassword, 12)`
- `prisma.mobileUser.update({ where: { id }, data: { passwordHash } })`
- `redis.set(\`RESET_PASSWORD:\${userId}\`, "true")`
- Fetch profile, send SMS if `user.smsNotifications && user.phoneNumber`, send email if `user.emailNotifications && profile.email`
- Return `{ success: true, userId }`

**Files touched:** `lib/approval/dispatcher.ts`

---

### 1b. WALLET_USER_DELETE — Full Removal

**Rationale:** Wallet users should be blocked, not deleted. Deletion harms data integrity. The type is dead — no guard ever creates requests of this type, so no approval requests exist for it.

**Remove from all 4 files:**

| File | Change |
|------|--------|
| `lib/approval/types.ts` | Remove `WALLET_USER_DELETE` from `ApprovalRequestType` enum |
| `lib/approval/config.ts` | Remove `WALLET_USER_DELETE` entry from `DEFAULT_CONFIGS` |
| `lib/approval/dispatcher.ts` | Remove `registerDispatcher(ApprovalRequestType.WALLET_USER_DELETE, ...)` block |
| `lib/graphql/schema/typeDefs/approvals.ts` | Remove `WALLET_USER_DELETE` from `ApprovalRequestType` GraphQL enum |

---

## Section 2: New Guards + Dispatchers

### 2a. External Banks

**Problem:** `upsertExternalBank` and `deleteExternalBank` in `app/(dashboard)/system/external-banks/actions.ts` execute Prisma operations directly with no approval check.

**New enum entries required** (add to all 4 locations: `types.ts`, `config.ts`, `dispatcher.ts`, `typeDefs/approvals.ts`):
- `EXTERNAL_BANK_CREATE` — requiredLevels: 2, expiryHours: 72
- `EXTERNAL_BANK_DELETE` — requiredLevels: 3, expiryHours: 24

(`EXTERNAL_BANK_UPDATE` already exists with requiredLevels: 2, expiryHours: 72.)

**Guard changes in `actions.ts`:**

```ts
// upsertExternalBank — update branch (id && id !== "new")
const approvalCheck = await checkApprovalRequired(
  ApprovalRequestType.EXTERNAL_BANK_UPDATE,
  { id, name, code, institutionCode, type },
  adminId, adminName, adminEmail,
  "ExternalBank", id
);
if (approvalCheck.approvalRequired) {
  return { success: true, requiresApproval: true, message: approvalCheck.message };
}
// existing prisma.externalBank.update(...)

// upsertExternalBank — create branch
const approvalCheck = await checkApprovalRequired(
  ApprovalRequestType.EXTERNAL_BANK_CREATE,
  { name, code, institutionCode, type },
  adminId, adminName, adminEmail
);
if (approvalCheck.approvalRequired) {
  return { success: true, requiresApproval: true, message: approvalCheck.message };
}
// existing prisma.externalBank.create(...)

// deleteExternalBank
const approvalCheck = await checkApprovalRequired(
  ApprovalRequestType.EXTERNAL_BANK_DELETE,
  { id },
  adminId, adminName, adminEmail,
  "ExternalBank", id
);
if (approvalCheck.approvalRequired) {
  return { success: true, requiresApproval: true, message: approvalCheck.message };
}
// dispatcher handles smart delete (see below)
```

**Dispatchers:**

```ts
// EXTERNAL_BANK_CREATE
registerDispatcher(ApprovalRequestType.EXTERNAL_BANK_CREATE, async (payload) => {
  const { name, code, institutionCode, type } = payload as { ... };
  return prisma.externalBank.create({ data: { name, code, institutionCode, type } });
});

// EXTERNAL_BANK_UPDATE
registerDispatcher(ApprovalRequestType.EXTERNAL_BANK_UPDATE, async (payload) => {
  const { id, name, code, institutionCode, type } = payload as { ... };
  return prisma.externalBank.update({ where: { id }, data: { name, code, institutionCode, type } });
});

// EXTERNAL_BANK_DELETE — smart: soft-delete if beneficiaries reference it, hard-delete if not
registerDispatcher(ApprovalRequestType.EXTERNAL_BANK_DELETE, async (payload) => {
  const { id } = payload as { id: string };
  const beneficiaryCount = await prisma.beneficiary.count({ where: { externalBankId: id } });
  if (beneficiaryCount > 0) {
    // Beneficiaries reference this bank — deactivate to preserve referential integrity
    return prisma.externalBank.update({ where: { id }, data: { isActive: false } });
  }
  return prisma.externalBank.delete({ where: { id } });
});
```

---

### 2b. Database Migration

**Problem:** `runMigration` resolver in `lib/graphql/schema/resolvers/migration.ts:177` connects to source DB and runs the migration immediately with no approval check.

**Guard:** Add `checkApprovalRequired` at the top of `runMigration`, before `prisma.migration.update({ status: "RUNNING" })`. Payload: `{ id: string, duplicateStrategy: string }`. Entity: `("Migration", id)`.

**Dispatcher:**

```ts
registerDispatcher(ApprovalRequestType.DATABASE_MIGRATION, async (payload) => {
  const { id, duplicateStrategy } = payload as { id: string; duplicateStrategy: string };
  // Re-execute the full migration logic currently in runMigration resolver:
  // sourceClient connect → targetClient connect → query → insert → update status
  // Extract shared migration execution into lib/services/migration-executor.ts
  return executeMigration(id, duplicateStrategy);
});
```

The migration execution logic is extracted from the resolver into `lib/services/migration-executor.ts` so both the resolver (bypass path when approval disabled) and the dispatcher call the same function.

---

### 2c. Backup Restore

**Problem:** `restoreBackup` resolver in `lib/graphql/schema/resolvers/backup.ts:127` calls `jobWorker.enqueue("RESTORE_BACKUP", ...)` immediately with no approval check.

**Guard:** Add `checkApprovalRequired` before `jobWorker.enqueue`. Payload: `{ filename: string }`. No entity lock needed (restore is a global operation).

**Dispatcher:**

```ts
registerDispatcher(ApprovalRequestType.BACKUP_RESTORE, async (payload) => {
  const { filename, userId, userEmail, userName } = payload as { ... };
  await jobWorker.enqueue(
    "RESTORE_BACKUP",
    { filename, userId, userEmail, userName },
    { priority: 10, maxAttempts: 1 }
  );
  return true;
});
```

---

## Section 3: Redis-First Lock Metadata

### Current State

`approval:lock:{entityType}:{entityId}` stores only the approval request ID (plain string). `checkEntityApprovalLock` hits Redis to get the ID, then queries MongoDB to get `currentLevel`, `requiredLevels`, `requestedBy`, and `type` for the UI. Every lock check = 1 Redis + 1 MongoDB read.

### Target State

Store a JSON blob instead of a plain ID. MongoDB becomes append-only for approvals — zero reads for lock checks.

**Blob shape:**
```ts
interface LockMetadata {
  requestId: string;
  type: ApprovalRequestType;
  currentLevel: number;
  requiredLevels: number;
  requestedBy: { name: string | null; email: string };
  status: "PENDING";
}
```

### Changes Required

**`lib/approval/redis-lock.ts`:**

```ts
// setEntityLock: accept full metadata, store as JSON
export async function setEntityLock(
  entityType: string,
  entityId: string,
  metadata: LockMetadata,
  ttlSeconds: number
): Promise<boolean> {
  const key = buildLockKey(entityType, entityId);
  const result = await redis.set(key, JSON.stringify(metadata), "EX", ttlSeconds, "NX");
  return result === "OK";
}

// getEntityLockMetadata: parse JSON blob
export async function getEntityLockMetadata(
  entityType: string,
  entityId: string
): Promise<LockMetadata | null> {
  const raw = await redis.get(buildLockKey(entityType, entityId));
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

// updateEntityLockLevel: called after each approved vote
export async function updateEntityLockLevel(
  entityType: string,
  entityId: string,
  newLevel: number
): Promise<void> {
  const key = buildLockKey(entityType, entityId);
  const raw = await redis.get(key);
  if (!raw) return;
  const ttl = await redis.ttl(key);
  const metadata = JSON.parse(raw);
  metadata.currentLevel = newLevel;
  if (ttl > 0) await redis.set(key, JSON.stringify(metadata), "EX", ttl);
}
```

**`lib/approval/service.ts` — `createRequest`:**
Pass full `LockMetadata` to `setEntityLock` instead of just `request._id.toString()`.

**`lib/approval/service.ts` — `approveRequest`:**
After `castVote`, call `updateEntityLockLevel(entityType, entityId, updatedRequest.currentLevel)`.

**`lib/approval/check-lock.ts` — `checkEntityApprovalLock`:**
```ts
export async function checkEntityApprovalLock(entityType, entityId): Promise<LockCheckResult> {
  const metadata = await getEntityLockMetadata(entityType, entityId);
  if (metadata) {
    return {
      locked: true,
      metadata,
      message: `This ${entityType} has a pending ${metadata.type} awaiting approval ` +
               `(Level ${metadata.currentLevel}/${metadata.requiredLevels}). ` +
               `Only the request creator can cancel it.`,
    };
  }
  // Fallback: MongoDB (handles Redis restart before sync job runs)
  const request = await findPendingRequestByEntity(entityType, entityId);
  if (request) {
    return { locked: true, metadata: requestToMetadata(request), message: ... };
  }
  return { locked: false };
}
```

**`lib/graphql/schema/resolvers/approvals.ts` — `entityPendingApproval` query:**
Uses `getEntityLockMetadata` first. Falls back to MongoDB only on cache miss (Redis restart scenario).

**`lib/services/background/approval-redis-sync.ts` — `rebuildLocksFromPendingRequests`:**
Write JSON blobs instead of plain IDs when rebuilding after restart.

---

## Section 4: UI Cross-operation Blocking

### 4a. Operation Label Mapping

**New file: `lib/approval/operation-labels.ts`**

Pure data mapping, no i18n dependency. Maps `ApprovalRequestType` → i18n key within `approvals.guard.operations.*`:

```ts
export const APPROVAL_TYPE_OPERATION_KEY: Partial<Record<ApprovalRequestType, string>> = {
  MOBILE_USER_UPDATE:            "edit",
  MOBILE_USER_CREATE:            "create",
  MOBILE_USER_DELETE:            "delete",
  MOBILE_USER_BLOCK:             "block",
  MOBILE_USER_UNBLOCK:           "unblock",
  MOBILE_USER_PASSWORD_RESET:    "reset",
  MOBILE_USER_ACCOUNT_LINK:      "edit",
  MOBILE_USER_ACCOUNT_UNLINK:    "edit",
  MOBILE_USER_ACCOUNT_SET_PRIMARY: "edit",
  MOBILE_USER_ACCOUNT_FREEZE:    "edit",
  MOBILE_USER_ACCOUNT_UNFREEZE:  "edit",
  MOBILE_USER_PROFILE_UPDATE:    "edit",
  MOBILE_USER_PROFILE_CREATE:    "create",
  MOBILE_USER_PROFILE_DELETE:    "delete",
  ADMIN_USER_UPDATE:             "edit",
  ADMIN_USER_CREATE:             "create",
  ADMIN_USER_DELETE:             "delete",
  ROLE_UPDATE:                   "edit",
  ROLE_CREATE:                   "create",
  ROLE_DELETE:                   "delete",
  EXCHANGE_RATE_UPDATE:          "edit",
  EXCHANGE_RATE_CREATE:          "create",
  EXCHANGE_RATE_DELETE:          "delete",
  EXTERNAL_BANK_UPDATE:          "edit",
  EXTERNAL_BANK_CREATE:          "create",
  EXTERNAL_BANK_DELETE:          "delete",
  BILLER_UPDATE:                 "edit",
  BILLER_CREATE:                 "create",
  BILLER_DELETE:                 "delete",
  KYC_VERIFY:                    "verify",
  DEVICE_APPROVE:                "approve",
  DEVICE_REVOKE:                 "revoke",
  DEVICE_DELETE:                 "delete",
  BENEFICIARY_CREATE:            "create",
  BENEFICIARY_UPDATE:            "edit",
  BENEFICIARY_DELETE:            "delete",
  BENEFICIARY_TOGGLE_STATUS:     "edit",
  CHECKBOOK_APPROVE:             "approve",
  CHECKBOOK_REQUEST_UPDATE:      "edit",
  WALLET_TIER_CREATE:            "create",
  WALLET_TIER_UPDATE:            "edit",
  WALLET_TIER_DELETE:            "delete",
  APP_SCREEN_CREATE:             "create",
  APP_SCREEN_UPDATE:             "edit",
  APP_SCREEN_DELETE:             "delete",
  WORKFLOW_CREATE:               "create",
  WORKFLOW_UPDATE:               "edit",
  WORKFLOW_DELETE:               "delete",
  WORKFLOW_STEP_CREATE:          "create",
  WORKFLOW_STEP_UPDATE:          "edit",
  WORKFLOW_STEP_DELETE:          "delete",
  FORM_CREATE:                   "create",
  FORM_UPDATE:                   "edit",
  FORM_DELETE:                   "delete",
  TRANSLATION_CREATE:            "create",
  TRANSLATION_UPDATE:            "edit",
  TRANSLATION_DELETE:            "delete",
  SYSTEM_SETTINGS_UPDATE:        "edit",
  APPROVAL_CONFIG_UPDATE:        "edit",
  DATABASE_MIGRATION:            "migrate",
  BACKUP_RESTORE:                "restore",
  CARDLESS_WITHDRAWAL_APPROVE:   "approve",
  REGISTRATION_APPROVE:          "approve",
  ACCOUNT_CATEGORY_CREATE:       "create",
  ACCOUNT_CATEGORY_UPDATE:       "edit",
  ACCOUNT_CATEGORY_DELETE:       "delete",
  THIRD_PARTY_UPDATE:            "edit",
  SUPPORT_TICKET_CLOSE:          "approve",
};

export function getOperationKey(type: ApprovalRequestType): string {
  return APPROVAL_TYPE_OPERATION_KEY[type] ?? "change";
}
```

---

### 4b. i18n Keys

**Add `guard` section to `lib/i18n/dictionaries/en/approvals.ts`:**

```ts
guard: {
  operations: {
    edit:    "Edit",
    delete:  "Delete",
    block:   "Block",
    unblock: "Unblock",
    create:  "Create",
    approve: "Approve",
    reset:   "Reset Password",
    migrate: "Migration",
    restore: "Restore",
    revoke:  "Revoke",
    verify:  "Verify",
    change:  "Change",
  },
  pendingBadge:   "{operation} pending L{level}/{total}",
  pendingTooltip: "Submitted by {submitter} — all actions blocked until resolved",
},
```

**Add matching `guard` section to `lib/i18n/dictionaries/pt/approvals.ts`:**

```ts
guard: {
  operations: {
    edit:    "Edição",
    delete:  "Eliminação",
    block:   "Bloqueio",
    unblock: "Desbloqueio",
    create:  "Criação",
    approve: "Aprovação",
    reset:   "Redefinição de Senha",
    migrate: "Migração",
    restore: "Restauro",
    revoke:  "Revogação",
    verify:  "Verificação",
    change:  "Alteração",
  },
  pendingBadge:   "{operation} pendente N{level}/{total}",
  pendingTooltip: "Submetido por {submitter} — todas as ações bloqueadas até resolução",
},
```

---

### 4c. Hook Update

**`hooks/use-entity-approval-lock.ts`** — add `type` to `ENTITY_PENDING_APPROVAL_QUERY` and `ENTITY_APPROVAL_UPDATED_SUBSCRIPTION`. Return `type` from the hook.

---

### 4d. Component Updates

**`components/approvals/approval-guard.tsx`:**

Both `ApprovalGuard` and `ApprovalGuardedActions`:
1. Add `const { translate } = useI18n()`
2. Get `operationKey` via `getOperationKey(request.type)`
3. Resolve label: `translate(\`approvals.guard.operations.${operationKey}\`)`
4. Build badge text: `translate("approvals.guard.pendingBadge")` with `{operation}`, `{level}`, `{total}` substituted
5. Build tooltip: `translate("approvals.guard.pendingTooltip")` with `{submitter}` substituted

---

### 4e. Detail Page Audit

Audit all `app/(dashboard)/**/[id]/page.tsx` files. For each detail page that has Edit/Delete/action buttons, verify `ApprovalGuardedActions` wraps those buttons with the correct `entityType` and `entityId`. Add where missing.

**Known detail pages to check:**
- `mobile-banking/users/[id]/page.tsx`
- `wallet/users/[id]/page.tsx`
- `system/roles/[id]/page.tsx`
- `system/external-banks/[id]/page.tsx`
- `system/workflows/[id]/page.tsx`
- `system/app-screens/[id]/page.tsx`
- `administration/approvals` (live state — keep `network-only`, no lock badge needed)

---

## File Map

| File | Change |
|------|--------|
| `lib/approval/types.ts` | Remove `WALLET_USER_DELETE` |
| `lib/approval/config.ts` | Remove `WALLET_USER_DELETE` default config |
| `lib/approval/dispatcher.ts` | Add `MOBILE_USER_PASSWORD_RESET`, `EXTERNAL_BANK_CREATE/UPDATE/DELETE`, `DATABASE_MIGRATION`, `BACKUP_RESTORE`; remove `WALLET_USER_DELETE` |
| `lib/approval/redis-lock.ts` | `setEntityLock` stores JSON blob; add `getEntityLockMetadata`, `updateEntityLockLevel` |
| `lib/approval/check-lock.ts` | Use `getEntityLockMetadata`; MongoDB fallback only |
| `lib/approval/service.ts` | Pass full metadata to `setEntityLock`; call `updateEntityLockLevel` after vote |
| `lib/approval/operation-labels.ts` | **New** — type → operation key mapping |
| `lib/services/background/approval-redis-sync.ts` | Write JSON blobs on rebuild |
| `lib/services/migration-executor.ts` | **New** — extracted migration execution logic |
| `lib/graphql/schema/resolvers/approvals.ts` | `entityPendingApproval` uses Redis metadata first |
| `lib/graphql/schema/resolvers/migration.ts` | Add `checkApprovalRequired` guard to `runMigration` |
| `lib/graphql/schema/resolvers/backup.ts` | Add `checkApprovalRequired` guard to `restoreBackup` |
| `lib/graphql/schema/typeDefs/approvals.ts` | Add `EXTERNAL_BANK_CREATE/DELETE`; remove `WALLET_USER_DELETE` |
| `app/(dashboard)/system/external-banks/actions.ts` | Add `checkApprovalRequired` to upsert + delete |
| `hooks/use-entity-approval-lock.ts` | Add `type` to query + subscription; return `type` |
| `components/approvals/approval-guard.tsx` | Add `useI18n`, type-aware badge with i18n |
| `lib/i18n/dictionaries/en/approvals.ts` | Add `guard` section |
| `lib/i18n/dictionaries/pt/approvals.ts` | Add `guard` section |
| `app/(dashboard)/**/[id]/page.tsx` | Audit + add missing `ApprovalGuardedActions` |

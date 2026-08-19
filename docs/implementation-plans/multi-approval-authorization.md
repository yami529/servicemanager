# Multi-Approval Authorization / Maker-Checker Implementation Plan

## 1. Executive Summary

This document outlines the implementation of a **Multi-Approval Authorization System** (also known as "Maker-Checker") for the FDH Bank Service Manager admin panel. The system ensures that critical administrative actions require **N independent approvers** (configurable 1–10 levels) before they become permanent.

**Key Principles:**
- **Configurable Approval Levels**: Each feature can require 1–10 approval levels.
- **Sequential Approval**: Level 1 must approve before Level 2, and so on.
- **No Duplicate Approvers**: The same user cannot approve at multiple levels for the same request.
- **Maker ≠ Any Checker**: The user who initiates a change cannot approve it at any level.
- **Super Admin Compliance**: Even Super Admin must follow the approval flow — no bypass.
- **Rejection is Final**: Once rejected, the request is dead. The maker must create a new request.
- **Configurable Expiry**: Each feature type has its own expiry window (hours).
- **Immutable Audit Trail**: Every approval action is logged permanently.

---

## 2. Features Requiring Multi-Approval Guard

Based on a comprehensive audit of the codebase, the following features are classified by **risk level** and **approval requirement**.

### 🔴 Critical — Should Default to 2–3 Levels

| # | Feature | Current Permission | Suggested Levels | Suggested Expiry |
|---|---------|-------------------|------------------|------------------|
| 1 | **Create / Update / Delete Admin Users** | `admin_users:create`, `admin_users:update`, `admin_users:delete` | 3 | 12h |
| 2 | **Create / Update / Delete Roles & Permissions** | `roles:create`, `roles:update`, `roles:delete` | 3 | 12h |
| 3 | **Approve Checkbook Requests** | `checkbook_requests:approve` | 2 | 24h |
| 4 | **Approve Registration Requests** | `registration_requests:approve` | 2 | 24h |
| 5 | **Process Mobile Banking Transactions** (admin-initiated) | `transactions:create`, `transactions:approve` | 3 | 12h |
| 6 | **Process Wallet Tier Changes** | `wallet:update` | 2 | 24h |
| 7 | **Process KYC Verifications** | `wallet:update` | 2 | 24h |
| 8 | **Approve Cardless Withdrawals** | `cardless_withdrawals:approve` | 2 | 12h |
| 9 | **Update System Settings** (T24 URLs, SMTP, Firebase, etc.) | `system_config:update` | 2 | 72h |
| 10 | **Update Exchange Rates** | `system_config:update` | 2 | 24h |
| 11 | **Update External Bank Configurations** | `system_config:update` | 2 | 72h |
| 12 | **Execute Database Migrations** | `system_config:update` | 3 | 72h |
| 13 | **Restore Backups** | `backups:restore` | 3 | 24h |
| 14 | **Update Mobile App Screens / Workflows / Forms** | `system_config:update` | 2 | 72h |

### 🟠 High — Should Default to 2 Levels

| # | Feature | Current Permission | Suggested Levels | Suggested Expiry |
|---|---------|-------------------|------------------|------------------|
| 15 | **Delete / Deactivate Mobile Users** | `mobile_users:delete`, `mobile_users:update` | 2 | 24h |
| 16 | **Delete / Deactivate Wallet Users** | `wallet:delete`, `wallet:update` | 2 | 24h |
| 17 | **Update Billers Configuration** | `system_config:update` | 2 | 48h |
| 18 | **Process Bulk Operations** (bulk status changes, bulk deletes) | Various | 2 | 24h |
| 19 | **Update Third-Party API Clients / Endpoints** | `system_config:update` | 2 | 72h |
| 20 | **Close Support Tickets** (with resolution affecting customer) | `support_tickets:close` | 1 | 48h |

### 🟡 Medium — Optional / Configurable (Default 1 Level or Off)

| # | Feature | Current Permission | Suggested Levels | Suggested Expiry |
|---|---------|-------------------|------------------|------------------|
| 21 | **Create / Update / Delete Beneficiaries** (admin-initiated) | `mobile_users:update` | 1 | 48h |
| 22 | **Update Scheduled Payments** (admin-initiated) | `transactions:update` | 1 | 48h |
| 23 | **Update Account Categories** | `system_config:update` | 1 | 72h |
| 24 | **Update Branch Locations / FAQs / T&Cs** | `support_tickets:update` | 1 | 72h |

### 🟢 Low — No Approval Required (Read-Only / Low Risk)

| # | Feature | Reason |
|---|---------|--------|
| 25 | **View Dashboard Stats** | Read-only; no data mutation |
| 26 | **View Mobile Users / Accounts / Transactions** | Read-only |
| 27 | **View Audit Logs** | Read-only; already immutable |
| 28 | **View Login Attempts** | Read-only |
| 29 | **Export Reports** | Read-only; no mutation |
| 30 | **View Backups** | Read-only |

---

## 3. Current Architecture Analysis

### 3.1 Authentication & Authorization

| Component | Current State |
|-----------|---------------|
| **Auth Method** | Cookie-based JWT (`admin_token`) |
| **User Model** | `AdminWebUser` with `roleId` (nullable) |
| **Role Model** | `Role` → `RolePermission` → `Permission` |
| **Permission Format** | `resource:action` (e.g., `admin_users:create`) |
| **Super Admin** | Role name exactly `"Super Admin"` gets wildcard `"*:*"` |
| **GraphQL Guards** | `requireAdminPermission(context, resource, action)` |
| **Frontend Guards** | `usePermissions()` hook with `hasPermission(resource, action)` |

### 3.2 Existing Approval Patterns

| Pattern | Location | Reuse Potential |
|---------|----------|-----------------|
| **Checkbook Request Approval** | `lib/graphql/schema/resolvers/checkbookRequest.ts` | **High** — Best existing model: `PENDING → APPROVED → READY_FOR_COLLECTION → COLLECTED` with `approvedBy` / `approvedAt` fields |
| **Registration Request Approval** | `lib/graphql/schema/resolvers/registration.ts` | **High** — Has `processedBy`, `processedAt`, `processLog` |
| **Transaction Status History** | `prisma/schema.prisma` | **High** — `FdhTransactionStatusHistory` tracks `fromStatus → toStatus` with `reason` and `actorId` |
| **Workflow Engine** | `lib/services/workflow/` | **Medium** — Could add `APPROVAL` step type to existing workflow engine |
| **Background Jobs** | `lib/services/background/` | **High** — `BackgroundJob` + `JobWorker` can queue post-approval execution |
| **Audit Logging** | `lib/audit/` | **High** — `auditLogger.logAdminAction()` with `AuditEventType` enum |

### 3.3 Gaps in Current System

1. **No multi-approval concept**: All approvals are single-step.
2. **No separation of duties**: The same admin can initiate and approve.
3. **No configurable levels**: Cannot require 3+ approvers.
4. **No approval queue**: No central place to view pending approvals.
5. **No configurable expiry**: Pending approvals sit indefinitely.
6. **No rejection finality**: Rejected items can be confused with editable drafts.

---

## 4. Proposed Multi-Approval Architecture

### 4.1 Core Concepts

```
┌─────────────┐     ┌─────────────────┐     ┌─────────────────┐     ┌─────────────────┐
│   MAKER     │────▶│ APPROVAL REQUEST │────▶│  LEVEL 1        │────▶│  LEVEL 2        │
│ (Initiator) │     │   (Pending)      │     │  (First Checker)│     │  (Second Checker)│
└─────────────┘     └─────────────────┘     └─────────────────┘     └─────────────────┘
                                                                               │
                                                                               ▼
                                                                        ┌─────────────────┐
                                                                       │  LEVEL N        │
                                                                        │  (Final Checker)│
                                                                        └─────────────────┘
                                                                               │
                                                                               ▼
                                                                        ┌─────────────────┐
                                                                        │   EXECUTION     │
                                                                        │ (Change Applied)│
                                                                        └─────────────────┘
```

**Rules:**
- Maker **cannot** approve at **any** level.
- The **same user** cannot approve at **multiple levels** for the same request.
- Approval is **sequential**: Level N can only approve after Level N-1 has approved.
- If **any** level rejects, the request is **immediately rejected** and **cannot be resubmitted**.
- After the **final required level** approves, execution triggers automatically.
- Super Admin **must** follow the same rules — **no bypass**.

### 4.2 Approval Configuration

Each `ApprovalRequestType` has a configurable policy:

| Setting | Description |
|---------|-------------|
| `requiredLevels` | Number of approval levels needed (1–10) |
| `expiryHours` | Hours until the request auto-expires |
| `isActive` | Whether this feature is guarded by approval |

**Example Configurations:**

| Feature Type | Required Levels | Expiry Hours |
|--------------|-----------------|--------------|
| `ADMIN_USER_CREATE` | 3 | 12 |
| `CHECKBOOK_APPROVE` | 2 | 24 |
| `SYSTEM_SETTINGS_UPDATE` | 2 | 72 |
| `SUPPORT_TICKET_CLOSE` | 1 | 48 |

---

## 5. Database Schema Design

### 5.1 New Enums

```prisma
enum ApprovalRequestStatus {
  PENDING
  FULLY_APPROVED
  REJECTED
  EXPIRED
  CANCELLED
}

enum ApprovalRequestType {
  ADMIN_USER_CREATE
  ADMIN_USER_UPDATE
  ADMIN_USER_DELETE
  ROLE_CREATE
  ROLE_UPDATE
  ROLE_DELETE
  CHECKBOOK_APPROVE
  REGISTRATION_APPROVE
  TRANSACTION_CREATE
  WALLET_TIER_UPDATE
  KYC_VERIFY
  CARDLESS_WITHDRAWAL_APPROVE
  SYSTEM_SETTINGS_UPDATE
  EXCHANGE_RATE_UPDATE
  EXTERNAL_BANK_UPDATE
  DATABASE_MIGRATION
  BACKUP_RESTORE
  APP_SCREEN_UPDATE
  WORKFLOW_UPDATE
  FORM_UPDATE
  MOBILE_USER_DELETE
  WALLET_USER_DELETE
  BILLER_UPDATE
  BULK_OPERATION
  THIRD_PARTY_UPDATE
  SUPPORT_TICKET_CLOSE
}

enum ApprovalVoteAction {
  APPROVE
  REJECT
}
```

### 5.2 New Models

```prisma
model ApprovalConfig {
  id             String              @id @default(cuid())
  type           ApprovalRequestType @unique
  requiredLevels Int                 @default(2) @map("required_levels")
  expiryHours    Int                 @default(24) @map("expiry_hours")
  isActive       Boolean             @default(true) @map("is_active")
  createdAt      DateTime            @default(now()) @map("created_at")
  updatedAt      DateTime            @updatedAt @map("updated_at")

  @@map("approval_configs")
}

model ApprovalRequest {
  id               String                @id @default(cuid())
  type             ApprovalRequestType
  status           ApprovalRequestStatus @default(PENDING)
  targetEntityType String?               @map("target_entity_type")
  targetEntityId   String?               @map("target_entity_id")
  payload          Json
  payloadHash      String                @map("payload_hash")

  // Maker (initiator)
  requestedById String     @map("requested_by_id")
  requestedBy   AdminWebUser @relation("ApprovalRequestsRequested", fields: [requestedById], references: [id])
  requestedAt   DateTime   @default(now()) @map("requested_at")

  // Progress tracking
  currentLevel   Int @default(0) @map("current_level")
  requiredLevels Int @default(2) @map("required_levels")

  // Expiration
  expiresAt DateTime? @map("expires_at")

  // Execution tracking
  executedAt      DateTime? @map("executed_at")
  executionResult Json?     @map("execution_result")
  executionError  String?   @map("execution_error")

  // Audit
  createdAt DateTime @default(now()) @map("created_at")
  updatedAt DateTime @updatedAt @map("updated_at")

  // Relations
  approvals ApprovalVote[]
  history   ApprovalRequestHistory[]

  @@index([status])
  @@index([type])
  @@index([requestedById])
  @@index([targetEntityType, targetEntityId])
  @@map("approval_requests")
}

model ApprovalVote {
  id                String   @id @default(cuid())
  approvalRequestId String   @map("approval_request_id")
  approvalRequest   ApprovalRequest @relation(fields: [approvalRequestId], references: [id], onDelete: Cascade)

  approverId String     @map("approver_id")
  approver   AdminWebUser @relation("ApprovalVotes", fields: [approverId], references: [id])

  level  Int                // 1, 2, 3, etc.
  action ApprovalVoteAction // APPROVE or REJECT

  note String?

  createdAt DateTime @default(now()) @map("created_at")

  // One user can only vote once per request
  @@unique([approvalRequestId, approverId])
  // Only one vote per level per request
  @@unique([approvalRequestId, level])
  @@map("approval_votes")
}

model ApprovalRequestHistory {
  id                String   @id @default(cuid())
  approvalRequestId String   @map("approval_request_id")
  approvalRequest   ApprovalRequest @relation(fields: [approvalRequestId], references: [id], onDelete: Cascade)

  fromStatus ApprovalRequestStatus @map("from_status")
  toStatus   ApprovalRequestStatus @map("to_status")

  actorId String  @map("actor_id")
  reason  String?

  createdAt DateTime @default(now()) @map("created_at")

  @@index([approvalRequestId])
  @@map("approval_request_history")
}
```

### 5.3 Updates to AdminWebUser

```prisma
model AdminWebUser {
  // ... existing fields ...

  requestedApprovals ApprovalRequest[] @relation("ApprovalRequestsRequested")
  approvalVotes      ApprovalVote[]    @relation("ApprovalVotes")
}
```

---

## 6. API / GraphQL Design

### 6.1 New GraphQL Types

```graphql
type ApprovalConfig {
  id: ID!
  type: ApprovalRequestType!
  requiredLevels: Int!
  expiryHours: Int!
  isActive: Boolean!
  createdAt: DateTime!
  updatedAt: DateTime!
}

type ApprovalRequest {
  id: ID!
  type: ApprovalRequestType!
  status: ApprovalRequestStatus!
  targetEntityType: String
  targetEntityId: String
  payload: JSON!
  payloadHash: String!

  requestedBy: AdminWebUser!
  requestedAt: DateTime!

  currentLevel: Int!
  requiredLevels: Int!

  expiresAt: DateTime
  executedAt: DateTime
  executionResult: JSON
  executionError: String

  approvals: [ApprovalVote!]!
  history: [ApprovalRequestHistory!]!
  createdAt: DateTime!
  updatedAt: DateTime!
}

type ApprovalVote {
  id: ID!
  approver: AdminWebUser!
  level: Int!
  action: ApprovalVoteAction!
  note: String
  createdAt: DateTime!
}

type ApprovalRequestHistory {
  id: ID!
  fromStatus: ApprovalRequestStatus!
  toStatus: ApprovalRequestStatus!
  actorId: ID!
  reason: String
  createdAt: DateTime!
}

type ApprovalStats {
  pendingMyApprovalCount: Int!
  myRequestsPendingCount: Int!
  approvedTodayCount: Int!
  rejectedTodayCount: Int!
}
```

### 6.2 New GraphQL Queries

```graphql
extend type Query {
  # List approval requests (admin inbox)
  approvalRequests(
    status: ApprovalRequestStatus
    type: ApprovalRequestType
    requestedById: ID
    limit: Int
    offset: Int
  ): [ApprovalRequest!]!

  approvalRequest(id: ID!): ApprovalRequest

  # My pending approvals (requests where I can be the next approver)
  myPendingApprovals: [ApprovalRequest!]!

  # My requests (requests I created)
  myApprovalRequests: [ApprovalRequest!]!

  # Stats for dashboard badge
  approvalStats: ApprovalStats!

  # Approval configuration for a feature type
  approvalConfig(type: ApprovalRequestType!): ApprovalConfig!

  # All approval configurations
  approvalConfigs: [ApprovalConfig!]!
}
```

### 6.3 New GraphQL Mutations

```graphql
extend type Mutation {
  # Create an approval request (Maker action)
  createApprovalRequest(
    type: ApprovalRequestType!
    targetEntityType: String
    targetEntityId: String
    payload: JSON!
    expiresAt: DateTime
  ): ApprovalRequest!

  # Approve at the next level (any qualified admin)
  # Automatically determines the level based on currentLevel + 1
  approveRequest(
    id: ID!
    note: String
  ): ApprovalRequest!

  # Reject (any qualified admin can reject at any time)
  rejectApprovalRequest(
    id: ID!
    reason: String!
  ): ApprovalRequest!

  # Cancel (only the maker can cancel, and only while PENDING)
  cancelApprovalRequest(
    id: ID!
  ): ApprovalRequest!

  # Admin: Update approval configuration for a feature type
  updateApprovalConfig(
    type: ApprovalRequestType!
    requiredLevels: Int
    expiryHours: Int
    isActive: Boolean
  ): ApprovalConfig!
}
```

### 6.4 Approval Logic Flow

```
User clicks "Create Admin User"
    │
    ▼
[CLIENT] CreateApprovalRequest mutation
    │
    ▼
[SERVER] Validate:
    - User has permission for the target action
    - ApprovalConfig exists and isActive
    - Payload hash generated
    - expiresAt = now + config.expiryHours
    │
    ▼
[DB] Create ApprovalRequest (status: PENDING, currentLevel: 0)
[LOG] auditLogger.log({ eventType: APPROVAL_REQUESTED })
[PUBSUB] Publish APPROVAL_REQUEST_CREATED
    │
    ▼
Approver sees request in "My Pending Approvals"
    │
    ▼
Approver clicks "Approve"
    │
    ▼
[SERVER] Validate:
    - Request is PENDING
    - Approver ≠ Maker
    - Approver hasn't voted on this request
    - Approver has approval_requests:approve permission
    - Request hasn't expired
    │
    ▼
[DB] Create ApprovalVote (level: currentLevel + 1, action: APPROVE)
[DB] Update ApprovalRequest (currentLevel: currentLevel + 1)
[LOG] auditLogger.log({ eventType: APPROVAL_GRANTED })
[PUBSUB] Publish APPROVAL_REQUEST_UPDATED
    │
    ▼
Is currentLevel == requiredLevels?
    │
    ├── YES ──▶ [DB] Update status: FULLY_APPROVED
    │           [EXECUTE] Run dispatcher for this type
    │           [DB] Update executedAt, executionResult
    │           [LOG] auditLogger.log({ eventType: APPROVAL_EXECUTED })
    │           [PUBSUB] Publish APPROVAL_REQUEST_COMPLETED
    │
    └── NO ───▶ [PUBSUB] Publish APPROVAL_REQUEST_UPDATED
                (Wait for next approver)
```

### 6.5 Rejection Logic

```
Approver clicks "Reject"
    │
    ▼
[SERVER] Validate same rules as approve
    │
    ▼
[DB] Create ApprovalVote (level: currentLevel + 1, action: REJECT)
[DB] Update ApprovalRequest (status: REJECTED)
[LOG] auditLogger.log({ eventType: APPROVAL_DENIED })
[PUBSUB] Publish APPROVAL_REQUEST_REJECTED
    │
    ▼
Maker is notified. Maker must create a NEW request.
NO editing or resubmitting the rejected request.
```

### 6.6 Execution Dispatcher

```typescript
// lib/approval/dispatcher.ts

const dispatchers: Record<ApprovalRequestType, (payload: unknown) => Promise<unknown>> = {
  ADMIN_USER_CREATE: async (payload) => {
    return prisma.adminWebUser.create({ data: payload });
  },
  ADMIN_USER_UPDATE: async (payload) => {
    const { id, ...data } = payload as any;
    return prisma.adminWebUser.update({ where: { id }, data });
  },
  ADMIN_USER_DELETE: async (payload) => {
    const { id } = payload as any;
    return prisma.adminWebUser.delete({ where: { id } });
  },
  ROLE_CREATE: async (payload) => {
    const { permissions, ...data } = payload as any;
    // Create role + sync permissions
    return createRoleWithPermissions(data, permissions);
  },
  ROLE_UPDATE: async (payload) => {
    const { id, permissions, ...data } = payload as any;
    return updateRoleWithPermissions(id, data, permissions);
  },
  ROLE_DELETE: async (payload) => {
    const { id } = payload as any;
    return prisma.role.delete({ where: { id } });
  },
  CHECKBOOK_APPROVE: async (payload) => {
    const { id } = payload as any;
    return updateCheckbookRequestStatus(id, "APPROVED");
  },
  REGISTRATION_APPROVE: async (payload) => {
    const { id } = payload as any;
    return processRegistration(id);
  },
  SYSTEM_SETTINGS_UPDATE: async (payload) => {
    const { key, value } = payload as any;
    return updateSystemSetting(key, value);
  },
  EXCHANGE_RATE_UPDATE: async (payload) => {
    const { rates } = payload as any;
    return updateExchangeRates(rates);
  },
  DATABASE_MIGRATION: async (payload) => {
    const { migrationId } = payload as any;
    return executeMigration(migrationId);
  },
  BACKUP_RESTORE: async (payload) => {
    const { backupId } = payload as any;
    return restoreBackup(backupId);
  },
  // ... etc for all 24 types
};

export async function executeApprovalRequest(request: ApprovalRequest) {
  const dispatcher = dispatchers[request.type];
  if (!dispatcher) {
    throw new Error(`No dispatcher for approval type: ${request.type}`);
  }
  return dispatcher(request.payload);
}
```

---

## 7. UI / UX Design

### 7.1 New Navigation Item

Add an **"Approvals"** item to the sidebar under **Administration** with a badge showing pending count:

```
Administration
├── Admin Users
├── Roles
├── Login Attempts
├── Audit Logs
├── Third-Party API
├── Services Monitor
└── 🔔 Approvals (3)   <-- NEW
```

### 7.2 Approval Inbox Page (`/administration/approvals`)

**Layout:**
- Tabs: **Awaiting My Approval** | **My Requests** | **All Pending** | **History**
- Data table with columns: Type, Target, Requested By, Levels (3/5), Expires In, Status, Actions
- Mobile-responsive with card view fallback

**Row Actions:**

| Status | Actions Available |
|--------|-------------------|
| `PENDING` (awaiting next level) | **Approve** (if I am next), **Reject**, **View Details** |
| `FULLY_APPROVED` | **View Details**, **View Execution Result** |
| `REJECTED` | **View Details**, **View Reason** |
| `EXPIRED` | **View Details** |

**Level Indicator:**
Each row shows a progress bar of dots: `● ● ○ ○ ○` (2 of 5 approved).

### 7.3 Approval Detail Dialog

- **Header**: Request type + status badge + level progress
- **Payload Viewer**: JSON diff showing what will change
- **Approval Timeline**: Vertical timeline of votes
  - Level 1: John Doe — Approved at 10:30 AM
  - Level 2: Jane Smith — Approved at 11:15 AM
  - Level 3: **Awaiting...**
- **Expiry Countdown**: "Expires in 4h 23m"
- **Action Buttons**: Contextual based on status and user role

### 7.4 Integration into Existing Pages

For each guarded feature, the **Create / Update / Approve** buttons change behavior:

**Before:**
```
[Create Admin User] → directly creates user
```

**After:**
```
[Create Admin User] → opens confirmation dialog →
  "This action requires 3 approvals and will expire in 12 hours. Submit request?"
  → creates ApprovalRequest
  → shows success toast
  → redirects to Approvals page
```

**Config Page:**
A new **"Approval Settings"** sub-page under System Settings allows Super Admin to configure:
- Required levels per feature type (slider 1–10)
- Expiry hours per feature type
- Enable/disable approval guarding per feature type

### 7.5 Real-Time Notifications

- When an approval request is created: `APPROVAL_REQUEST_CREATED`
- When a vote is cast: `APPROVAL_REQUEST_UPDATED`
- When fully approved: `APPROVAL_REQUEST_COMPLETED`
- When rejected: `APPROVAL_REQUEST_REJECTED`
- When expired: `APPROVAL_REQUEST_EXPIRED`

Admins with `approval_requests:approve` permission receive:
- Sidebar badge updates
- Browser toast notifications (via `AppToaster`)
- Optional: Browser push notifications

---

## 8. ACL / Permission Changes

### 8.1 New Permissions

| Resource | Actions | Description |
|----------|---------|-------------|
| `approval_requests` | `read` | View approval inbox and history |
| `approval_requests` | `approve` | Can cast approve/reject votes |
| `approval_requests` | `cancel` | Cancel own pending requests |
| `approval_config` | `read` | View approval settings |
| `approval_config` | `update` | Configure approval levels and expiry |

### 8.2 Role Updates

| Role | approval_requests:read | approval_requests:approve | approval_requests:cancel | approval_config:read | approval_config:update |
|------|------------------------|---------------------------|--------------------------|----------------------|------------------------|
| Super Admin | ✅ | ✅ | ✅ | ✅ | ✅ |
| Admin | ✅ | ✅ | ✅ (own) | ✅ | ❌ |
| Operations | ✅ | ✅ | ✅ (own) | ✅ | ❌ |
| Customer Support | ✅ | ❌ | ✅ (own) | ✅ | ❌ |
| Viewer | ✅ | ❌ | ❌ | ✅ | ❌ |

---

## 9. Implementation Phases

### Phase 1: Foundation — Database & Backend Core (Week 1–2)

**Database:**
- [ ] Create `ApprovalRequestStatus`, `ApprovalRequestType`, `ApprovalVoteAction` enums
- [ ] Create `ApprovalConfig` model
- [ ] Create `ApprovalRequest` model
- [ ] Create `ApprovalVote` model
- [ ] Create `ApprovalRequestHistory` model
- [ ] Update `AdminWebUser` relations
- [ ] Run `prisma migrate dev`
- [ ] Seed default `ApprovalConfig` records for all 24 types

**Backend Core (`lib/approval/`):**
- [ ] `createApprovalRequest()` — validates, hashes payload, sets expiry
- [ ] `approveRequest()` — validates sequential logic, creates vote, checks if fully approved
- [ ] `rejectApprovalRequest()` — creates reject vote, marks request rejected
- [ ] `cancelApprovalRequest()` — validates maker ownership, marks cancelled
- [ ] `getNextApproverLevel()` — returns currentLevel + 1
- [ ] `canUserApprove()` — checks permission, not maker, not already voted, not expired
- [ ] `executeApprovalRequest()` — dispatcher pattern
- [ ] `expireApprovalRequests()` — cron job to mark expired requests

**GraphQL Schema:**
- [ ] Add types, enums, queries, mutations
- [ ] Implement resolvers with permission guards
- [ ] Add `approval_config:read` / `approval_config:update` guards

**Audit Integration:**
- [ ] Add `APPROVAL_REQUESTED`, `APPROVAL_GRANTED`, `APPROVAL_DENIED`, `APPROVAL_EXECUTED`, `APPROVAL_EXPIRED` to `AuditEventType`
- [ ] Log every state change

### Phase 2: UI & Real-Time (Week 3–4)

**Navigation & Pages:**
- [ ] Add "Approvals" to sidebar with live badge
- [ ] Create `/administration/approvals/page.tsx`
- [ ] Build approval data table with tabs
- [ ] Build approval detail dialog with timeline
- [ ] Build level progress indicator

**Real-Time:**
- [ ] Add `APPROVAL_REQUEST_CREATED`, `APPROVAL_REQUEST_UPDATED`, `APPROVAL_REQUEST_COMPLETED`, `APPROVAL_REQUEST_REJECTED` to `EVENTS`
- [ ] Publish on every state change
- [ ] Subscribe in sidebar for badge updates

**Settings:**
- [ ] Create `/system/approval-settings/page.tsx`
- [ ] Build config editor (levels slider 1–10, expiry input, toggle)

### Phase 3: Feature Integration — Batch 1 (Critical) (Week 5)

- [ ] **Admin User CRUD** → `ADMIN_USER_CREATE`, `ADMIN_USER_UPDATE`, `ADMIN_USER_DELETE`
- [ ] **Role & Permission CRUD** → `ROLE_CREATE`, `ROLE_UPDATE`, `ROLE_DELETE`
- [ ] **System Settings Update** → `SYSTEM_SETTINGS_UPDATE`

### Phase 4: Feature Integration — Batch 2 (High Risk) (Week 6)

- [ ] **Checkbook Request Approval** → `CHECKBOOK_APPROVE`
- [ ] **Registration Request Approval** → `REGISTRATION_APPROVE`
- [ ] **Cardless Withdrawal Approval** → `CARDLESS_WITHDRAWAL_APPROVE`
- [ ] **KYC Verification** → `KYC_VERIFY`

### Phase 5: Feature Integration — Batch 3 (Financial & System) (Week 7)

- [ ] **Transaction Creation** → `TRANSACTION_CREATE`
- [ ] **Wallet Tier Changes** → `WALLET_TIER_UPDATE`
- [ ] **Exchange Rate Updates** → `EXCHANGE_RATE_UPDATE`
- [ ] **External Bank Config** → `EXTERNAL_BANK_UPDATE`
- [ ] **Biller Updates** → `BILLER_UPDATE`

### Phase 6: Feature Integration — Batch 4 (Infrastructure) (Week 8)

- [ ] **Database Migrations** → `DATABASE_MIGRATION`
- [ ] **Backup Restores** → `BACKUP_RESTORE`
- [ ] **App Screen / Workflow / Form Updates** → `APP_SCREEN_UPDATE`, `WORKFLOW_UPDATE`, `FORM_UPDATE`
- [ ] **Bulk Operations** → `BULK_OPERATION`
- [ ] **Third-Party API** → `THIRD_PARTY_UPDATE`
- [ ] **Support Ticket Close** → `SUPPORT_TICKET_CLOSE`

### Phase 7: Polish & Hardening (Week 9–10)

- [ ] **Expiry Cron Job**: Background job to auto-expire stale requests
- [ ] **Reminder Notifications**: Notify approvers when expiry is approaching (50%, 80%, 95%)
- [ ] **Escalation**: Notify Super Admin when critical request is about to expire
- [ ] **Reporting Dashboard**: Approval turnaround time, approver workload, rejection rate
- [ ] **Unit Tests**: Dispatcher, validation rules, state machine
- [ ] **Integration Tests**: Full approval flow for each feature type
- [ ] **E2E Tests**: Critical paths (Admin User Create with 3 levels)
- [ ] **Documentation**: Update AGENTS.md, train admin users

---

## 10. Security Considerations

| Threat | Mitigation |
|--------|-----------|
| **Maker approves own request** | Enforced: `requestedById !== approverId` |
| **Same person at multiple levels** | Enforced: `@@unique([approvalRequestId, approverId])` |
| **Approver doesn't have permission** | Check `hasAdminPermission(context, "approval_requests", "approve")` before allowing vote |
| **Out-of-sequence approval** | Enforced: vote level must equal `currentLevel + 1` |
| **Payload tampering after creation** | Store SHA-256 hash; verify before execution |
| **Replay attack** | `executedAt` timestamp prevents replay; dispatcher is idempotent where possible |
| **Super Admin bypass** | **Explicitly disabled** — Super Admin follows same approval flow. No exceptions. |
| **Expired request execution** | Check `expiresAt > now()` before every vote and execution |
| **Audit log tampering** | MongoDB append-only; history table in Postgres provides second source |
| **Brute-force approval attempts** | Rate limit: max 10 approval actions per minute per admin |

---

## 11. Configuration Reference

### 11.1 Default Approval Configurations

```typescript
const DEFAULT_APPROVAL_CONFIGS: Record<ApprovalRequestType, { requiredLevels: number; expiryHours: number; isActive: boolean }> = {
  ADMIN_USER_CREATE:        { requiredLevels: 3, expiryHours: 12, isActive: true },
  ADMIN_USER_UPDATE:        { requiredLevels: 2, expiryHours: 12, isActive: true },
  ADMIN_USER_DELETE:        { requiredLevels: 3, expiryHours: 12, isActive: true },
  ROLE_CREATE:              { requiredLevels: 3, expiryHours: 12, isActive: true },
  ROLE_UPDATE:              { requiredLevels: 2, expiryHours: 12, isActive: true },
  ROLE_DELETE:              { requiredLevels: 3, expiryHours: 12, isActive: true },
  CHECKBOOK_APPROVE:        { requiredLevels: 2, expiryHours: 24, isActive: true },
  REGISTRATION_APPROVE:     { requiredLevels: 2, expiryHours: 24, isActive: true },
  TRANSACTION_CREATE:       { requiredLevels: 3, expiryHours: 12, isActive: true },
  WALLET_TIER_UPDATE:       { requiredLevels: 2, expiryHours: 24, isActive: true },
  KYC_VERIFY:               { requiredLevels: 2, expiryHours: 24, isActive: true },
  CARDLESS_WITHDRAWAL_APPROVE: { requiredLevels: 2, expiryHours: 12, isActive: true },
  SYSTEM_SETTINGS_UPDATE:   { requiredLevels: 2, expiryHours: 72, isActive: true },
  EXCHANGE_RATE_UPDATE:     { requiredLevels: 2, expiryHours: 24, isActive: true },
  EXTERNAL_BANK_UPDATE:     { requiredLevels: 2, expiryHours: 72, isActive: true },
  DATABASE_MIGRATION:       { requiredLevels: 3, expiryHours: 72, isActive: true },
  BACKUP_RESTORE:           { requiredLevels: 3, expiryHours: 24, isActive: true },
  APP_SCREEN_UPDATE:        { requiredLevels: 2, expiryHours: 72, isActive: true },
  WORKFLOW_UPDATE:          { requiredLevels: 2, expiryHours: 72, isActive: true },
  FORM_UPDATE:              { requiredLevels: 2, expiryHours: 72, isActive: true },
  MOBILE_USER_DELETE:       { requiredLevels: 2, expiryHours: 24, isActive: true },
  WALLET_USER_DELETE:       { requiredLevels: 2, expiryHours: 24, isActive: true },
  BILLER_UPDATE:            { requiredLevels: 2, expiryHours: 48, isActive: true },
  BULK_OPERATION:           { requiredLevels: 2, expiryHours: 24, isActive: true },
  THIRD_PARTY_UPDATE:       { requiredLevels: 2, expiryHours: 72, isActive: true },
  SUPPORT_TICKET_CLOSE:     { requiredLevels: 1, expiryHours: 48, isActive: true },
};
```

### 11.2 Runtime Validation Rules

| Rule | Enforcement Point | Error Message |
|------|-------------------|---------------|
| `requiredLevels` must be 1–10 | `updateApprovalConfig` resolver | `"requiredLevels must be between 1 and 10"` |
| `expiryHours` must be ≥ 1 | `updateApprovalConfig` resolver | `"expiryHours must be at least 1"` |
| Maker cannot approve | `approveRequest` service | `"You cannot approve your own request"` |
| User cannot vote twice | Prisma `@@unique` constraint | `"You have already voted on this request"` |
| Only next level can approve | `approveRequest` service | `"This request is awaiting level N approval"` |
| Expired requests cannot be approved | `approveRequest` service | `"This request has expired"` |
| Only maker can cancel | `cancelApprovalRequest` service | `"Only the request creator can cancel"` |
| Only PENDING requests can be cancelled | `cancelApprovalRequest` service | `"Only pending requests can be cancelled"` |
| Rejected requests are immutable | All mutation services | `"This request has been rejected and cannot be modified"` |

---

## 12. Appendix: File Changes Summary

| File / Directory | Action | Description |
|-----------------|--------|-------------|
| `prisma/schema/active/models/ApprovalRequest.prisma` | Create | New models and enums |
| `prisma/migrations/...` | Create | Migration |
| `prisma/seed/approval-configs.ts` | Create | Seed default configurations |
| `lib/approval/` | Create | Core approval services |
| `lib/approval/dispatcher.ts` | Create | Maps approval types to execution logic |
| `lib/approval/validators.ts` | Create | Validation rules (maker check, level check, expiry check) |
| `lib/graphql/schema/typeDefs/approvals.ts` | Create | GraphQL types |
| `lib/graphql/schema/resolvers/approvals.ts` | Create | GraphQL resolvers |
| `lib/audit/audit-types.ts` | Update | Add new `AuditEventType` values |
| `lib/navigation/admin-sidebar-nav.ts` | Update | Add Approvals nav item |
| `lib/graphql/pubsub.ts` | Update | Add approval events |
| `app/(dashboard)/administration/approvals/` | Create | Approval inbox page |
| `app/(dashboard)/system/approval-settings/` | Create | Configuration page |
| `components/approvals/` | Create | Approval table, detail dialog, badge, config form |
| `lib/services/background/job-worker.ts` | Update | Add `APPROVAL_EXPIRY` job handler |
| `prisma/seed/roles-permissions.ts` | Update | Add `approval_requests` and `approval_config` permissions |

---

*Document Version: 2.0*
*Created: 2026-05-05*
*Updated: 2026-05-05*
*Status: Draft — awaiting review*

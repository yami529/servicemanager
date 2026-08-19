# Notification Channel Configuration — Backend Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an admin-configurable 16 × 3 matrix (NotificationType × PUSH/SMS/EMAIL) that acts as a system-wide kill switch layered on top of existing per-user `MobileUser` preferences. The config is enforced on the real notification send paths.

**Architecture:** A single Prisma model (`NotificationChannelConfig`) stores the matrix. A shared helper (`lib/services/notifications/channel-config.ts`) returns the effective `{pushEnabled, smsEnabled, emailEnabled}` for a `NotificationType` (default all-true). Three existing send paths are wired to this helper:

1. `PushNotificationService.send` — gates FCM push delivery while keeping in-app persistence ungated.
2. `NotificationService` (`sendWelcome`, `sendTransactionNotification`, `sendAccountAlert`) — gates SMS/Email on the standard multi-channel path.
3. `AccountAlertService` (`triggerAlert`, `triggerLoginAlert`) — gates SMS/Email on the alert-specific path.

Admin CRUD follows the `TRANSACTION_TYPE_LIMIT_UPDATE` pattern exactly: bare `@auth(type: ADMIN)`, 2-level maker-checker approval, dispatcher-based approved write, and a `/system/notification-channels` matrix page using `useApprovalMutation`.

**Tech Stack:** Next.js, GraphQL (Apollo), Prisma (multi-file schema under `prisma/schema/active/`), Vitest, React (admin panel), shadcn/ui `Switch`.

## Global Constraints

- **Default all-true.** Missing DB rows are treated as `{pushEnabled: true, smsEnabled: true, emailEnabled: true}` by both the query and the enforcement helper.
- **Validate before approval.** The security-floor check (no security-critical type may have all three channels disabled) runs before `checkApprovalRequired` is called.
- **Push gating must not skip persistence.** When push is admin-disabled for a type, `PushNotificationService.send` still creates/updates the `PushNotification` row and publishes to subscriptions; it only skips the FCM multicast.
- **Leave OTP/temp-password untouched.** `NotificationService.sendOTP` and `sendTempPassword` do not use `NotificationType` and are out of scope.
- **No `.agents/` changes.**
- **Prisma workflow:** always use `npm run db:push` (which runs `prisma:merge` first) and `npm run prisma:generate`.
- **No AI/assistant co-author trailer on commits** — plain commit messages only.

---

## File Structure

### New files

| File | Purpose |
|---|---|
| `prisma/schema/active/models/NotificationChannelConfig.prisma` | Matrix storage model |
| `lib/services/notifications/channel-config.ts` | Shared config lookup helper |
| `lib/services/notifications/channel-config.test.ts` | Helper unit tests |
| `lib/graphql/schema/resolvers/notificationChannelConfig.ts` | Query + mutation resolver |
| `__tests__/lib/graphql/schema/resolvers/notificationChannelConfig.test.ts` | Resolver tests |
| `app/(dashboard)/system/notification-channels/page.tsx` | Admin matrix page |
| `lib/i18n/dictionaries/en/notificationChannels.ts` | Page + matrix labels |

### Modified files

| File | Purpose |
|---|---|
| `lib/approval/types.ts` | Add `NOTIFICATION_CHANNEL_CONFIG_UPDATE` |
| `lib/approval/config.ts` | Add default approval config (`requiredLevels: 2`) |
| `lib/approval/dispatcher.ts` | Add dispatcher handler |
| `lib/graphql/schema/typeDefs/notification.ts` | Add GraphQL types, query, mutation |
| `lib/graphql/schema/resolvers/index.ts` | Register resolver |
| `lib/services/push-notification.ts` | Gate FCM on `pushEnabled` |
| `__tests__/lib/services/push-notification-nofallback.test.ts` (or new file) | Push gating tests |
| `lib/services/notifications/index.ts` | Gate SMS/Email in standard sends |
| `lib/services/account-alert.ts` | Gate SMS/Email in alert sends |
| `__tests__/lib/services/account-alert-channel-config.test.ts` | Alert gating tests |
| `lib/navigation/admin-sidebar-nav.ts` | Add Configuration section link |
| `lib/i18n/dictionaries/en/sidebar.ts` | Add sidebar label |
| `lib/i18n/dictionaries/en.ts` | Export new dictionary |

---

## Task 1: Prisma schema — `NotificationChannelConfig` model

**Files:**
- Create: `prisma/schema/active/models/NotificationChannelConfig.prisma`

**Interfaces:**
- Produces: Prisma model `NotificationChannelConfig` and the `prisma.notificationChannelConfig` client accessor.

- [x] **Step 1: Create the model file**

```prisma
// prisma/schema/active/models/NotificationChannelConfig.prisma
model NotificationChannelConfig {
  id               String           @id @default(cuid())
  notificationType NotificationType @unique @map("notification_type")
  pushEnabled      Boolean          @default(true) @map("push_enabled")
  smsEnabled       Boolean          @default(true) @map("sms_enabled")
  emailEnabled     Boolean          @default(true) @map("email_enabled")
  createdAt        DateTime         @default(now()) @map("created_at")
  updatedAt        DateTime         @updatedAt @map("updated_at")

  @@map("fdh_notification_channel_configs")
}
```

- [x] **Step 2: Merge schema and push to the database**

Run: `npm run db:push`
Expected: `prisma:merge` runs first, then `prisma db push` reports the new `fdh_notification_channel_configs` table, exit code 0.

- [x] **Step 3: Regenerate the Prisma client**

Run: `npm run prisma:generate`
Expected: exit code 0, `NotificationChannelConfig` and `prisma.notificationChannelConfig` are available.

- [x] **Step 4: Commit**

```bash
git add prisma/schema/active/models/NotificationChannelConfig.prisma prisma/schema.prisma
git commit -m "feat(db): add NotificationChannelConfig model"
```

---

## Task 2: Shared channel-config helper

**Files:**
- Create: `lib/services/notifications/channel-config.ts`
- Create: `__tests__/lib/services/notifications/channel-config.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface NotificationChannelConfig {
    pushEnabled: boolean;
    smsEnabled: boolean;
    emailEnabled: boolean;
  }
  export async function getNotificationChannelConfig(
    type: NotificationType
  ): Promise<NotificationChannelConfig>
  ```
- Consumed by: Task 3 (push), Task 4 (`NotificationService`), Task 5 (`AccountAlertService`).

- [x] **Step 1: Write the failing tests**

```ts
// __tests__/lib/services/notifications/channel-config.test.ts
// @vitest-environment node

import { describe, it, expect, vi, beforeEach } from "vitest";
import { NotificationType } from "@prisma/client";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    notificationChannelConfig: { findUnique: vi.fn() },
  },
}));

import { prisma } from "@/lib/db/prisma";
import { getNotificationChannelConfig } from "@/lib/services/notifications/channel-config";

beforeEach(() => vi.clearAllMocks());

describe("getNotificationChannelConfig", () => {
  it("returns the stored config when a row exists", async () => {
    (prisma.notificationChannelConfig.findUnique as any).mockResolvedValue({
      pushEnabled: true,
      smsEnabled: false,
      emailEnabled: true,
    });

    const result = await getNotificationChannelConfig(NotificationType.TRANSACTION_COMPLETE);

    expect(result).toEqual({ pushEnabled: true, smsEnabled: false, emailEnabled: true });
    expect(prisma.notificationChannelConfig.findUnique).toHaveBeenCalledWith({
      where: { notificationType: NotificationType.TRANSACTION_COMPLETE },
    });
  });

  it("returns all-true defaults when no row exists", async () => {
    (prisma.notificationChannelConfig.findUnique as any).mockResolvedValue(null);

    const result = await getNotificationChannelConfig(NotificationType.PROMOTION);

    expect(result).toEqual({ pushEnabled: true, smsEnabled: true, emailEnabled: true });
  });
});
```

- [x] **Step 2: Run tests to verify they fail**

Run: `npx vitest run __tests__/lib/services/notifications/channel-config.test.ts`
Expected: FAIL — `Cannot find module '@/lib/services/notifications/channel-config'`.

- [x] **Step 3: Write the implementation**

```ts
// lib/services/notifications/channel-config.ts
import { prisma } from "@/lib/db/prisma";
import { NotificationType } from "@prisma/client";

export interface NotificationChannelConfig {
  pushEnabled: boolean;
  smsEnabled: boolean;
  emailEnabled: boolean;
}

const DEFAULT_CONFIG: NotificationChannelConfig = {
  pushEnabled: true,
  smsEnabled: true,
  emailEnabled: true,
};

export async function getNotificationChannelConfig(
  type: NotificationType
): Promise<NotificationChannelConfig> {
  const row = await prisma.notificationChannelConfig.findUnique({
    where: { notificationType: type },
  });
  return row ? { pushEnabled: row.pushEnabled, smsEnabled: row.smsEnabled, emailEnabled: row.emailEnabled } : DEFAULT_CONFIG;
}
```

- [x] **Step 4: Run tests to verify they pass**

Run: `npx vitest run __tests__/lib/services/notifications/channel-config.test.ts`
Expected: PASS (2/2).

- [x] **Step 5: Typecheck**

Run: `npx tsc -p tsconfig.json --noEmit 2>&1 | grep channel-config`
Expected: no output.

- [x] **Step 6: Commit**

```bash
git add lib/services/notifications/channel-config.ts __tests__/lib/services/notifications/channel-config.test.ts
git commit -m "feat(notifications): add NotificationChannelConfig lookup helper"
```

---

## Task 3: Enforce push config in `PushNotificationService.send`

**Files:**
- Modify: `lib/services/push-notification.ts`
- Modify: `__tests__/lib/services/push-notification-nofallback.test.ts` (add cases) or create `__tests__/lib/services/push-notification-channel-config.test.ts`

**Interfaces:**
- Consumes: `getNotificationChannelConfig` from Task 2.

- [x] **Step 1: Write the failing test**

Extend the existing prisma mock to include `notificationChannelConfig.findUnique`:

```ts
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    mobileUser: { findUnique: vi.fn() },
    mobileDevice: { findMany: vi.fn(), updateMany: vi.fn() },
    pushNotification: { create: vi.fn(), update: vi.fn() },
    notificationChannelConfig: { findUnique: vi.fn() },
  },
}));
```

Add a test (in the existing no-fallback file or a new one):

```ts
import { NotificationType } from "@prisma/client";
import { getNotificationChannelConfig } from "@/lib/services/notifications/channel-config";

vi.mock("@/lib/services/notifications/channel-config", () => ({
  getNotificationChannelConfig: vi.fn(),
}));

it("persists the notification but skips FCM when push is admin-disabled for the type", async () => {
  vi.mocked(getNotificationChannelConfig).mockResolvedValue({
    pushEnabled: false,
    smsEnabled: true,
    emailEnabled: true,
  });
  vi.mocked(prisma.mobileDevice.findMany).mockResolvedValue([{ fcmToken: "tok" }] as any);

  await PushNotificationService.send({
    userId: 1,
    type: NotificationType.PROMOTION,
    title: " Promo",
    body: "Body",
  });

  expect(prisma.pushNotification.create).toHaveBeenCalledTimes(1);
  expect(prisma.pushNotification.update).toHaveBeenCalledTimes(1);
  // FCM must not be invoked
  expect(messaging.sendEachForMulticast).not.toHaveBeenCalled();
});
```

- [x] **Step 2: Run tests to verify they fail**

Run the relevant test file.
Expected: FAIL — FCM is still called.

- [x] **Step 3: Implement the push gate**

In `lib/services/push-notification.ts`:

1. Add import:
   ```ts
   import { getNotificationChannelConfig } from "@/lib/services/notifications/channel-config";
   import { NotificationType } from "@prisma/client";
   ```

2. After the existing device/preference checks and **after** the `pushNotification.create` block (i.e. after persistence), insert:
   ```ts
   const channelConfig = await getNotificationChannelConfig(type as NotificationType);
   if (!channelConfig.pushEnabled) {
     console.log(`Push admin-disabled for type ${type}; persisting inbox record only`);
     if (!skipPersistence) {
       await prisma.pushNotification.update({
         where: { id: notificationId },
         data: { status: "SENT", sentAt: new Date() },
       });
     }
     await notificationEvents.publish(userId, emittedNotification);
     return { success: true, successCount: 0, failureCount: 0, notificationId };
   }
   ```

   The `emittedNotification` payload used for subscriptions should be built before the FCM call so it can be published even when FCM is skipped.

3. Ensure the existing invalid-token cleanup and FCM response handling only execute when FCM was actually sent.

- [x] **Step 4: Run tests to verify they pass**

Run the push notification test file(s).
Expected: PASS, including the new "push disabled" case.

- [x] **Step 5: Typecheck**

Run: `npx tsc -p tsconfig.json --noEmit 2>&1 | grep push-notification`
Expected: no output.

- [x] **Step 6: Commit**

```bash
git add lib/services/push-notification.ts __tests__/lib/services/push-notification*.test.ts
git commit -m "feat(notifications): gate FCM push delivery on NotificationChannelConfig"
```

---

## Task 4: Enforce SMS/Email config in `NotificationService`

**Files:**
- Modify: `lib/services/notifications/index.ts`
- Create: `__tests__/lib/services/notifications/index.test.ts`

**Interfaces:**
- Consumes: `getNotificationChannelConfig` from Task 2.

- [x] **Step 1: Write the failing tests**

```ts
// __tests__/lib/services/notifications/index.test.ts
// @vitest-environment node

import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/services/sms", () => ({
  ESBSMSService: { sendSMS: vi.fn().mockResolvedValue({ success: true }) },
}));
vi.mock("@/lib/services/email", () => ({
  emailService: {
    sendEmail: vi.fn().mockResolvedValue(true),
    sendWelcomeWithCredentials: vi.fn().mockResolvedValue(true),
  },
}));
vi.mock("@/lib/services/push-notification", () => ({
  PushNotificationService: { send: vi.fn().mockResolvedValue({ success: true }) },
}));
vi.mock("@/lib/services/notifications/channel-config", () => ({
  getNotificationChannelConfig: vi.fn(),
}));

import { notificationService } from "@/lib/services/notifications";
import { ESBSMSService } from "@/lib/services/sms";
import { emailService } from "@/lib/services/email";
import { PushNotificationService } from "@/lib/services/push-notification";
import { getNotificationChannelConfig } from "@/lib/services/notifications/channel-config";

const user = {
  id: 1,
  phoneNumber: "265991234567",
  smsNotifications: true,
  emailNotifications: true,
  pushNotifications: true,
  profile: { email: "user@example.com", firstName: "Jane", lastName: "Doe" },
};

beforeEach(() => vi.clearAllMocks());

describe("sendWelcome", () => {
  it("skips SMS and Email when the admin config disables them", async () => {
    vi.mocked(getNotificationChannelConfig).mockResolvedValue({
      pushEnabled: true,
      smsEnabled: false,
      emailEnabled: false,
    });

    await notificationService.sendWelcome(user);

    expect(ESBSMSService.sendSMS).not.toHaveBeenCalled();
    expect(emailService.sendWelcomeWithCredentials).not.toHaveBeenCalled();
    expect(PushNotificationService.send).toHaveBeenCalled();
  });
});
```

- [x] **Step 2: Run tests to verify they fail**

Run: `npx vitest run __tests__/lib/services/notifications/index.test.ts`
Expected: FAIL — SMS/email are still sent.

- [x] **Step 3: Implement the gates**

In `lib/services/notifications/index.ts`:

1. Add import:
   ```ts
   import { getNotificationChannelConfig } from "@/lib/services/notifications/channel-config";
   import { NotificationType } from "@prisma/client";
   ```

2. In `sendWelcome`, replace the channel conditions with:
   ```ts
   const config = await getNotificationChannelConfig(NotificationType.SYSTEM_ANNOUNCEMENT);
   const [smsOk, emailOk, pushOk] = await Promise.all([
     phone && user.smsNotifications && config.smsEnabled ? this.trySMS(...) : Promise.resolve(false),
     email && user.emailNotifications && config.emailEnabled ? this.tryEmail(...) : Promise.resolve(false),
     user.pushNotifications && config.pushEnabled ? this.tryPush(...) : Promise.resolve(false),
   ]);
   ```

3. In `sendTransactionNotification`, use `config` based on `isComplete ? NotificationType.TRANSACTION_COMPLETE : NotificationType.TRANSACTION_FAILED` and apply the same three conditions.

4. In `sendAccountAlert`, use the same mapping `AccountAlertService` uses (`SUSPICIOUS_ACTIVITY` → `SECURITY_ALERT`, everything else → `ACCOUNT_ALERT`) and apply the SMS/Email conditions. Leave the push call as-is — `PushNotificationService.sendAccountAlert` already gates push delivery internally.

- [x] **Step 4: Run tests to verify they pass**

Run: `npx vitest run __tests__/lib/services/notifications/index.test.ts`
Expected: PASS.

- [x] **Step 5: Typecheck**

Run: `npx tsc -p tsconfig.json --noEmit 2>&1 | grep "services/notifications"`
Expected: no output.

- [x] **Step 6: Commit**

```bash
git add lib/services/notifications/index.ts __tests__/lib/services/notifications/index.test.ts
git commit -m "feat(notifications): gate SMS/Email in NotificationService on channel config"
```

---

## Task 5: Enforce SMS/Email config in `AccountAlertService`

**Files:**
- Modify: `lib/services/account-alert.ts`
- Create: `__tests__/lib/services/account-alert-channel-config.test.ts`

**Interfaces:**
- Consumes: `getNotificationChannelConfig` from Task 2.

- [x] **Step 1: Write the failing tests**

Mock `getNotificationChannelConfig` and assert that `ESBSMSService.sendSMS` / `emailService.sendEmail` are skipped for `SUSPICIOUS_ACTIVITY` when `smsEnabled`/`emailEnabled` are false, while the alert record is still created.

- [x] **Step 2: Run tests to verify they fail**

Run the new test file.
Expected: FAIL — SMS/email still sent.

- [x] **Step 3: Implement the gates**

In `lib/services/account-alert.ts`:

1. Add import:
   ```ts
   import { getNotificationChannelConfig } from "@/lib/services/notifications/channel-config";
   import { NotificationType } from "@prisma/client";
   ```

2. Add a helper inside the class:
   ```ts
   private static alertTypeToNotificationType(alertType: AlertType): NotificationType {
     switch (alertType) {
       case "SUSPICIOUS_ACTIVITY": return NotificationType.SECURITY_ALERT;
       case "PAYMENT_DUE": return NotificationType.PAYMENT_DUE;
       case "ACCOUNT_LOGIN": return NotificationType.LOGIN_ALERT;
       default: return NotificationType.ACCOUNT_ALERT;
     }
   }
   ```

3. In `triggerAlert`, after the user-preference channel filter (around line 47-54), add:
   ```ts
   const config = await getNotificationChannelConfig(this.alertTypeToNotificationType(alertType));
   channels = channels.filter((channel) => {
     if (channel === "PUSH") return config.pushEnabled;
     if (channel === "SMS") return config.smsEnabled;
     if (channel === "EMAIL") return config.emailEnabled;
     return false;
   });
   ```

4. In `triggerLoginAlert`, after the user-preference channel filter (around line 300-307), apply the same filter using `NotificationType.LOGIN_ALERT`.

- [x] **Step 4: Run tests to verify they pass**

Run: `npx vitest run __tests__/lib/services/account-alert-channel-config.test.ts`
Expected: PASS.

- [x] **Step 5: Typecheck**

Run: `npx tsc -p tsconfig.json --noEmit 2>&1 | grep account-alert`
Expected: no output.

- [x] **Step 6: Commit**

```bash
git add lib/services/account-alert.ts __tests__/lib/services/account-alert-channel-config.test.ts
git commit -m "feat(alerts): gate AccountAlertService SMS/Email on channel config"
```

---

## Task 6: Approval wiring

**Files:**
- Modify: `lib/approval/types.ts`
- Modify: `lib/approval/config.ts`
- Modify: `lib/approval/dispatcher.ts`
- Create or extend an approval dispatcher test file

**Interfaces:**
- Produces: `ApprovalRequestType.NOTIFICATION_CHANNEL_CONFIG_UPDATE`, default config, and dispatcher handler.

- [x] **Step 1: Add the enum member**

In `lib/approval/types.ts`, add after `TRANSACTION_TYPE_LIMIT_UPDATE`:
```ts
NOTIFICATION_CHANNEL_CONFIG_UPDATE = "NOTIFICATION_CHANNEL_CONFIG_UPDATE",
```

- [x] **Step 2: Add the default approval config**

In `lib/approval/config.ts`, add after the `TRANSACTION_TYPE_LIMIT_UPDATE` entry:
```ts
[ApprovalRequestType.NOTIFICATION_CHANNEL_CONFIG_UPDATE]: {
  type: ApprovalRequestType.NOTIFICATION_CHANNEL_CONFIG_UPDATE,
  requiredLevels: 2,
  expiryHours: 12,
  isActive: true,
},
```

- [x] **Step 3: Add the dispatcher handler**

In `lib/approval/dispatcher.ts`, add near the `TRANSACTION_TYPE_LIMIT_UPDATE` dispatcher:

```ts
registerDispatcher(ApprovalRequestType.NOTIFICATION_CHANNEL_CONFIG_UPDATE, async (payload) => {
  const { input } = payload as {
    input: {
      entries: Array<{
        notificationType: string;
        pushEnabled: boolean;
        smsEnabled: boolean;
        emailEnabled: boolean;
      }>;
    };
  };

  return Promise.all(
    input.entries.map((entry) =>
      prisma.notificationChannelConfig.upsert({
        where: { notificationType: entry.notificationType as NotificationType },
        create: {
          notificationType: entry.notificationType as NotificationType,
          pushEnabled: entry.pushEnabled,
          smsEnabled: entry.smsEnabled,
          emailEnabled: entry.emailEnabled,
        },
        update: {
          pushEnabled: entry.pushEnabled,
          smsEnabled: entry.smsEnabled,
          emailEnabled: entry.emailEnabled,
        },
      })
    )
  );
});
```

- [x] **Step 4: Write the dispatcher test**

Add a test to `__tests__/lib/approval/dispatcher-role.test.ts` or a new file:

```ts
import { executeApprovalRequest } from "@/lib/approval/dispatcher";
import { ApprovalRequestType } from "@/lib/approval/types";

it("upserts notification channel configs on approval", async () => {
  (prisma.notificationChannelConfig.upsert as any).mockResolvedValue({ id: "cfg-1" });

  await executeApprovalRequest({
    _id: "req-ncc-1" as any,
    type: ApprovalRequestType.NOTIFICATION_CHANNEL_CONFIG_UPDATE,
    payload: {
      input: {
        entries: [
          { notificationType: "PROMOTION", pushEnabled: true, smsEnabled: false, emailEnabled: true },
        ],
      },
    },
  } as any);

  expect(prisma.notificationChannelConfig.upsert).toHaveBeenCalledWith(
    expect.objectContaining({
      where: { notificationType: "PROMOTION" },
      create: { notificationType: "PROMOTION", pushEnabled: true, smsEnabled: false, emailEnabled: true },
      update: { pushEnabled: true, smsEnabled: false, emailEnabled: true },
    })
  );
});
```

- [x] **Step 5: Run the dispatcher test**

Run: `npx vitest run __tests__/lib/approval/dispatcher-role.test.ts -t "upserts notification channel configs"`
Expected: PASS.

- [x] **Step 6: Typecheck**

Run: `npx tsc -p tsconfig.json --noEmit 2>&1 | grep -E "approval/types|approval/config|approval/dispatcher"`
Expected: no output.

- [x] **Step 7: Commit**

```bash
git add lib/approval/types.ts lib/approval/config.ts lib/approval/dispatcher.ts __tests__/lib/approval/dispatcher-role.test.ts
git commit -m "feat(approvals): add NOTIFICATION_CHANNEL_CONFIG_UPDATE wiring"
```

---

## Task 7: GraphQL typeDefs and resolver

**Files:**
- Modify: `lib/graphql/schema/typeDefs/notification.ts`
- Create: `lib/graphql/schema/resolvers/notificationChannelConfig.ts`
- Modify: `lib/graphql/schema/resolvers/index.ts`
- Create: `__tests__/lib/graphql/schema/resolvers/notificationChannelConfig.test.ts`

**Interfaces:**
- Produces: `notificationChannelConfigs` query and `updateNotificationChannelConfigs` mutation.
- Consumes: `getNotificationChannelConfig` is **not** used here; the query builds defaults itself so the resolver has no hidden dependencies.

- [x] **Step 1: Write the failing tests**

```ts
// __tests__/lib/graphql/schema/resolvers/notificationChannelConfig.test.ts
// @vitest-environment node

import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    notificationChannelConfig: { findMany: vi.fn(), upsert: vi.fn() },
  },
}));

vi.mock("@/lib/approval/server-guard", () => ({
  checkApprovalRequired: vi.fn().mockResolvedValue({ approvalRequired: false }),
}));

import { prisma } from "@/lib/db/prisma";
import { checkApprovalRequired } from "@/lib/approval/server-guard";
import { notificationChannelConfigResolvers } from "@/lib/graphql/schema/resolvers/notificationChannelConfig";
import { NotificationType } from "@prisma/client";

const ALL_NOTIFICATION_TYPES = Object.values(NotificationType).filter((v) => typeof v === "string");
const SECURITY_TYPES = [
  NotificationType.SECURITY_ALERT,
  NotificationType.LOGIN_ALERT,
  NotificationType.NEW_DEVICE_ATTEMPT,
  NotificationType.DEVICE_APPROVED,
  NotificationType.DEVICE_DENIED,
];

beforeEach(() => vi.clearAllMocks());

describe("notificationChannelConfigs query", () => {
  it("returns 16 rows with all-true defaults when no rows exist", async () => {
    (prisma.notificationChannelConfig.findMany as any).mockResolvedValue([]);

    const result = await notificationChannelConfigResolvers.Query.notificationChannelConfigs();

    expect(result).toHaveLength(16);
    expect(result.every((r: any) => r.pushEnabled && r.smsEnabled && r.emailEnabled)).toBe(true);
  });

  it("returns persisted values for existing rows", async () => {
    (prisma.notificationChannelConfig.findMany as any).mockResolvedValue([
      { id: "cfg-1", notificationType: NotificationType.PROMOTION, pushEnabled: true, smsEnabled: false, emailEnabled: true },
    ]);

    const result = await notificationChannelConfigResolvers.Query.notificationChannelConfigs();
    const promo = result.find((r: any) => r.notificationType === "PROMOTION");

    expect(promo.smsEnabled).toBe(false);
  });
});

describe("updateNotificationChannelConfigs mutation", () => {
  it("throws APPROVAL_REQUIRED and does not upsert when approval is required", async () => {
    (checkApprovalRequired as any).mockResolvedValueOnce({
      approvalRequired: true,
      message: "Approval required",
      approvalRequest: { _id: "req-1" },
    });

    await expect(
      notificationChannelConfigResolvers.Mutation.updateNotificationChannelConfigs(
        undefined,
        { input: { entries: [{ notificationType: "PROMOTION", pushEnabled: false, smsEnabled: true, emailEnabled: true }] } },
        { adminUserId: 1, adminUser: { name: "Admin", email: "admin@test.com" } } as any
      )
    ).rejects.toThrow("Approval required");

    expect(prisma.notificationChannelConfig.upsert).not.toHaveBeenCalled();
  });

  it("upserts when approval is not required", async () => {
    (prisma.notificationChannelConfig.upsert as any).mockResolvedValue({ id: "cfg-1" });

    const result = await notificationChannelConfigResolvers.Mutation.updateNotificationChannelConfigs(
      undefined,
      { input: { entries: [{ notificationType: "PROMOTION", pushEnabled: false, smsEnabled: true, emailEnabled: true }] } },
      { adminUserId: 1, adminUser: { name: "Admin", email: "admin@test.com" } } as any
    );

    expect(result.success).toBe(true);
    expect(prisma.notificationChannelConfig.upsert).toHaveBeenCalledTimes(1);
  });

  it.each(SECURITY_TYPES)(
    "rejects %s with all channels disabled before calling checkApprovalRequired",
    async (type) => {
      (checkApprovalRequired as any).mockRejectedValue(new Error("should not be called"));

      await expect(
        notificationChannelConfigResolvers.Mutation.updateNotificationChannelConfigs(
          undefined,
          { input: { entries: [{ notificationType: type, pushEnabled: false, smsEnabled: false, emailEnabled: false }] } },
          { adminUserId: 1, adminUser: { name: "Admin", email: "admin@test.com" } } as any
        )
      ).rejects.toMatchObject({ extensions: { code: "BAD_USER_INPUT" } });

      expect(checkApprovalRequired).not.toHaveBeenCalled();
    }
  );
});
```

- [x] **Step 2: Run tests to verify they fail**

Run: `npx vitest run __tests__/lib/graphql/schema/resolvers/notificationChannelConfig.test.ts`
Expected: FAIL — module not found.

- [x] **Step 3: Add the typeDefs**

In `lib/graphql/schema/typeDefs/notification.ts`, add inside the template string:

```graphql
type NotificationChannelConfig {
  id: ID!
  notificationType: NotificationType!
  pushEnabled: Boolean!
  smsEnabled: Boolean!
  emailEnabled: Boolean!
}

input NotificationChannelConfigEntryInput {
  notificationType: NotificationType!
  pushEnabled: Boolean!
  smsEnabled: Boolean!
  emailEnabled: Boolean!
}

input UpdateNotificationChannelConfigsInput {
  entries: [NotificationChannelConfigEntryInput!]!
}

type UpdateNotificationChannelConfigsResult {
  success: Boolean!
  configs: [NotificationChannelConfig!]!
}

extend type Query {
  notificationChannelConfigs: [NotificationChannelConfig!]! @auth(type: ADMIN)
}

extend type Mutation {
  updateNotificationChannelConfigs(input: UpdateNotificationChannelConfigsInput!): UpdateNotificationChannelConfigsResult!
    @auth(type: ADMIN)
}
```

- [x] **Step 4: Implement the resolver**

Create `lib/graphql/schema/resolvers/notificationChannelConfig.ts`:

```ts
import { GraphQLError } from "graphql";
import { prisma } from "@/lib/db/prisma";
import { NotificationType } from "@prisma/client";
import type { GraphQLContext } from "@/lib/graphql/context";
import { ApprovalRequestType } from "@/lib/approval/types";
import { checkApprovalRequired } from "@/lib/approval/server-guard";

const ALL_NOTIFICATION_TYPES = Object.values(NotificationType).filter(
  (v): v is NotificationType => typeof v === "string"
);

const SECURITY_CRITICAL_TYPES = new Set<NotificationType>([
  NotificationType.SECURITY_ALERT,
  NotificationType.LOGIN_ALERT,
  NotificationType.NEW_DEVICE_ATTEMPT,
  NotificationType.DEVICE_APPROVED,
  NotificationType.DEVICE_DENIED,
]);

async function guardNotificationChannelConfigAction(
  payload: unknown,
  context: GraphQLContext
): Promise<void> {
  const approvalCheck = await checkApprovalRequired(
    ApprovalRequestType.NOTIFICATION_CHANNEL_CONFIG_UPDATE,
    payload,
    context.adminUserId!.toString(),
    context.adminUser?.name ?? null,
    context.adminUser?.email ?? "",
    "NotificationChannelConfig"
  );

  if (approvalCheck.approvalRequired) {
    throw new GraphQLError(approvalCheck.message!, {
      extensions: {
        code: "APPROVAL_REQUIRED",
        requestId: approvalCheck.approvalRequest._id.toString(),
      },
    });
  }
}

export const notificationChannelConfigResolvers = {
  Query: {
    notificationChannelConfigs: async () => {
      const existing = await prisma.notificationChannelConfig.findMany();
      const existingMap = new Map(existing.map((e) => [e.notificationType, e]));

      return ALL_NOTIFICATION_TYPES.map((notificationType) => {
        const row = existingMap.get(notificationType);
        return {
          id: row?.id ?? `default:${notificationType}`,
          notificationType,
          pushEnabled: row?.pushEnabled ?? true,
          smsEnabled: row?.smsEnabled ?? true,
          emailEnabled: row?.emailEnabled ?? true,
        };
      });
    },
  },
  Mutation: {
    updateNotificationChannelConfigs: async (
      _: unknown,
      { input }: { input: { entries: Array<{ notificationType: NotificationType; pushEnabled: boolean; smsEnabled: boolean; emailEnabled: boolean }> } },
      context: GraphQLContext
    ) => {
      for (const entry of input.entries) {
        if (
          SECURITY_CRITICAL_TYPES.has(entry.notificationType) &&
          !entry.pushEnabled &&
          !entry.smsEnabled &&
          !entry.emailEnabled
        ) {
          throw new GraphQLError(
            `At least one channel must remain enabled for ${entry.notificationType}`,
            { extensions: { code: "BAD_USER_INPUT" } }
          );
        }
      }

      await guardNotificationChannelConfigAction({ input }, context);

      const results = await Promise.all(
        input.entries.map((entry) =>
          prisma.notificationChannelConfig.upsert({
            where: { notificationType: entry.notificationType },
            create: {
              notificationType: entry.notificationType,
              pushEnabled: entry.pushEnabled,
              smsEnabled: entry.smsEnabled,
              emailEnabled: entry.emailEnabled,
            },
            update: {
              pushEnabled: entry.pushEnabled,
              smsEnabled: entry.smsEnabled,
              emailEnabled: entry.emailEnabled,
            },
          })
        )
      );

      return { success: true, configs: results };
    },
  },
};
```

- [x] **Step 5: Register the resolver**

In `lib/graphql/schema/resolvers/index.ts`:
1. Add import near the other resolver imports:
   ```ts
   import { notificationChannelConfigResolvers } from "./notificationChannelConfig";
   ```
2. Spread `...notificationChannelConfigResolvers.Query` into `Query`.
3. Spread `...notificationChannelConfigResolvers.Mutation` into `Mutation`.

- [x] **Step 6: Run tests to verify they pass**

Run: `npx vitest run __tests__/lib/graphql/schema/resolvers/notificationChannelConfig.test.ts`
Expected: PASS (5 base + 5 security-floor tests).

- [x] **Step 7: Typecheck**

Run: `npx tsc -p tsconfig.json --noEmit 2>&1 | grep -E "notificationChannelConfig|notification\.ts"`
Expected: no output.

- [x] **Step 8: Commit**

```bash
git add lib/graphql/schema/typeDefs/notification.ts lib/graphql/schema/resolvers/notificationChannelConfig.ts lib/graphql/schema/resolvers/index.ts __tests__/lib/graphql/schema/resolvers/notificationChannelConfig.test.ts
git commit -m "feat(graphql): add notification channel config query and mutation"
```

---

## Task 8: Admin UI page

**Files:**
- Create: `app/(dashboard)/system/notification-channels/page.tsx`
- Create: `lib/i18n/dictionaries/en/notificationChannels.ts`
- Modify: `lib/i18n/dictionaries/en.ts`

**Interfaces:**
- Consumes: `notificationChannelConfigs` query and `updateNotificationChannelConfigs` mutation from Task 7.

- [x] **Step 1: Add the dictionary file**

```ts
// lib/i18n/dictionaries/en/notificationChannels.ts
export const notificationChannels = {
  title: "Notification Channels",
  subtitle: "Enable or disable PUSH, SMS, and EMAIL delivery per notification type",
  columns: {
    push: "Push",
    sms: "SMS",
    email: "Email",
  },
};
```

- [x] **Step 2: Export the dictionary**

In `lib/i18n/dictionaries/en.ts`, import and spread `notificationChannels`.

- [x] **Step 3: Write the page**

Create `app/(dashboard)/system/notification-channels/page.tsx` as a client component. Structure it like `app/(dashboard)/mobile-banking/transaction-type-limits/page.tsx`:

- Apollo `useQuery` for `GET_NOTIFICATION_CHANNEL_CONFIGS`.
- Apollo `useApprovalMutation` for `UPDATE_NOTIFICATION_CHANNEL_CONFIGS`.
- Local `edits` state keyed by `notificationType`.
- A 16-row × 3-column table with `Switch` components.
- Save handler builds full entries for every changed row and calls the mutation.

Use `NotificationType` from `@prisma/client` or hard-code the 16 values as a const array in the page. The GraphQL enum order does not matter; the page should render rows in a stable order (e.g. the order of the array).

- [x] **Step 4: Typecheck the page**

Run: `npx tsc -p tsconfig.json --noEmit 2>&1 | grep notification-channels`
Expected: no output.

- [x] **Step 5: Commit**

```bash
git add app/(dashboard)/system/notification-channels/page.tsx lib/i18n/dictionaries/en/notificationChannels.ts lib/i18n/dictionaries/en.ts
git commit -m "feat(ui): add notification channels admin matrix page"
```

---

## Task 9: Sidebar navigation and i18n label

**Files:**
- Modify: `lib/navigation/admin-sidebar-nav.ts`
- Modify: `lib/i18n/dictionaries/en/sidebar.ts`

**Interfaces:**
- Produces: a visible sidebar entry under Configuration.

- [x] **Step 1: Add the sidebar item**

In `lib/navigation/admin-sidebar-nav.ts`, inside the `configuration` section's `items` array, add a new sibling entry (e.g. after `statement-templates`):

```ts
{
  kind: "link",
  href: "/system/notification-channels",
  icon: Bell, // or MessageSquare, or another existing import; add the import if needed
  labelKey: "sidebar.notificationChannels",
  permission: { resource: "system_config", action: "read" },
},
```

Also add `"/system/notification-channels"` to the section's `activePrefixes` array so the Configuration section highlights when the page is open.

- [x] **Step 2: Add the label**

In `lib/i18n/dictionaries/en/sidebar.ts`, add:
```ts
notificationChannels: "Notification Channels",
```

- [x] **Step 3: Typecheck**

Run: `npx tsc -p tsconfig.json --noEmit 2>&1 | grep admin-sidebar-nav`
Expected: no output.

- [x] **Step 4: Commit**

```bash
git add lib/navigation/admin-sidebar-nav.ts lib/i18n/dictionaries/en/sidebar.ts
git commit -m "feat(nav): add Notification Channels to Configuration sidebar"
```

---

## Task 10: Final verification

- [x] **Step 1: Run the focused test suites**

```bash
npx vitest run __tests__/lib/services/notifications/channel-config.test.ts \
  __tests__/lib/services/push-notification*.test.ts \
  __tests__/lib/services/notifications/index.test.ts \
  __tests__/lib/services/account-alert-channel-config.test.ts \
  __tests__/lib/graphql/schema/resolvers/notificationChannelConfig.test.ts \
  __tests__/lib/approval/dispatcher-role.test.ts
```

Expected: all tests pass.

- [x] **Step 2: Run full typecheck**

```bash
npx tsc -p tsconfig.json --noEmit
```

Expected: no TypeScript errors. (Note: repository has pre-existing errors in `.next/` build artifacts and unrelated test files; none touch the files changed by this plan.)

- [x] **Step 3: Confirm no unintended changes**

```bash
git status
```

Expected: only the files listed in the plan are modified/created; `.agents/` is untouched.

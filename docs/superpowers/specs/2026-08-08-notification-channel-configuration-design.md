# Notification Channel Configuration — Design Spec

## 1. Problem statement

Today the only switches that turn notification channels on or off are per-user preferences on `MobileUser` (`smsNotifications`, `emailNotifications`, `pushNotifications`). There is no system-wide kill switch per notification type. This feature adds an admin matrix — rows = the 16 `NotificationType` enum values, columns = PUSH / SMS / EMAIL — that lets an admin disable a channel for an entire notification type. A notification is delivered on a channel only when **both** the admin-config switch and the user's personal preference are enabled.

## 2. Locked product decisions

1. **Maker/checker approval required.** The mutation follows the `TRANSACTION_TYPE_LIMIT_UPDATE` pattern exactly: it creates an `ApprovalRequest` with 2 required approval levels and the actual write happens in the registered dispatcher once the final approver executes it.
2. **Security floor.** For `SECURITY_ALERT`, `LOGIN_ALERT`, `NEW_DEVICE_ATTEMPT`, `DEVICE_APPROVED`, and `DEVICE_DENIED`, the mutation rejects any submission that would leave all three channels disabled. This validation runs **before** the approval guard, matching this repo's convention that input validation precedes `checkApprovalRequired`.
3. **Default on migration day is all channels enabled.** Every `NotificationType` starts with `{pushEnabled: true, smsEnabled: true, emailEnabled: true}`, which matches current live behavior. The query synthesizes an all-true default row for any type that has no database record yet, mirroring how `transactionTypeLimitResolvers.Query.transactionTypeLimits` synthesizes rows for missing `(categoryId, transactionType)` pairs.
4. **No "in-app" column.** The matrix only exposes PUSH, SMS, and EMAIL. The `PushNotification` DB row / in-app inbox is **not** gated by this config; it always persists regardless of channel toggles, exactly as it does today.
5. **Enforced at send time.** The config must be checked on the real send paths, not only stored. The open integration question — where those send paths are — is answered in section 3.

## 3. Enforcement chokepoint

### 3.1 What `PushNotificationService.send` actually does

`lib/services/push-notification.ts` is **push + in-app persistence only**. It:

- looks up the user's push preference and devices,
- persists a `PushNotification` row (unless `skipPersistence` is true),
- sends the message via FCM,
- publishes the record to GraphQL subscriptions.

It never sends SMS or email. Therefore all push delivery for every `NotificationType` flows through this single function, either directly or via the helper methods (`sendCheckbookStatusUpdate`, `sendAccountFrozenAlert`, `sendTransactionAlert`, `sendTestNotification`, `sendSystemAnnouncement`, `sendAccountAlert`, `sendLoginAlert`, `sendNewDeviceLoginAttempt`, `sendPaymentDueReminder`, `sendTermsUpdatedNotification`, `sendPrivacyPolicyUpdatedNotification`).

### 3.2 Where SMS and email are sent

SMS and email are not sent through `PushNotificationService`. They are sent from two places that deal with `NotificationType`-classed messages:

1. **`lib/services/notifications/index.ts`** (`NotificationService`)
   - `sendWelcome` → push (`SYSTEM_ANNOUNCEMENT`) + SMS + email
   - `sendTransactionNotification` → push (`TRANSACTION_COMPLETE` / `TRANSACTION_FAILED`) + SMS + email
   - `sendAccountAlert` → push (via `PushNotificationService.sendAccountAlert`) + SMS + email
2. **`lib/services/account-alert.ts`** (`AccountAlertService`)
   - `triggerAlert` → push + SMS + email for `LOW_BALANCE`, `LARGE_TRANSACTION`, `SUSPICIOUS_ACTIVITY`, `PAYMENT_DUE`
   - `triggerLoginAlert` → push + SMS + email for new-logins

`notificationService.sendOTP` and `notificationService.sendTempPassword` do **not** use `NotificationType` at all; they pass strings such as `"otp"` / `"password_reset"` and are explicitly out of scope.

### 3.3 Decision

There is no single function that sends all three channels, so enforcement has three insertion points:

| Channel | Chokepoint | Config check |
|---|---|---|
| **PUSH** | `PushNotificationService.send` | Check `pushEnabled`; if disabled, still persist the `PushNotification` row and publish to subscriptions, but skip the FCM multicast. |
| **SMS / EMAIL (standard path)** | `NotificationService.sendWelcome`, `sendTransactionNotification`, `sendAccountAlert` | Combine the user's preference with the admin config (`user.smsNotifications && config.smsEnabled`, etc.). |
| **SMS / EMAIL (alert path)** | `AccountAlertService.triggerAlert` and `triggerLoginAlert` | After filtering `channels` by user preferences, further filter by the admin config for the mapped `NotificationType`. |

A shared helper `getNotificationChannelConfig(type: NotificationType)` in `lib/services/notifications/channel-config.ts` returns the configured `{pushEnabled, smsEnabled, emailEnabled}` or the all-true default when no row exists. All three chokepoints use it.

### 3.4 Mapping alert types to `NotificationType`

For the alert SMS/email chokepoint, use the same mapping the push service already uses:

| AlertType / context | NotificationType used for config lookup |
|---|---|
| `LOW_BALANCE`, `LARGE_TRANSACTION` | `ACCOUNT_ALERT` |
| `SUSPICIOUS_ACTIVITY` | `SECURITY_ALERT` |
| `PAYMENT_DUE` | `PAYMENT_DUE` |
| `ACCOUNT_LOGIN` (login alert) | `LOGIN_ALERT` |

## 4. Data model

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

  @@unique([notificationType])
  @@map("fdh_notification_channel_configs")
}
```

No seed data is required — the all-true default is synthesized by the query.

## 5. GraphQL contract

Add to `lib/graphql/schema/typeDefs/notification.ts`:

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

Notes:
- The input fields are non-nullable booleans. The UI builds full entries for every changed row, so each entry carries the complete intended state.
- The query follows the transaction-type-limits precedent: it returns all 16 rows, synthesizing `pushEnabled: true, smsEnabled: true, emailEnabled: true` for missing rows.
- The directive uses bare `@auth(type: ADMIN)` to match the transaction-type-limits precedent. This is a known permission gap compared with the sidebar's `system_config:read` check; the plan notes it but does not silently "fix" it beyond the scope.

## 6. Approval wiring

Mirror `TRANSACTION_TYPE_LIMIT_UPDATE`:

1. Add `NOTIFICATION_CHANNEL_CONFIG_UPDATE` to `lib/approval/types.ts`. `lib/graphql/schema/typeDefs/approvals.ts` derives the GraphQL enum from this automatically.
2. Add the default config to `lib/approval/config.ts`:
   ```ts
   [ApprovalRequestType.NOTIFICATION_CHANNEL_CONFIG_UPDATE]: {
     type: ApprovalRequestType.NOTIFICATION_CHANNEL_CONFIG_UPDATE,
     requiredLevels: 2,
     expiryHours: 12,
     isActive: true,
   },
   ```
3. In the resolver, call a `guardNotificationChannelConfigAction` helper before any DB write. The helper calls `checkApprovalRequired` and throws `APPROVAL_REQUIRED` when maker-checker is active.
4. Register a dispatcher in `lib/approval/dispatcher.ts` that performs the same `prisma.notificationChannelConfig.upsert` the resolver would have done. Logic is intentionally duplicated with the resolver's non-approval path, matching the TTL precedent.
5. Pending-approval diff UI is generic (`components/approvals/payload-preview.tsx` renders `payload.input.entries`). No custom renderer is required.

## 7. Security-floor validation

Before calling the approval guard, the mutation iterates `input.entries`. For any entry whose `notificationType` is one of the five security-critical types, if `pushEnabled === false && smsEnabled === false && emailEnabled === false`, it throws:

```ts
throw new GraphQLError(
  `At least one channel must remain enabled for ${entry.notificationType}`,
  { extensions: { code: "BAD_USER_INPUT" } }
);
```

This runs before `checkApprovalRequired` so an invalid configuration is never staged as an approval request. The dispatcher does not need to re-validate because the payload that reaches it has already passed this check.

## 8. Admin UI

- **Route:** `/system/notification-channels` (Configuration section convention).
- **Page:** `app/(dashboard)/system/notification-channels/page.tsx`, a client component mirroring `app/(dashboard)/mobile-banking/transaction-type-limits/page.tsx`.
- **Matrix:** 16 rows × 3 columns. Each cell is a switch/checkbox controlling one boolean.
- **State:** `edits` keyed by `notificationType`; save builds full entries for every changed row and calls `updateNotificationChannelConfigs` once via `useApprovalMutation`.
- **Sidebar:** add a link under the `configuration` section in `lib/navigation/admin-sidebar-nav.ts` using `permission: { resource: "system_config", action: "read" }`.
- **i18n:** add `notificationChannels` to `lib/i18n/dictionaries/en/sidebar.ts` and create `lib/i18n/dictionaries/en/notificationChannels.ts` for page title/subtitle/column headers. Export it from `lib/i18n/dictionaries/en.ts`.

## 9. Testing strategy

- **Resolver unit test** (`__tests__/lib/graphql/schema/resolvers/notificationChannelConfig.test.ts`):
  - query returns 16 rows with all-true defaults when the table is empty,
  - query returns persisted values for existing rows,
  - mutation throws `APPROVAL_REQUIRED` and does not upsert when approval is required,
  - mutation upserts when approval is not required,
  - mutation rejects a security-critical type with all channels disabled before calling `checkApprovalRequired`.
- **Dispatcher test** (extend an existing dispatcher test file or add a focused one):
  - call `executeApprovalRequest({ type: ApprovalRequestType.NOTIFICATION_CHANNEL_CONFIG_UPDATE, payload: { input: { entries } } })` and assert `prisma.notificationChannelConfig.upsert` is called with the right values.
- **Channel-config helper test** (`__tests__/lib/services/notifications/channel-config.test.ts`):
  - returns stored config when a row exists,
  - returns all-true defaults when no row exists.
- **Push notification service test** (`__tests__/lib/services/push-notification.test.ts`):
  - persists a `PushNotification` row but does not call FCM when `pushEnabled` is false for the type.
- **Notification service test** (`__tests__/lib/services/notifications/index.test.ts` or existing welcome test):
  - skips SMS/Email when the admin config disables them, even if the user preference is enabled.
- **Account alert service test**:
  - `triggerAlert` / `triggerLoginAlert` skip SMS/Email when the config disables them.

## 10. Out of scope

- OTP and temporary-password sends (`notificationService.sendOTP`, `notificationService.sendTempPassword`) — they do not pass `NotificationType` values and are documented as bypassing preferences.
- Bulk communications (`app/api/communications/bulk/route.ts`) and admin/admin-user emails — these are not `NotificationType`-driven.
- Statement/report emails — out of scope.
- Changing the meaning of `MobileUser.smsNotifications/emailNotifications/pushNotifications`; they remain the per-user master switches.
- Gating the `PushNotification` DB row / in-app inbox; it always persists.
- Custom approval payload renderer.

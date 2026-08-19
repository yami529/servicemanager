# Audit Trail Implementation TODO

This document tracks the missing areas for audit logging in the Service Manager system. While the core audit infrastructure (MongoDB + Redis + AuditLogger) is robust, several administrative and configuration actions are currently not being recorded.

## ✅ Completed

- [x] **Exchange Rates** (`app/(dashboard)/system/exchange-rates/actions.ts`)
  - Audit `upsertExchangeRate` (Create/Update)
  - Audit `deleteExchangeRate`
- [x] **External Banks** (`app/(dashboard)/system/external-banks/actions.ts`)
  - Audit `upsertExternalBank` (Create/Update)
  - Audit `deleteExternalBank`
- [x] **Third-Party Clients** (`app/api/admin/third-party/clients/[id]/route.ts`)
  - Audit `PATCH` (Update client details/status)
  - Audit `DELETE` (Deactivate client)
- [x] **Checkbook Requests** (`app/api/checkbook-requests/[id]/route.ts`)
  - Audit `PATCH` (Status updates: Approve, Reject, Ready, Collected)
  - Audit `DELETE` (Request deletion)
- [x] **Registration Processing** (`app/api/registrations/[id]/process/route.ts`)
  - Record high-level audit entry for the final decision (Approve/Reject/Fail) including the admin actor.
- [x] **Admin User Creation** (`lib/graphql/schema/resolvers/adminWebUser.ts`)
  - Fix: Use `AuditEventType.ADMIN_USER_CREATED` instead of `ADMIN_USER_UPDATED` when creating a new user.
- [x] **Forms** (`lib/graphql/schema/resolvers/forms.ts`)
  - Audit `createForm`, `updateForm`, `deleteForm`, `duplicateForm`
- [x] **Workflows** (`lib/graphql/schema/resolvers/workflow.ts`, `workflowStep.ts`)
  - Audit creation, modification, and deletion of workflows and steps.
- [x] **App Screens** (`lib/graphql/schema/resolvers/appScreen.ts`)
  - Audit `createAppScreen`, `updateAppScreen`, `deleteAppScreen`, `reorderAppScreens`
  - Audit Page-level changes (`createAppScreenPage`, `updateAppScreenPage`, etc.)
- [x] **System Settings** (`app/(dashboard)/system/settings/actions.ts`)
  - Audit `updateSystemSetting` and `updateSuspenseAccounts`.
- [x] **Database Connections** (`lib/graphql/schema/resolvers/databaseConnection.ts`)
  - Audit creation, modification, or deletion of database connections.
- [x] **Audit Log Cleanup** (`lib/db/mongodb-client.ts`)
  - Verified: TTL index exists (90-day retention).

## 🟡 Remaining / Ongoing

- [ ] **Performance Monitoring**
  - Add alerts for `AuditConsumer` health and Redis queue depth.
- [ ] **Audit UI Enhancements**
  - Add "Export to CSV" for audit logs.
  - Add "View Details" JSON viewer for structured data in the UI.

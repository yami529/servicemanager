# Maker-Checker Inventory Report

**Date:** 2026-05-09  
**Updated:** 2026-05-09 (all recommendations implemented)  
**Scope:** All backend GraphQL mutations, Server Actions, and frontend approval guard usage.

---

## 1. Executive Summary

The multi-approval (maker-checker) system currently guards **43 operation types** across **13 resolver files** and **4 server action files**.

**All recommendations from the original report have been implemented.**

---

## 2. Currently Guarded Operations

### GraphQL Resolvers — Inline Guards

| Resolver File | Mutation | Type Enum | Levels | Expiry | Notes |
|---------------|----------|-----------|--------|--------|-------|
| `accountCategory.ts` | `createAccountCategory` | `ACCOUNT_CATEGORY_CREATE` | 2 | 12h | |
| `accountCategory.ts` | `updateAccountCategory` | `ACCOUNT_CATEGORY_UPDATE` | 2 | 12h | |
| `accountCategory.ts` | `deleteAccountCategory` | `ACCOUNT_CATEGORY_DELETE` | 3 | 12h | |
| `mobileUser.ts` | `createMobileUser` | `MOBILE_USER_CREATE` | 2 | 24h | ✅ Added |
| `mobileUser.ts` | `updateMobileUser` | `MOBILE_USER_UPDATE` | 2 | 24h | ✅ Added |
| `mobileUser.ts` | `blockMobileUser` | `MOBILE_USER_BLOCK` | 2 | 24h | Admin-only |
| `mobileUser.ts` | `unblockMobileUser` | `MOBILE_USER_UNBLOCK` | 2 | 24h | Admin-only |
| `mobileUserAccount.ts` | `linkAccountToUser` | `MOBILE_USER_ACCOUNT_LINK` | 1 | 24h | Admin-only; mobile bypasses |
| `mobileUserAccount.ts` | `unlinkAccountFromUser` | `MOBILE_USER_ACCOUNT_UNLINK` | 2 | 24h | Admin-only; mobile bypasses |
| `mobileUserAccount.ts` | `setPrimaryAccount` | `MOBILE_USER_ACCOUNT_SET_PRIMARY` | 1 | 24h | Admin-only; mobile bypasses |
| `mobileUserAccount.ts` | `freezeAccount` | `MOBILE_USER_ACCOUNT_FREEZE` | 2 | 24h | ✅ Added; mobile bypasses |
| `mobileUserAccount.ts` | `unfreezeAccount` | `MOBILE_USER_ACCOUNT_UNFREEZE` | 2 | 24h | ✅ Added; mobile bypasses |
| `mobileUserKyc.ts` | `approveMobileUserKyc` | `KYC_VERIFY` | 2 | 24h | ✅ Added |
| `mobileUserProfile.ts` | `createMobileUserProfile` | `MOBILE_USER_PROFILE_CREATE` | 1 | 24h | ✅ Added |
| `mobileUserProfile.ts` | `updateMobileUserProfile` | `MOBILE_USER_PROFILE_UPDATE` | 1 | 24h | ✅ Added |
| `mobileUserProfile.ts` | `deleteMobileUserProfile` | `MOBILE_USER_PROFILE_DELETE` | 2 | 24h | ✅ Added |
| `passkey.ts` | `approveDevice` | `DEVICE_APPROVE` | 1 | 12h | Admin-only |
| `passkey.ts` | `revokeDevice` | `DEVICE_REVOKE` | 1 | 12h | Admin-only |
| `passkey.ts` | `deleteDevice` | `DEVICE_DELETE` | 2 | 24h | Admin-only |
| `beneficiary.ts` | `createBeneficiary` | `BENEFICIARY_CREATE` | 1 | 24h | Admin-only; mobile bypasses |
| `beneficiary.ts` | `updateBeneficiary` | `BENEFICIARY_UPDATE` | 1 | 24h | Admin-only; mobile bypasses |
| `beneficiary.ts` | `deleteBeneficiary` | `BENEFICIARY_DELETE` | 2 | 24h | Admin-only; mobile bypasses |
| `beneficiary.ts` | `toggleBeneficiaryStatus` | `BENEFICIARY_TOGGLE_STATUS` | 1 | 24h | ✅ Added |
| `checkbookRequest.ts` | `updateCheckbookRequest` | `CHECKBOOK_REQUEST_UPDATE` | 2 | 24h | ✅ Added |
| `adminWebUser.ts` | `adminWebCreateUser` | `ADMIN_USER_CREATE` | 3 | 12h | ✅ Added |
| `adminWebUser.ts` | `adminWebUpdateUser` | `ADMIN_USER_UPDATE` | 2 | 12h | ✅ Added |
| `role.ts` | `createRole` | `ROLE_CREATE` | 3 | 12h | ✅ Added |
| `role.ts` | `updateRole` | `ROLE_UPDATE` | 2 | 12h | ✅ Added |
| `role.ts` | `deleteRole` | `ROLE_DELETE` | 3 | 12h | ✅ Added |
| `walletTier.ts` | `createWalletTier` | `WALLET_TIER_CREATE` | 2 | 24h | ✅ Added |
| `walletTier.ts` | `updateWalletTier` | `WALLET_TIER_UPDATE` | 2 | 24h | ✅ Added |
| `walletTier.ts` | `deleteWalletTier` | `WALLET_TIER_DELETE` | 2 | 24h | ✅ Added |
| `appScreen.ts` | `createAppScreen` | `APP_SCREEN_CREATE` | 2 | 72h | ✅ Added |
| `appScreen.ts` | `updateAppScreen` | `APP_SCREEN_UPDATE` | 2 | 72h | Reused existing enum |
| `appScreen.ts` | `deleteAppScreen` | `APP_SCREEN_DELETE` | 2 | 72h | ✅ Added |
| `workflow.ts` | `createWorkflow` | `WORKFLOW_CREATE` | 2 | 72h | ✅ Added |
| `workflow.ts` | `createWorkflowWithSteps` | `WORKFLOW_CREATE` | 2 | 72h | ✅ Added |
| `workflow.ts` | `updateWorkflow` | `WORKFLOW_UPDATE` | 2 | 72h | Reused existing enum |
| `workflow.ts` | `deleteWorkflow` | `WORKFLOW_DELETE` | 2 | 72h | ✅ Added |
| `workflowStep.ts` | `createWorkflowStep` | `WORKFLOW_STEP_CREATE` | 1 | 72h | ✅ Added |
| `workflowStep.ts` | `updateWorkflowStep` | `WORKFLOW_STEP_UPDATE` | 1 | 72h | ✅ Added |
| `workflowStep.ts` | `deleteWorkflowStep` | `WORKFLOW_STEP_DELETE` | 1 | 72h | ✅ Added |
| `forms.ts` | `createForm` | `FORM_CREATE` | 2 | 72h | ✅ Added |
| `forms.ts` | `updateForm` | `FORM_UPDATE` | 2 | 72h | Reused existing enum |
| `forms.ts` | `deleteForm` | `FORM_DELETE` | 2 | 72h | ✅ Added |
| `translation.ts` | `addLanguage` | `TRANSLATION_CREATE` | 1 | 48h | ✅ Added |
| `translation.ts` | `updateLanguage` | `TRANSLATION_UPDATE` | 1 | 48h | ✅ Added |
| `translation.ts` | `deleteLanguage` | `TRANSLATION_DELETE` | 2 | 48h | ✅ Added |

### Server Actions / API Routes — `checkApprovalRequired`

| File | Action(s) | Type Enum |
|------|-----------|-----------|
| `app/api/admin/third-party/clients/[id]/route.ts` | PUT, DELETE | `THIRD_PARTY_UPDATE` |
| `app/(dashboard)/system/exchange-rates/actions.ts` | create, update, delete | `EXCHANGE_RATE_UPDATE` |
| `app/(dashboard)/system/settings/actions.ts` | update settings | `SYSTEM_SETTINGS_UPDATE` |
| `app/(dashboard)/mobile-banking/billers/actions.ts` | create, update, delete | `BILLER_UPDATE` |

---

## 3. Frontend Cleanup — ✅ COMPLETE

All pages migrated from `useApprovalGuard` to backend-driven `handleApprovalError`:

| File | Status |
|------|--------|
| `app/(dashboard)/admin-users/page.tsx` | ✅ Cleaned |
| `app/(dashboard)/system/roles/page.tsx` | ✅ Cleaned |
| `app/(dashboard)/system/roles/[id]/page.tsx` | ✅ Cleaned |
| `app/(dashboard)/mobile-banking/account-categories/page.tsx` | ✅ Cleaned |

> `useApprovalGuard` now only exists in its own definition file and is no longer imported anywhere in `app/`.

---

## 4. Dispatcher Gap

12 `ApprovalRequestType` enum values still have **NO dispatcher** registered. These are mostly financial/transactional types that may not need maker-checker in the current architecture:

`TRANSACTION_CREATE`, `CARDLESS_WITHDRAWAL_APPROVE`, `REGISTRATION_APPROVE`, `EXTERNAL_BANK_UPDATE`, `DATABASE_MIGRATION`, `BACKUP_RESTORE`, `BULK_OPERATION`, `SUPPORT_TICKET_CLOSE`

---

## 5. Files Modified in This Implementation

### Backend Core
- `lib/approval/types.ts` — 22 new enum values added
- `lib/approval/config.ts` — 22 new default configs added
- `lib/approval/dispatcher.ts` — 25 new dispatchers registered
- `lib/approval/guard.ts` — Type fix for `withApprovalGuard` return type

### Resolvers
- `lib/graphql/schema/resolvers/adminWebUser.ts` — Guards on create & update
- `lib/graphql/schema/resolvers/role.ts` — Guards on create, update, delete
- `lib/graphql/schema/resolvers/beneficiary.ts` — Guard on toggle status
- `lib/graphql/schema/resolvers/checkbookRequest.ts` — Guard on update
- `lib/graphql/schema/resolvers/mobileUser.ts` — Guards on create & update
- `lib/graphql/schema/resolvers/mobileUserAccount.ts` — Guards on freeze & unfreeze
- `lib/graphql/schema/resolvers/mobileUserKyc.ts` — Guard on KYC approve
- `lib/graphql/schema/resolvers/mobileUserProfile.ts` — Guards on profile CRUD
- `lib/graphql/schema/resolvers/walletTier.ts` — Guards on tier CRUD
- `lib/graphql/schema/resolvers/appScreen.ts` — Guards on screen CRUD
- `lib/graphql/schema/resolvers/workflow.ts` — Guards on workflow CRUD
- `lib/graphql/schema/resolvers/workflowStep.ts` — Guards on step CRUD
- `lib/graphql/schema/resolvers/forms.ts` — Guards on form CRUD
- `lib/graphql/schema/resolvers/translation.ts` — Guards on language CRUD

### Frontend
- `app/(dashboard)/admin-users/page.tsx` — Removed `useApprovalGuard`
- `app/(dashboard)/system/roles/page.tsx` — Removed `useApprovalGuard`
- `app/(dashboard)/system/roles/[id]/page.tsx` — Removed `useApprovalGuard`

---

## 6. Remaining Unguarded (Low Priority)

These are either self-service, low-impact, or intentionally excluded:

- `walletTier.ts` — `reorderWalletTiers`, `updateMobileUserKYC`, `upgradeWalletUserTier`
- `appScreen.ts` — `reorderAppScreens`, page CRUD mutations
- `workflow.ts` — `attachWorkflowToPage`, `detachWorkflowFromPage`
- `workflowStep.ts` — `reorderWorkflowSteps`
- `forms.ts` — `toggleFormActive`, `duplicateForm`
- `translation.ts` — `updateTranslationOverride`, `resetTranslationOverride`
- `mobileUser.ts` — `setMemoWord` (self-service)
- `mobileUserAccount.ts` — `updateAccount`, `hideAccount`, `unhideAccount`, `setAccountNickname`, `triggerAccountDiscovery`

---

*Report generated and all recommendations implemented on 2026-05-09.*

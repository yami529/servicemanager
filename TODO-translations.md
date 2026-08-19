# Translation TODO List

## Phase 1: Infrastructure Synchronization
- [x] Synchronize `lib/i18n/dictionaries/pt.ts` with `en.ts` (add missing `labels` and `descriptions` sections).
- [x] Fix English remnants in `pt.ts` (e.g., in `common.table.columns`).

## Phase 2: Page-Specific Migrations (Hardcoded Strings)
- [x] **Admin Users** (`app/(dashboard)/admin-users/page.tsx`)
    - [x] Translate "Add Admin User" modal labels and descriptions.
    - [x] Translate "Assign Role" dialog labels.
    - [x] Translate "Reset Password" confirmation dialog.
- [x] **Workflows** (`app/(dashboard)/system/workflows/page.tsx`)
    - [x] Translate filter buttons (All, Active, Inactive).
    - [x] Translate "Create/Edit Workflow" dialog.
    - [x] Translate "Delete Workflow" confirmation.
- [x] **Transactions** (`app/(dashboard)/mobile-banking/transactions/page.tsx`)
    - [x] Translate "Create Transaction" form labels and placeholders.
    - [x] Translate "T24 Response Details" viewer labels.
- [ ] **Customer Care**
    - [ ] Branch Locations
    - [ ] FAQs
    - [ ] Tickets
- [ ] **System Configuration**
    - [ ] App Screens
    - [ ] Forms
    - [ ] Migrations
    - [ ] Databases

## Phase 3: Global UI Elements
- [ ] Translate all `placeholder` attributes in inputs and textareas.
- [ ] Translate all `toast()` notification messages.
- [ ] Translate validation error messages.

## Phase 4: Validation
- [ ] Verify all pages in English.
- [ ] Verify all pages in Portuguese.
- [ ] Run build and type checks.

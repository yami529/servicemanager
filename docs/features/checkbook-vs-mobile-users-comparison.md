# Checkbook Requests Page vs. Mobile Users Page — Comparison

## Executive Summary

Both pages are admin data tables built on the same architectural foundation (`DataTable`, `useServerTable`, GraphQL/Apollo, server-side pagination). However, they diverge significantly in **feature richness**, **UX patterns**, **action complexity**, and **backend integration depth**. The Checkbook Requests page is the more mature, feature-complete implementation.

---

## 1. Architecture & Foundation

| Aspect | Checkbook Requests | Mobile Users |
|--------|-------------------|--------------|
| **Framework** | Next.js 16 + React 19 + TypeScript | Same |
| **Styling** | Tailwind CSS v4 + shadcn/ui | Same |
| **Data fetching** | Apollo Client `useQuery` / `useMutation` | Same |
| **Table component** | `DataTable` with server mode | Same |
| **Pagination hook** | `useServerTable()` (default pageSize: 10) | `useServerTable(20)` (default pageSize: 20) |
| **Display data hook** | `useDisplayData()` | Same |
| **Skeleton loading** | Yes (`serverLoading={loading && !hasData}`) | Same |
| **Suspense wrapper** | Yes (full-screen `RefreshCw` fallback) | No — renders directly |

**Verdict:** Identical foundation. Mobile Users uses a larger default page size (20 vs 10).

---

## 2. UI/UX Comparison

### 2.1 Title Bar

| Feature | Checkbook Requests | Mobile Users |
|---------|-------------------|--------------|
| Icon | `BookOpen` | None (text only) |
| Controls | Refresh, Excel (green), PDF (red) | Refresh, Excel (untitled, uncolored) |
| Control layout | `<div className="flex items-center gap-2 flex-wrap">` | Same |

### 2.2 Filters Toolbar

| Filter | Checkbook Requests | Mobile Users |
|--------|-------------------|--------------|
| **Status dropdown** | `<select>` with translated labels, i18n `checkbook.labels.all` showing total count | `<select>` with hardcoded "All Status", "Active", "Inactive", "Blocked" |
| **Date range** | Two separate `Input type="date"` fields with `common.date.from/to` labels + "This Month" reset button | Two raw `<input type="date">` elements with a dash separator, no reset button |
| **Dynamic filter** | Collection Point dropdown (populated from `checkbookRequestCollectionPoints` query) | None |
| **Search** | Debounced (300ms) via `useServerTable`, placeholder from i18n | Same mechanism, placeholder hardcoded fallback |
| **Filter styling** | `h-9 rounded-md border border-input bg-background px-3 text-sm` | `h-8 rounded-md border border-input bg-transparent px-2 text-sm` |
| **Date defaults** | Current month range via `getCurrentMonthRange()` | Empty strings (no default) |

### 2.3 Table Columns

| Column | Checkbook Requests | Mobile Users |
|--------|-------------------|--------------|
| Row numbers | Yes (`showRowNumbers`, header from i18n) | Yes (`showRowNumbers`, header `#`) |
| User info | Composite: username/phone + customer number | Single: context, username, phoneNumber (separate columns) |
| Account | Monospace `accountNumber` | N/A |
| Status | `<StatusBadge>` with `translateStatusOneWord()` | `<StatusBadge>` with inline conditional logic (BLOCKED/ACTIVE/INACTIVE) |
| Date | `requestedAt` with `Calendar` icon, full locale string | `createdAt` with `Calendar` icon, full locale string |
| Actions | `RowActionsMenu` (dropdown) — context-aware, permission-gated | `FdhActionButton` (inline buttons) — always visible block/unblock/create profile |

### 2.4 Action Patterns

| Aspect | Checkbook Requests | Mobile Users |
|--------|-------------------|--------------|
| **Action component** | `RowActionsMenu` (compact dropdown) | `FdhActionButton` (inline buttons per row) |
| **Action density** | 1–2 actions per row (status-dependent) | 2–3 buttons per row (always visible) |
| **Confirmation flow** | None (direct mutation) | AlertDialog for block/unblock, Dialog for create profile |
| **Action context** | Workflow-aware (only show valid next steps) | State-aware (show Block if not blocked, Unblock if blocked) |

---

## 3. Filtering & Search (Server-Side)

### 3.1 Filter Capabilities

| Filter | Checkbook Requests | Mobile Users |
|--------|-------------------|--------------|
| **Status** | 6 values + ALL | 3 values + ALL |
| **Text search** | 5-field OR search (account, collectionPoint, username, phone, customerNumber) | Single-field (context/username/phone — resolver handles it) |
| **Date range** | `requestedAt` with `dateFrom`/`dateTo` (DateTime args) | `createdAt` with `createdFrom`/`createdTo` (String args) |
| **Dynamic enum** | Collection points fetched from DB | None |
| **URL sync** | Reads `status` and `collectionPoint` from URL on mount | None |

### 3.2 GraphQL Query Arguments

```graphql
# Checkbook Requests — structured, type-safe
checkbookRequests(
  filter: CheckbookRequestFilterInput    # { status, accountNumber, mobileUserId, collectionPoint }
  page: Int
  pageSize: Int
  search: String
  dateFrom: DateTime
  dateTo: DateTime
): CheckbookRequestConnection!

# Mobile Users — flat, stringly-typed
mobileUsers(
  page: Int
  pageSize: Int
  search: String
  context: MobileUserContext
  customerNumber: String
  status: String          # "ACTIVE" | "INACTIVE" | "BLOCKED" — not an enum
  createdFrom: String     # YYYY-MM-DD as String, not DateTime
  createdTo: String
): MobileUsersResult!
```

**Verdict:** Checkbook Requests has a more rigorous GraphQL design — typed filter input, `DateTime` scalars for dates, and a dedicated connection type. Mobile Users uses flat string arguments.

---

## 4. Status Workflow & Business Logic

### 4.1 State Machine Complexity

**Checkbook Requests — Multi-step workflow:**
```
PENDING → APPROVED → READY_FOR_COLLECTION → COLLECTED
   ↓
REJECTED

(CANCELLED is user-initiated from mobile side)
```
- 6 distinct statuses
- Timestamp auto-population on each transition (`approvedAt`, `readyAt`, `collectedAt`, etc.)
- Push notifications sent on key transitions
- Approval workflow integration (`checkApprovalRequired`, `assertEntityNotLocked`)

**Mobile Users — Binary + Blocked:**
```
ACTIVE ↔ INACTIVE
   ↕
BLOCKED (with reason)
```
- Effectively 3 display states derived from `isActive` + `isBlocked` booleans
- No timestamp auto-population (except `blockedAt`)
- No approval workflow
- No notifications

### 4.2 Permission Model

| Page | Permission Checks | Gating |
|------|------------------|--------|
| **Checkbook Requests** | `checkbook_requests:read`, `:approve`, `:reject` | Reject action hidden if no `:reject` permission |
| **Mobile Users** | None visible on page | All actions visible to all users |

**Verdict:** Checkbook Requests has proper RBAC. Mobile Users lacks visible permission gating (may be handled at resolver level but not reflected in UI).

---

## 5. Mutations & Side Effects

### 5.1 Mutation Count & Complexity

| Page | Mutations Used | Side Effects |
|------|---------------|--------------|
| **Checkbook Requests** | 1 (`updateCheckbookRequest`) | Auto-timestamps, push notifications, approval workflow check, entity lock check |
| **Mobile Users** | 3 (`blockMobileUser`, `unblockMobileUser`, `createMobileUserProfile`) | Profile creation is independent; block/unblock toggle state |

### 5.2 Confirmation UX

| Page | Confirmations | Pattern |
|------|--------------|---------|
| **Checkbook Requests** | None | Direct mutation with optimistic toast feedback |
| **Mobile Users** | Block + Unblock + Create Profile | `AlertDialog` / `Dialog` with form inputs and cancel/submit buttons |

**Verdict:** Mobile Users is more cautious (confirmations for destructive actions). Checkbook Requests is faster (direct actions) but may benefit from confirmation dialogs for irreversible transitions.

---

## 6. Export Functionality

| Feature | Checkbook Requests | Mobile Users |
|---------|-------------------|--------------|
| **Excel export** | Yes — themed green button, 7 columns | Yes — unthemed button, 6 columns |
| **PDF export** | Yes — themed red button, landscape, title header, orange table header | No |
| **Export utility** | `exportToXLSX()` + `exportToPDF()` in `@/lib/utils/export` | `exportToXLSX()` only |
| **Lazy loading** | Yes (dynamic import) | Yes (dynamic import) |
| **Libraries** | `xlsx-js-style`, `jspdf`, `jspdf-autotable` | `xlsx-js-style` |

**Verdict:** Checkbook Requests has a complete export suite. Mobile Users only has Excel.

---

## 7. Backend / Resolver Comparison

| Aspect | Checkbook Requests | Mobile Users |
|--------|-------------------|--------------|
| **Schema location** | `lib/graphql/schema/typeDefs/checkbook.ts` | `lib/graphql/schema/typeDefs/mobileUser.ts` |
| **Resolver location** | `lib/graphql/schema/resolvers/checkbookRequest.ts` | `lib/graphql/schema/resolvers/mobileUser.ts` |
| **Authorization** | `requireAdminPermission()` per resolver | Likely similar (not reviewed in detail) |
| **Dataloaders** | `mobileUserById`, `adminUserById` | Extensive (accounts, devices, profiles, etc.) |
| **Prisma queries** | `findMany` + `count` with `where` | Same pattern |
| **Field resolvers** | `mobileUser`, `approvedByUser` | Many more (accounts, profile, walletTier, etc.) |
| **Push notifications** | Yes (`PushNotificationService`) | Not on these mutations |
| **Approval workflow** | Yes (`checkApprovalRequired`, `assertEntityNotLocked`) | No |

---

## 8. Internationalization (i18n)

| Aspect | Checkbook Requests | Mobile Users |
|--------|-------------------|--------------|
| **Dedicated namespace** | `checkbook` (EN + PT) | None — uses `mobileUsers` key (assumed) |
| **Table labels** | `COMMON_TABLE_HEADERS` + custom | `COMMON_TABLE_HEADERS` + hardcoded "Block Reason" |
| **Status labels** | `translateStatusOneWord()` with config map | Inline ternary in accessor |
| **Date labels** | `common.date.from`, `common.date.to`, `common.date.thisMonth` | None (raw inputs) |
| **Toast messages** | `sonner` toast with i18n keys | `useToast()` hook with hardcoded English strings |

**Verdict:** Checkbook Requests is fully i18n-ready. Mobile Users has hardcoded English in several places (toast titles, dialog text, filter labels).

---

## 9. Error Handling

| Scenario | Checkbook Requests | Mobile Users |
|----------|-------------------|--------------|
| **Query error** | `TablePageCard` error slot | `TablePageCard` error slot |
| **Mutation success** | `sonner` toast with translated message | `useToast()` with hardcoded English |
| **Mutation error** | `sonner` toast with GraphQL error message | `useToast()` with error message |
| **Loading state** | Skeleton rows + spinning refresh icon | Skeleton rows + spinning refresh icon |

---

## 10. Strengths & Weaknesses

### Checkbook Requests — Strengths
- ✅ Full i18n coverage (dedicated namespace, translated statuses, dates)
- ✅ Complete export suite (Excel + PDF, themed buttons)
- ✅ Dynamic filter (collection points from DB)
- ✅ URL state sync for filters
- ✅ Proper RBAC (permission-gated actions)
- ✅ Approval workflow integration
- ✅ Push notifications on status changes
- ✅ Auto-timestamp management
- ✅ Strongly typed GraphQL filter input

### Checkbook Requests — Weaknesses
- ❌ No confirmation dialogs for irreversible status changes (reject, cancel)
- ❌ No "This Month" default on Mobile Users (not applicable here)
- ❌ Actions are direct mutations without confirmation

### Mobile Users — Strengths
- ✅ Confirmation dialogs for destructive actions (block/unblock)
- ✅ Profile creation form (Dialog with structured inputs)
- ✅ Larger default page size (20)

### Mobile Users — Weaknesses
- ❌ No PDF export
- ❌ Unthemed, untitled export button
- ❌ Hardcoded English throughout (toasts, dialogs, filter labels)
- ❌ No dynamic filters
- ❌ No URL state sync
- ❌ No permission gating in UI
- ❌ No date defaults
- ❌ Uses deprecated `FdhActionButton` instead of `RowActionsMenu`
- ❌ Flat string args in GraphQL instead of typed filter input
- ❌ String dates (`createdFrom: String`) instead of `DateTime` scalars

---

## 11. Recommendations for Mobile Users Page

Based on the patterns established in Checkbook Requests:

1. **Migrate to `RowActionsMenu`** — Replace `FdhActionButton` inline buttons with the compact dropdown pattern
2. **Add i18n namespace** — Create `lib/i18n/dictionaries/en/mobileUsers.ts` and PT equivalent
3. **Add PDF export** — Reuse `exportToPDF()` from `@/lib/utils/export`
4. **Theme the Excel button** — Add green styling, align with Checkbook Requests pattern
5. **Type the GraphQL args** — Use a `MobileUserFilterInput` instead of flat strings
6. **Use `DateTime` scalars** — Change `createdFrom/To` from `String` to `DateTime`
7. **Add URL state sync** — Initialize filters from query params
8. **Add default date range** — Use `getCurrentMonthRange()` for created date filter
9. **Add permission gating** — Check permissions before showing block/unblock actions
10. **Replace `useToast` with `sonner`** — Align toast system across admin pages

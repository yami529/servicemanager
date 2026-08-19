# FdhActionButton Universal Button System Design

**Date:** 2026-05-16
**Goal:** Make `FdhActionButton` the single base for all buttons in the application — eliminating `ACTION_BUTTON_STYLES`, hardcoded color classNames, and direct `Button` usage in page-level code.

---

## Problem Statement

Button styling is fragmented across three patterns:

1. **`FdhActionButton`** (`components/ui/fdh-action-button.tsx`) — the intended shared component, but missing variants for warning, success, form submit, cancel, and back actions.
2. **`ACTION_BUTTON_STYLES`** (`lib/constants/button-styles.ts`) — a deprecated className-string constant still imported by ~19 pages. Already marked `@deprecated` in JSDoc, but `FdhActionButton` never gained the variants needed to replace it.
3. **Hardcoded `bg-fdh-orange`** — dialog submit and header CTA buttons in ~12 files apply inline className overrides directly on raw `Button`.

The Admin Users page (`admin-users/page.tsx`) is the intended visual template but itself uses all three patterns inconsistently. Changing any button color today requires editing multiple files across the codebase.

---

## Goal

One file — `components/ui/fdh-action-button.tsx` — is the only place you edit to change any button's color, icon, or behavior across the entire app.

---

## Section 1 — Variant Inventory

### Existing variants (unchanged)

| Variant | Style | Auto-icon | Use for |
|---------|-------|-----------|---------|
| `view` | blue outline | Eye | View details, drill-down |
| `edit` | blue outline | Pencil | Edit, modify |
| `delete` | red outline | Trash2 | Delete, remove (permanent) |
| `create` | solid orange fill | Plus | Table header "Add X" link buttons |
| `approve` | blue outline | Check | Approval workflow actions |
| `reject` | red outline | X | Rejection workflow actions |
| `default` | no style | — | Fallback / unstyled |

### New variants to add

| Variant | Style | Auto-icon | Use for |
|---------|-------|-----------|---------|
| `warning` | amber/fdh-orange outline | none | Reset Password, Suspend, Restore |
| `success` | green outline | none | Activate, Reactivate, Enable |
| `submit` | solid orange fill | none | Dialog/form submit buttons (Save, Add User, Save Role) |
| `cancel` | plain outline | none | Dialog cancel buttons, AlertDialogCancel |
| `back` | plain outline | none | Back navigation links |

**`submit` vs `create` distinction:**
- `create` auto-injects a `Plus` icon when not `asChild` — for table header "Add X" links
- `submit` never auto-injects an icon — for form submit buttons in dialogs where the label alone conveys intent or the caller provides a domain-specific icon

**`cancel` vs `back` distinction:**
- Both render identically (plain outline, no color override)
- The semantic split exists so a future style change can diverge them independently (e.g., back gets a left-arrow default, cancel stays label-only)

---

## Section 2 — Implementation Changes

### `components/ui/fdh-action-button.tsx`

Add to each map:

```ts
// VARIANT_ICON_MAP — new entries
warning: undefined,
success: undefined,
submit:  undefined,
cancel:  undefined,
back:    undefined,

// VARIANT_BUTTON_VARIANT_MAP — new entries
warning: "outline",
success: "outline",
submit:  "default",
cancel:  "outline",
back:    "outline",

// VARIANT_STYLE_MAP — new entries
warning: "border-fdh-orange text-fdh-orange hover:bg-fdh-orange/5",
success: "border-emerald-600 text-emerald-600 hover:bg-emerald-50 dark:border-emerald-400 dark:text-emerald-400 dark:hover:bg-emerald-900/20",
submit:  "bg-fdh-orange hover:bg-fdh-orange/90 text-white",
cancel:  "",
back:    "",
```

Also add `warning | success | submit | cancel | back` to the `FdhActionButtonVariant` union type.

---

## Section 3 — Migration Scope

### Rule

| Context | Before | After |
|---------|--------|-------|
| Table actions | `Button` + `ACTION_BUTTON_STYLES.*` className | `FdhActionButton variant="*"` |
| Dialog submit | `Button` + `bg-fdh-orange` className | `FdhActionButton variant="submit"` |
| Dialog cancel | `Button variant="outline"` or `AlertDialogCancel` | `AlertDialogCancel asChild` + `FdhActionButton variant="cancel"` |
| Back navigation | `Button variant="outline" asChild` + `Link` | `FdhActionButton variant="back" asChild` + `Link` |
| Header CTA links | `Button` + `bg-fdh-orange` asChild | `FdhActionButton variant="create" asChild` |
| Raw `Button` | everywhere | Only inside `FdhActionButton` itself and DataTable pagination controls |

### Files to migrate

**`ACTION_BUTTON_STYLES` imports (~19 files):**
- `(authenticated)/customer-care/faqs/new/page.tsx`
- `(authenticated)/customer-care/faqs/page.tsx`
- `(authenticated)/customer-care/faqs/[id]/page.tsx`
- `(authenticated)/customer-care/branch-locations/page.tsx`
- `(authenticated)/customer-care/branch-locations/new/page.tsx`
- `(authenticated)/customer-care/branch-locations/[id]/page.tsx`
- `(authenticated)/customer-care/terms-and-conditions/page.tsx`
- `(authenticated)/services/page.tsx`
- `mobile-banking/accounts/page.tsx`
- `mobile-banking/transactions/page.tsx`
- `mobile-banking/checkbook-requests/page.tsx`
- `mobile-banking/registration-requests/page.tsx`
- `admin-users/page.tsx`
- `system/databases/page.tsx`
- `system/forms/page.tsx`
- `system/workflows/page.tsx`
- `system/core-banking/page.tsx`
- `system/core-banking/[id]/page.tsx`
- `system/migrations/page.tsx`

**Hardcoded `bg-fdh-orange` buttons (~7 dashboard files, excluding auth pages and backups):**
- `admin-users/page.tsx`
- `administration/approval-levels/page.tsx`
- `system/third-party/page.tsx`
- `system/third-party/endpoints/page.tsx`
- `system/third-party/clients/new/page.tsx`
- `system/third-party/clients/[id]/page.tsx`
- `system/exchange-rates/client-view.tsx`

**After migration:** delete `lib/constants/button-styles.ts`.

### Out of scope

| Item | Reason |
|------|--------|
| `app/login/page.tsx`, `forgot-password/`, `(auth)/` | Auth pages outside the dashboard — not table/action UI |
| DataTable pagination `Button` controls | Structural, not semantic; internal to `DataTable` |
| `system/backups/page.tsx` domain action buttons (download, verify, restore, schedule) | Already excluded from prior consistency pass; variants need a separate decision |

---

## Usage Patterns Reference

```tsx
// Warning action (e.g. Reset Password)
<FdhActionButton variant="warning" size="sm" onClick={handleReset}>
  <Key className="size-4" />
  Reset Password
</FdhActionButton>

// Success action (e.g. Activate)
<FdhActionButton variant="success" size="sm" onClick={handleActivate}>
  <CheckCircle className="size-4" />
  Activate
</FdhActionButton>

// Dialog submit
<FdhActionButton variant="submit" type="submit" disabled={loading}>
  {loading ? "Saving..." : "Save Role"}
</FdhActionButton>

// Dialog cancel (inside AlertDialog)
<AlertDialogCancel asChild>
  <FdhActionButton variant="cancel">Cancel</FdhActionButton>
</AlertDialogCancel>

// Back navigation
<FdhActionButton variant="back" asChild>
  <Link href="/some/path">
    <ArrowLeft className="size-4" />
    Back
  </Link>
</FdhActionButton>

// Table header create link (existing pattern, unchanged)
<FdhActionButton variant="create" asChild>
  <Link href="/some/new">
    <Plus className="size-4" />
    Add User
  </Link>
</FdhActionButton>
```

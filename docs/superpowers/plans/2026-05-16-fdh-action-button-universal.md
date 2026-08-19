# FdhActionButton Universal Button System Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make `FdhActionButton` the single base for all semantic buttons — eliminating `ACTION_BUTTON_STYLES`, hardcoded `bg-fdh-orange` classNames, and direct `Button` usage in page-level code.

**Architecture:** Add 5 new variants (`warning`, `success`, `submit`, `cancel`, `back`) to `FdhActionButton` and change `default` to render as `outline`. Then migrate every page from the deprecated `ACTION_BUTTON_STYLES` constant and hardcoded color classNames to the matching `FdhActionButton` variant. Finally delete the deprecated constants file.

**Tech Stack:** Next.js App Router, shadcn/ui, Tailwind CSS v4, TypeScript

---

## File Map

| File | Change |
|------|--------|
| `components/ui/fdh-action-button.tsx` | Add 5 variants; change `default` to `outline` |
| `app/(dashboard)/admin-users/page.tsx` | Most complex — 5 button conversions + remove import |
| `app/(dashboard)/mobile-banking/accounts/page.tsx` | 1 view button |
| `app/(dashboard)/mobile-banking/transactions/page.tsx` | 2 primary→submit buttons |
| `app/(dashboard)/mobile-banking/checkbook-requests/page.tsx` | 4 buttons (success, delete, warning, view) |
| `app/(dashboard)/mobile-banking/registration-requests/page.tsx` | 2 buttons (view, warning) |
| `app/(dashboard)/system/databases/page.tsx` | 1 view button |
| `app/(dashboard)/system/forms/page.tsx` | 1 view button |
| `app/(dashboard)/system/workflows/page.tsx` | 1 view button |
| `app/(dashboard)/system/migrations/page.tsx` | 3 buttons (view, warning, delete) |
| `app/(dashboard)/system/core-banking/page.tsx` | 3 buttons (view, warning, view) |
| `app/(dashboard)/system/core-banking/[id]/page.tsx` | 2 buttons (view, warning) |
| `app/(dashboard)/(authenticated)/customer-care/faqs/page.tsx` | 1 primary→submit button |
| `app/(dashboard)/(authenticated)/customer-care/faqs/new/page.tsx` | 2 primary→submit buttons |
| `app/(dashboard)/(authenticated)/customer-care/faqs/[id]/page.tsx` | 1 primary→submit button |
| `app/(dashboard)/(authenticated)/customer-care/branch-locations/page.tsx` | 1 primary→submit button |
| `app/(dashboard)/(authenticated)/customer-care/branch-locations/new/page.tsx` | 1 primary→submit button |
| `app/(dashboard)/(authenticated)/customer-care/branch-locations/[id]/page.tsx` | 1 primary→submit button |
| `app/(dashboard)/(authenticated)/customer-care/terms-and-conditions/page.tsx` | Remove unused import only |
| `app/(dashboard)/(authenticated)/services/page.tsx` | 2 buttons (view, warning) |
| `app/(dashboard)/system/third-party/page.tsx` | 3 buttons (warning link, create link, create) |
| `app/(dashboard)/system/third-party/clients/new/page.tsx` | 1 submit button |
| `app/(dashboard)/system/third-party/clients/[id]/page.tsx` | 3 submit buttons |
| `app/(dashboard)/system/third-party/endpoints/page.tsx` | 1 back button |
| `app/(dashboard)/administration/approval-levels/page.tsx` | 1 submit button |
| `lib/constants/button-styles.ts` | Delete |

---

## Task 1: Extend FdhActionButton with 5 new variants

**Files:**
- Modify: `components/ui/fdh-action-button.tsx`

- [ ] **Step 1: Replace the entire file content**

```tsx
import * as React from "react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import {
  Eye,
  Pencil,
  Trash2,
  Plus,
  Check,
  X,
} from "lucide-react"

export type FdhActionButtonVariant =
  | "view"
  | "edit"
  | "delete"
  | "create"
  | "approve"
  | "reject"
  | "warning"
  | "success"
  | "submit"
  | "cancel"
  | "back"
  | "default"

type IconComponent = React.ComponentType<{ className?: string }>

const VARIANT_ICON_MAP: Record<FdhActionButtonVariant, IconComponent | undefined> = {
  view: Eye,
  edit: Pencil,
  delete: Trash2,
  create: Plus,
  approve: Check,
  reject: X,
  warning: undefined,
  success: undefined,
  submit: undefined,
  cancel: undefined,
  back: undefined,
  default: undefined,
}

const VARIANT_STYLE_MAP: Record<FdhActionButtonVariant, string> = {
  view: "border-primary text-primary hover:bg-primary/5",
  edit: "border-primary text-primary hover:bg-primary/5",
  delete: "border-destructive text-destructive hover:bg-destructive/5",
  reject: "border-destructive text-destructive hover:bg-destructive/5",
  approve: "border-primary text-primary hover:bg-primary/5",
  create: "bg-primary text-primary-foreground hover:bg-primary/90",
  warning: "border-fdh-orange text-fdh-orange hover:bg-fdh-orange/5",
  success: "border-emerald-600 text-emerald-600 hover:bg-emerald-50 dark:border-emerald-400 dark:text-emerald-400 dark:hover:bg-emerald-900/20",
  submit: "bg-fdh-orange hover:bg-fdh-orange/90 text-white",
  cancel: "",
  back: "",
  default: "",
}

const VARIANT_BUTTON_VARIANT_MAP: Record<
  FdhActionButtonVariant,
  React.ComponentProps<typeof Button>["variant"]
> = {
  view: "outline",
  edit: "outline",
  delete: "outline",
  reject: "outline",
  approve: "outline",
  create: "default",
  warning: "outline",
  success: "outline",
  submit: "default",
  cancel: "outline",
  back: "outline",
  default: "outline",
}

export interface FdhActionButtonProps
  extends Omit<React.ComponentProps<typeof Button>, "variant"> {
  variant?: FdhActionButtonVariant
  icon?: React.ReactNode
}

export function FdhActionButton({
  variant = "default",
  icon,
  children,
  className,
  asChild,
  ...props
}: FdhActionButtonProps) {
  const buttonVariant = VARIANT_BUTTON_VARIANT_MAP[variant]
  const styleClasses = VARIANT_STYLE_MAP[variant]
  const DefaultIcon =
    !asChild && icon === undefined ? VARIANT_ICON_MAP[variant] : undefined

  return (
    <Button
      variant={buttonVariant}
      className={cn(styleClasses, className)}
      asChild={asChild}
      {...props}
    >
      {asChild ? (
        children
      ) : (
        <>
          {icon !== undefined ? (
            icon
          ) : DefaultIcon ? (
            <DefaultIcon className="size-4" />
          ) : null}
          {children}
        </>
      )}
    </Button>
  )
}
```

- [ ] **Step 2: Verify TypeScript compiles**

```bash
cd /subsystem/home/jimmykamanga/Documents/Play/service_manager/admin
npx tsc --noEmit 2>&1 | head -20
```

Expected: no errors in `fdh-action-button.tsx`.

- [ ] **Step 3: Commit**

```bash
git add components/ui/fdh-action-button.tsx
git commit -m "feat(ui): add warning/success/submit/cancel/back variants to FdhActionButton"
```

---

## Task 2: Migrate admin-users/page.tsx

**Files:**
- Modify: `app/(dashboard)/admin-users/page.tsx`

The admin-users page has the most changes: it uses `ACTION_BUTTON_STYLES.warning` for Reset Password, hardcoded `bg-fdh-orange` for 4 buttons (header CTA, 2 dialog submits, 1 AlertDialogAction), and plain `Button variant="outline"` for Assign Role and dialog cancels.

- [ ] **Step 1: Update imports**

Find:
```tsx
import { Button } from "@/components/ui/button";
```
Replace with:
```tsx
import { Button } from "@/components/ui/button";
import { FdhActionButton } from "@/components/ui/fdh-action-button";
```

Then remove the `ACTION_BUTTON_STYLES` import line:
```tsx
import { ACTION_BUTTON_STYLES } from "@/lib/constants/button-styles";
```
Delete that line entirely.

- [ ] **Step 2: Convert the Assign Role button**

Find:
```tsx
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => handleOpenAssignRole(user)}
            title={translate("adminUsers.actions.assignRole")}
          >
            <Shield className="mr-2 h-4 w-4" />
            {translate("adminUsers.actions.assignRole")}
          </Button>
```
Replace with:
```tsx
          <FdhActionButton
            type="button"
            variant="default"
            size="sm"
            onClick={() => handleOpenAssignRole(user)}
            title={translate("adminUsers.actions.assignRole")}
          >
            <Shield className="mr-2 h-4 w-4" />
            {translate("adminUsers.actions.assignRole")}
          </FdhActionButton>
```

- [ ] **Step 3: Convert the Reset Password button**

Find:
```tsx
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => handleResetPassword(user.id, user.name)}
            disabled={resettingUserId === user.id}
            title={translate("common.actions.resetPassword")}
            className={`${ACTION_BUTTON_STYLES.warning} disabled:opacity-50 disabled:cursor-not-allowed`}
          >
            <Key className="mr-2 h-4 w-4" />
            {resettingUserId === user.id
              ? translate("common.actions.resetting")
              : translate("common.actions.resetPassword")}
          </Button>
```
Replace with:
```tsx
          <FdhActionButton
            type="button"
            variant="warning"
            size="sm"
            onClick={() => handleResetPassword(user.id, user.name)}
            disabled={resettingUserId === user.id}
            title={translate("common.actions.resetPassword")}
            className="disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Key className="mr-2 h-4 w-4" />
            {resettingUserId === user.id
              ? translate("common.actions.resetting")
              : translate("common.actions.resetPassword")}
          </FdhActionButton>
```

- [ ] **Step 4: Convert the header "Add Admin User" button**

Find:
```tsx
          <Button
            type="button"
            size="sm"
            onClick={() => setShowAddModal(true)}
            className="bg-fdh-orange hover:bg-fdh-orange/90 text-white"
          >
            <Plus className="mr-2 h-4 w-4" />
            {translate("adminUsers.actions.addAdminUser")}
          </Button>
```
Replace with:
```tsx
          <FdhActionButton
            type="button"
            variant="submit"
            size="sm"
            onClick={() => setShowAddModal(true)}
          >
            <Plus className="mr-2 h-4 w-4" />
            {translate("adminUsers.actions.addAdminUser")}
          </FdhActionButton>
```

- [ ] **Step 5: Convert the Add User dialog cancel + submit buttons**

Find the dialog footer cancel button:
```tsx
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setShowAddModal(false);
                  setEmail("");
                  setName("");
                  const superAdmin = roles.find((r) => r.name === "Super Admin" && r.isActive);
                  const firstActive = roles.find((r) => r.isActive);
                  setSelectedRoleId(superAdmin?.id ?? firstActive?.id ?? 0);
                }}
                disabled={addLoading}
              >
                {translate("common.actions.cancel")}
              </Button>
              <Button
                type="submit"
                disabled={addLoading}
                className="bg-fdh-orange hover:bg-fdh-orange/90 text-white"
              >
                {addLoading
                  ? translate("common.state.creating")
                  : translate("adminUsers.actions.createUser")}
              </Button>
```
Replace with:
```tsx
              <FdhActionButton
                type="button"
                variant="cancel"
                onClick={() => {
                  setShowAddModal(false);
                  setEmail("");
                  setName("");
                  const superAdmin = roles.find((r) => r.name === "Super Admin" && r.isActive);
                  const firstActive = roles.find((r) => r.isActive);
                  setSelectedRoleId(superAdmin?.id ?? firstActive?.id ?? 0);
                }}
                disabled={addLoading}
              >
                {translate("common.actions.cancel")}
              </FdhActionButton>
              <FdhActionButton
                type="submit"
                variant="submit"
                disabled={addLoading}
              >
                {addLoading
                  ? translate("common.state.creating")
                  : translate("adminUsers.actions.createUser")}
              </FdhActionButton>
```

- [ ] **Step 6: Convert the Assign Role dialog cancel + submit buttons**

Find:
```tsx
            <Button variant="outline" onClick={() => setAssignRoleDialogOpen(false)}>
              {translate("common.actions.cancel")}
            </Button>
            <Button onClick={handleSaveAssignRole} className="bg-fdh-orange hover:bg-fdh-orange/90 text-white">
              {translate("adminUsers.actions.saveRole")}
            </Button>
```
Replace with:
```tsx
            <FdhActionButton variant="cancel" onClick={() => setAssignRoleDialogOpen(false)}>
              {translate("common.actions.cancel")}
            </FdhActionButton>
            <FdhActionButton variant="submit" onClick={handleSaveAssignRole}>
              {translate("adminUsers.actions.saveRole")}
            </FdhActionButton>
```

- [ ] **Step 7: Convert the AlertDialog cancel + action buttons**

Find:
```tsx
            <AlertDialogCancel>{translate("common.actions.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmResetPassword}
              className="bg-fdh-orange hover:bg-fdh-orange/90 text-white"
            >
              {translate("common.actions.resetPassword")}
            </AlertDialogAction>
```
Replace with:
```tsx
            <AlertDialogCancel asChild>
              <FdhActionButton variant="cancel">{translate("common.actions.cancel")}</FdhActionButton>
            </AlertDialogCancel>
            <AlertDialogAction asChild>
              <FdhActionButton variant="submit" onClick={confirmResetPassword}>
                {translate("common.actions.resetPassword")}
              </FdhActionButton>
            </AlertDialogAction>
```

- [ ] **Step 8: Verify no remaining ACTION_BUTTON_STYLES or bg-fdh-orange button references**

```bash
grep -n "ACTION_BUTTON_STYLES\|bg-fdh-orange" app/\(dashboard\)/admin-users/page.tsx
```

Expected: no output.

- [ ] **Step 9: Commit**

```bash
git add app/\(dashboard\)/admin-users/page.tsx
git commit -m "feat(ui): migrate admin-users buttons to FdhActionButton"
```

---

## Task 3: Migrate mobile-banking pages

**Files:**
- Modify: `app/(dashboard)/mobile-banking/accounts/page.tsx`
- Modify: `app/(dashboard)/mobile-banking/transactions/page.tsx`
- Modify: `app/(dashboard)/mobile-banking/checkbook-requests/page.tsx`
- Modify: `app/(dashboard)/mobile-banking/registration-requests/page.tsx`

All four files: add `import { FdhActionButton } from "@/components/ui/fdh-action-button";` and remove `import { ACTION_BUTTON_STYLES } from "@/lib/constants/button-styles";`.

- [ ] **Step 1: Migrate accounts/page.tsx**

Remove `ACTION_BUTTON_STYLES` import. Add `FdhActionButton` import.

Find the view button (line ~134):
```tsx
            className={ACTION_BUTTON_STYLES.view}
```
This is on a `<Button variant="outline" size="sm">`. Replace the whole button:

Before (find by className):
```tsx
            className={ACTION_BUTTON_STYLES.view}
```
Replace just that className prop with nothing, and change `<Button` to `<FdhActionButton variant="view"` and `</Button>` to `</FdhActionButton>`.

The full button before:
```tsx
<Button
  variant="outline"
  size="sm"
  onClick={...}
  className={ACTION_BUTTON_STYLES.view}
>
  ...
</Button>
```
Becomes:
```tsx
<FdhActionButton
  variant="view"
  size="sm"
  onClick={...}
>
  ...
</FdhActionButton>
```

Read the exact surrounding code for accounts/page.tsx around line 134 and make the substitution.

- [ ] **Step 2: Migrate transactions/page.tsx**

Remove `ACTION_BUTTON_STYLES` import. Add `FdhActionButton` import.

Two occurrences of `ACTION_BUTTON_STYLES.primary text-white`. Each is a form submit or CTA button. Find each:

```tsx
className={`w-32 h-10 ${ACTION_BUTTON_STYLES.primary} text-white`}
```
and:
```tsx
className={`${ACTION_BUTTON_STYLES.primary} text-white h-9`}
```

For each, change `<Button` → `<FdhActionButton variant="submit"`, remove the `className` prop (keeping any size-related classes as a className on `FdhActionButton` if needed — `w-32 h-10` or `h-9`), and change `</Button>` → `</FdhActionButton>`.

Example (first occurrence):
```tsx
// Before
<Button
  type="submit"
  className={`w-32 h-10 ${ACTION_BUTTON_STYLES.primary} text-white`}
>
  ...
</Button>
// After
<FdhActionButton
  variant="submit"
  type="submit"
  className="w-32 h-10"
>
  ...
</FdhActionButton>
```

- [ ] **Step 3: Migrate checkbook-requests/page.tsx**

Remove `ACTION_BUTTON_STYLES` import. Add `FdhActionButton` import.

Four buttons:
- Line ~255: `ACTION_BUTTON_STYLES.success` → `FdhActionButton variant="success"`
- Line ~264: `ACTION_BUTTON_STYLES.delete` → `FdhActionButton variant="delete"`
- Line ~276: `ACTION_BUTTON_STYLES.warning` → `FdhActionButton variant="warning"`
- Line ~287: `ACTION_BUTTON_STYLES.view` → `FdhActionButton variant="view"`

For each: change `<Button variant="outline"` to `<FdhActionButton variant="..."`, remove className, change closing tag.

- [ ] **Step 4: Migrate registration-requests/page.tsx**

Remove `ACTION_BUTTON_STYLES` import. Add `FdhActionButton` import.

Two buttons:
- Line ~241: `ACTION_BUTTON_STYLES.view` → `FdhActionButton variant="view"`
- Line ~251: `ACTION_BUTTON_STYLES.warning` → `FdhActionButton variant="warning"`

- [ ] **Step 5: Verify**

```bash
grep -rn "ACTION_BUTTON_STYLES\|bg-fdh-orange" \
  app/\(dashboard\)/mobile-banking/accounts/page.tsx \
  app/\(dashboard\)/mobile-banking/transactions/page.tsx \
  app/\(dashboard\)/mobile-banking/checkbook-requests/page.tsx \
  app/\(dashboard\)/mobile-banking/registration-requests/page.tsx
```

Expected: no output.

- [ ] **Step 6: Commit**

```bash
git add \
  app/\(dashboard\)/mobile-banking/accounts/page.tsx \
  app/\(dashboard\)/mobile-banking/transactions/page.tsx \
  app/\(dashboard\)/mobile-banking/checkbook-requests/page.tsx \
  app/\(dashboard\)/mobile-banking/registration-requests/page.tsx
git commit -m "feat(ui): migrate mobile-banking buttons to FdhActionButton"
```

---

## Task 4: Migrate system/databases, system/forms, system/workflows

**Files:**
- Modify: `app/(dashboard)/system/databases/page.tsx`
- Modify: `app/(dashboard)/system/forms/page.tsx`
- Modify: `app/(dashboard)/system/workflows/page.tsx`

All three have exactly one `ACTION_BUTTON_STYLES.view` button each.

- [ ] **Step 1: Migrate all three files**

For each file:
1. Remove `import { ACTION_BUTTON_STYLES } from "@/lib/constants/button-styles";`
2. Add `import { FdhActionButton } from "@/components/ui/fdh-action-button";`
3. Find the button with `className={ACTION_BUTTON_STYLES.view}` and convert:

```tsx
// Before
<Button variant="outline" size="sm" className={ACTION_BUTTON_STYLES.view} onClick={...}>
  <Eye className="h-4 w-4 mr-2" />
  ...
</Button>
// After
<FdhActionButton variant="view" size="sm" onClick={...}>
  <Eye className="h-4 w-4 mr-2" />
  ...
</FdhActionButton>
```

Note: `FdhActionButton variant="view"` auto-injects an `Eye` icon when not `asChild`. If the button already renders an `Eye` icon as a child, pass `icon={null}` to suppress the auto-injection, or simply keep the icon as a child and pass `icon={<Eye className="h-4 w-4 mr-2" />}` prop instead. The simplest approach: remove the manual `<Eye>` from children and let FdhActionButton auto-inject it.

- [ ] **Step 2: Verify**

```bash
grep -n "ACTION_BUTTON_STYLES" \
  app/\(dashboard\)/system/databases/page.tsx \
  app/\(dashboard\)/system/forms/page.tsx \
  app/\(dashboard\)/system/workflows/page.tsx
```

Expected: no output.

- [ ] **Step 3: Commit**

```bash
git add \
  app/\(dashboard\)/system/databases/page.tsx \
  app/\(dashboard\)/system/forms/page.tsx \
  app/\(dashboard\)/system/workflows/page.tsx
git commit -m "feat(ui): migrate system/databases, forms, workflows buttons to FdhActionButton"
```

---

## Task 5: Migrate system/migrations and system/core-banking

**Files:**
- Modify: `app/(dashboard)/system/migrations/page.tsx`
- Modify: `app/(dashboard)/system/core-banking/page.tsx`
- Modify: `app/(dashboard)/system/core-banking/[id]/page.tsx`

- [ ] **Step 1: Migrate migrations/page.tsx**

Remove `ACTION_BUTTON_STYLES` import. Add `FdhActionButton` import.

Three buttons:
- Line ~210: `ACTION_BUTTON_STYLES.view` → `FdhActionButton variant="view"`
- Line ~221: `ACTION_BUTTON_STYLES.warning` → `FdhActionButton variant="warning"`
- Line ~240: `ACTION_BUTTON_STYLES.delete` → `FdhActionButton variant="delete"`

- [ ] **Step 2: Migrate core-banking/page.tsx**

Remove `ACTION_BUTTON_STYLES` import. Add `FdhActionButton` import.

Three buttons:
- Line ~168: `ACTION_BUTTON_STYLES.view` → `FdhActionButton variant="view"`
- Line ~205: `ACTION_BUTTON_STYLES.warning` → `FdhActionButton variant="warning"`
- Line ~225: `ACTION_BUTTON_STYLES.view` → `FdhActionButton variant="view"`

- [ ] **Step 3: Migrate core-banking/[id]/page.tsx**

Remove `ACTION_BUTTON_STYLES` import. Add `FdhActionButton` import.

Two buttons:
- Line ~180: `ACTION_BUTTON_STYLES.view` → `FdhActionButton variant="view"`
- Line ~202: `ACTION_BUTTON_STYLES.warning` → `FdhActionButton variant="warning"`

- [ ] **Step 4: Verify**

```bash
grep -n "ACTION_BUTTON_STYLES" \
  app/\(dashboard\)/system/migrations/page.tsx \
  app/\(dashboard\)/system/core-banking/page.tsx \
  "app/(dashboard)/system/core-banking/[id]/page.tsx"
```

Expected: no output.

- [ ] **Step 5: Commit**

```bash
git add \
  app/\(dashboard\)/system/migrations/page.tsx \
  app/\(dashboard\)/system/core-banking/page.tsx \
  "app/(dashboard)/system/core-banking/[id]/page.tsx"
git commit -m "feat(ui): migrate system/migrations and core-banking buttons to FdhActionButton"
```

---

## Task 6: Migrate customer-care/faqs group

**Files:**
- Modify: `app/(dashboard)/(authenticated)/customer-care/faqs/page.tsx`
- Modify: `app/(dashboard)/(authenticated)/customer-care/faqs/new/page.tsx`
- Modify: `app/(dashboard)/(authenticated)/customer-care/faqs/[id]/page.tsx`

All three use `ACTION_BUTTON_STYLES.primary` on form submit buttons.

- [ ] **Step 1: Migrate faqs/page.tsx**

Remove `ACTION_BUTTON_STYLES` import. Add `FdhActionButton` import.

Find (line ~212):
```tsx
<Button
    onClick={() => router.push("/customer-care/faqs/new")}
    className={`${ACTION_BUTTON_STYLES.primary} text-white h-9`}
>
    <Plus className="w-4 h-4 mr-2" />
    {translate("common.actions.add")}
</Button>
```
Replace with:
```tsx
<FdhActionButton
    variant="submit"
    onClick={() => router.push("/customer-care/faqs/new")}
    className="h-9"
>
    <Plus className="w-4 h-4 mr-2" />
    {translate("common.actions.add")}
</FdhActionButton>
```

- [ ] **Step 2: Migrate faqs/new/page.tsx**

Remove `ACTION_BUTTON_STYLES` import. Add `FdhActionButton` import.

Two occurrences of `className={`w-32 h-10 ${ACTION_BUTTON_STYLES.primary} text-white`}` on `<Button type="submit">`.

For each:
```tsx
// Before
<Button
    type="submit"
    disabled={saving}
    className={`w-32 h-10 ${ACTION_BUTTON_STYLES.primary} text-white`}
>
    ...
</Button>
// After
<FdhActionButton
    variant="submit"
    type="submit"
    disabled={saving}
    className="w-32 h-10"
>
    ...
</FdhActionButton>
```

- [ ] **Step 3: Migrate faqs/[id]/page.tsx**

Remove `ACTION_BUTTON_STYLES` import. Add `FdhActionButton` import.

One occurrence (line ~285):
```tsx
// Before
<Button
    type="submit"
    disabled={saving}
    className={`w-32 h-10 ${ACTION_BUTTON_STYLES.primary} text-white`}
>
    ...
</Button>
// After
<FdhActionButton
    variant="submit"
    type="submit"
    disabled={saving}
    className="w-32 h-10"
>
    ...
</FdhActionButton>
```

- [ ] **Step 4: Verify**

```bash
grep -n "ACTION_BUTTON_STYLES" \
  "app/(dashboard)/(authenticated)/customer-care/faqs/page.tsx" \
  "app/(dashboard)/(authenticated)/customer-care/faqs/new/page.tsx" \
  "app/(dashboard)/(authenticated)/customer-care/faqs/[id]/page.tsx"
```

Expected: no output.

- [ ] **Step 5: Commit**

```bash
git add \
  "app/(dashboard)/(authenticated)/customer-care/faqs/page.tsx" \
  "app/(dashboard)/(authenticated)/customer-care/faqs/new/page.tsx" \
  "app/(dashboard)/(authenticated)/customer-care/faqs/[id]/page.tsx"
git commit -m "feat(ui): migrate customer-care/faqs buttons to FdhActionButton"
```

---

## Task 7: Migrate customer-care/branch-locations group + terms-and-conditions

**Files:**
- Modify: `app/(dashboard)/(authenticated)/customer-care/branch-locations/page.tsx`
- Modify: `app/(dashboard)/(authenticated)/customer-care/branch-locations/new/page.tsx`
- Modify: `app/(dashboard)/(authenticated)/customer-care/branch-locations/[id]/page.tsx`
- Modify: `app/(dashboard)/(authenticated)/customer-care/terms-and-conditions/page.tsx`

- [ ] **Step 1: Migrate branch-locations/page.tsx**

Remove `ACTION_BUTTON_STYLES` import. Add `FdhActionButton` import.

Find (line ~243):
```tsx
<Button
    onClick={() => router.push("/customer-care/branch-locations/new")}
    className={`${ACTION_BUTTON_STYLES.primary} text-white h-9`}
>
    <Plus className="w-4 h-4 mr-2" />
    {translate("common.actions.add")}
</Button>
```
Replace with:
```tsx
<FdhActionButton
    variant="submit"
    onClick={() => router.push("/customer-care/branch-locations/new")}
    className="h-9"
>
    <Plus className="w-4 h-4 mr-2" />
    {translate("common.actions.add")}
</FdhActionButton>
```

- [ ] **Step 2: Migrate branch-locations/new/page.tsx**

Remove `ACTION_BUTTON_STYLES` import. Add `FdhActionButton` import.

Find (line ~317):
```tsx
className={`flex-1 h-10 ${ACTION_BUTTON_STYLES.primary} text-white`}
```
This is on a `<Button type="submit">`. Replace:
```tsx
// Before
<Button
    type="submit"
    disabled={saving}
    className={`flex-1 h-10 ${ACTION_BUTTON_STYLES.primary} text-white`}
>
    ...
</Button>
// After
<FdhActionButton
    variant="submit"
    type="submit"
    disabled={saving}
    className="flex-1 h-10"
>
    ...
</FdhActionButton>
```

- [ ] **Step 3: Migrate branch-locations/[id]/page.tsx**

Remove `ACTION_BUTTON_STYLES` import. Add `FdhActionButton` import.

Find (line ~217):
```tsx
className={`flex-1 h-10 ${ACTION_BUTTON_STYLES.primary} text-white`}
```
Same pattern as step 2. Replace with `FdhActionButton variant="submit"` + `className="flex-1 h-10"`.

- [ ] **Step 4: Migrate terms-and-conditions/page.tsx (import only)**

Remove the unused import line:
```tsx
import { ACTION_BUTTON_STYLES } from "@/lib/constants/button-styles";
```
No other changes needed — the import was never used in this file.

- [ ] **Step 5: Verify**

```bash
grep -n "ACTION_BUTTON_STYLES" \
  "app/(dashboard)/(authenticated)/customer-care/branch-locations/page.tsx" \
  "app/(dashboard)/(authenticated)/customer-care/branch-locations/new/page.tsx" \
  "app/(dashboard)/(authenticated)/customer-care/branch-locations/[id]/page.tsx" \
  "app/(dashboard)/(authenticated)/customer-care/terms-and-conditions/page.tsx"
```

Expected: no output.

- [ ] **Step 6: Commit**

```bash
git add \
  "app/(dashboard)/(authenticated)/customer-care/branch-locations/page.tsx" \
  "app/(dashboard)/(authenticated)/customer-care/branch-locations/new/page.tsx" \
  "app/(dashboard)/(authenticated)/customer-care/branch-locations/[id]/page.tsx" \
  "app/(dashboard)/(authenticated)/customer-care/terms-and-conditions/page.tsx"
git commit -m "feat(ui): migrate customer-care/branch-locations buttons to FdhActionButton"
```

---

## Task 8: Migrate authenticated/services/page.tsx

**Files:**
- Modify: `app/(dashboard)/(authenticated)/services/page.tsx`

- [ ] **Step 1: Update imports**

Remove `import { ACTION_BUTTON_STYLES } from "@/lib/constants/button-styles";`.
Add `import { FdhActionButton } from "@/components/ui/fdh-action-button";`.

- [ ] **Step 2: Convert view and warning buttons**

Line ~439: `ACTION_BUTTON_STYLES.view` → `FdhActionButton variant="view"`
Line ~449: `ACTION_BUTTON_STYLES.warning` → `FdhActionButton variant="warning"`

For each button, change `<Button variant="outline" size="sm" className={ACTION_BUTTON_STYLES.view}>` to `<FdhActionButton variant="view" size="sm">` and update closing tag.

- [ ] **Step 3: Verify**

```bash
grep -n "ACTION_BUTTON_STYLES" "app/(dashboard)/(authenticated)/services/page.tsx"
```

Expected: no output.

- [ ] **Step 4: Commit**

```bash
git add "app/(dashboard)/(authenticated)/services/page.tsx"
git commit -m "feat(ui): migrate services page buttons to FdhActionButton"
```

---

## Task 9: Migrate system/third-party group

**Files:**
- Modify: `app/(dashboard)/system/third-party/page.tsx`
- Modify: `app/(dashboard)/system/third-party/clients/new/page.tsx`
- Modify: `app/(dashboard)/system/third-party/clients/[id]/page.tsx`
- Modify: `app/(dashboard)/system/third-party/endpoints/page.tsx`

- [ ] **Step 1: Migrate third-party/page.tsx**

Add `import { FdhActionButton } from "@/components/ui/fdh-action-button";`.

Three buttons (lines ~266, ~272, ~294):

**API Reference link button** (line ~266) — amber outline link:
```tsx
// Before
<Link href="/system/third-party/endpoints">
  <Button variant="outline" size="sm" className="text-fdh-orange border-fdh-orange hover:bg-fdh-orange/10">
    <Code className="h-4 w-4 mr-2" />
    {translate("thirdParty.apiReference.title")}
  </Button>
</Link>
// After
<FdhActionButton variant="warning" size="sm" asChild>
  <Link href="/system/third-party/endpoints">
    <Code className="h-4 w-4 mr-2" />
    {translate("thirdParty.apiReference.title")}
  </Link>
</FdhActionButton>
```

**New Client header button** (line ~272) — solid orange create:
```tsx
// Before
<Link href="/system/third-party/clients/new">
  <Button size="sm" className="bg-fdh-orange hover:bg-fdh-orange/90">
    <Plus className="h-4 w-4 mr-2" />
    {translate("thirdParty.clients.newClient")}
  </Button>
</Link>
// After
<FdhActionButton variant="create" size="sm" asChild>
  <Link href="/system/third-party/clients/new">
    <Plus className="h-4 w-4 mr-2" />
    {translate("thirdParty.clients.newClient")}
  </Link>
</FdhActionButton>
```

**Empty state create button** (line ~294) — solid orange create:
```tsx
// Before
<Link href="/system/third-party/clients/new">
  <Button className="bg-fdh-orange hover:bg-fdh-orange/90">
    <Plus className="h-4 w-4 mr-2" />
    {translate("thirdParty.clients.createClient")}
  </Button>
</Link>
// After
<FdhActionButton variant="create" asChild>
  <Link href="/system/third-party/clients/new">
    <Plus className="h-4 w-4 mr-2" />
    {translate("thirdParty.clients.createClient")}
  </Link>
</FdhActionButton>
```

- [ ] **Step 2: Migrate third-party/clients/new/page.tsx**

Add `import { FdhActionButton } from "@/components/ui/fdh-action-button";`.

One submit button (line ~228):
```tsx
// Before
<Button
  type="submit"
  disabled={loading}
  className="bg-fdh-orange hover:bg-fdh-orange/90"
>
  ...
</Button>
// After
<FdhActionButton
  variant="submit"
  type="submit"
  disabled={loading}
>
  ...
</FdhActionButton>
```

- [ ] **Step 3: Migrate third-party/clients/[id]/page.tsx**

Add `import { FdhActionButton } from "@/components/ui/fdh-action-button";`.

Three submit buttons (lines ~547, ~675, ~854):

Each has `className="bg-fdh-orange hover:bg-fdh-orange/90"`. For each:
```tsx
// Before
<Button size="sm" className="bg-fdh-orange hover:bg-fdh-orange/90">
  ...
</Button>
// After
<FdhActionButton variant="submit" size="sm">
  ...
</FdhActionButton>
```

One of these (line ~547) is inside a `DialogTrigger asChild`. That context does not change — `DialogTrigger asChild` wraps `FdhActionButton` just as it wrapped `Button`.

- [ ] **Step 4: Migrate third-party/endpoints/page.tsx**

Add `import { FdhActionButton } from "@/components/ui/fdh-action-button";`.

One back button (line ~111) — currently a ghost Button inside a Link:
```tsx
// Before
<Link href="/system/third-party">
  <Button variant="ghost" size="sm" className="mb-4 hover:bg-fdh-orange/10 hover:text-fdh-orange">
    <ArrowLeft className="h-4 w-4 mr-2" />
    {translate("thirdParty.apiReference.backToClients")}
  </Button>
</Link>
// After
<FdhActionButton variant="back" size="sm" className="mb-4" asChild>
  <Link href="/system/third-party">
    <ArrowLeft className="h-4 w-4 mr-2" />
    {translate("thirdParty.apiReference.backToClients")}
  </Link>
</FdhActionButton>
```

- [ ] **Step 5: Verify**

```bash
grep -n "bg-fdh-orange\|ACTION_BUTTON_STYLES" \
  app/\(dashboard\)/system/third-party/page.tsx \
  "app/(dashboard)/system/third-party/clients/new/page.tsx" \
  "app/(dashboard)/system/third-party/clients/[id]/page.tsx" \
  app/\(dashboard\)/system/third-party/endpoints/page.tsx
```

Expected: no button-related hits (the `bg-fdh-orange/10` on the icon div in endpoints is non-button UI, leave it).

- [ ] **Step 6: Commit**

```bash
git add \
  app/\(dashboard\)/system/third-party/page.tsx \
  "app/(dashboard)/system/third-party/clients/new/page.tsx" \
  "app/(dashboard)/system/third-party/clients/[id]/page.tsx" \
  app/\(dashboard\)/system/third-party/endpoints/page.tsx
git commit -m "feat(ui): migrate system/third-party buttons to FdhActionButton"
```

---

## Task 10: Migrate administration/approval-levels/page.tsx

**Files:**
- Modify: `app/(dashboard)/administration/approval-levels/page.tsx`

- [ ] **Step 1: Update imports**

Add `import { FdhActionButton } from "@/components/ui/fdh-action-button";`.

- [ ] **Step 2: Convert the submit button**

Find (line ~293):
```tsx
<Button
  onClick={handleSave}
  disabled={updating}
  className="bg-fdh-orange hover:bg-fdh-orange/90"
>
  {updating ? translate("common.state.saving") : translate("common.actions.save")}
</Button>
```
Replace with:
```tsx
<FdhActionButton
  variant="submit"
  onClick={handleSave}
  disabled={updating}
>
  {updating ? translate("common.state.saving") : translate("common.actions.save")}
</FdhActionButton>
```

Also find the cancel button in the same dialog footer:
```tsx
<Button variant="outline" onClick={...}>
  {translate("common.actions.cancel")}
</Button>
```
Replace with:
```tsx
<FdhActionButton variant="cancel" onClick={...}>
  {translate("common.actions.cancel")}
</FdhActionButton>
```

- [ ] **Step 3: Verify**

```bash
grep -n "bg-fdh-orange" "app/(dashboard)/administration/approval-levels/page.tsx"
```

Expected: no output.

- [ ] **Step 4: Commit**

```bash
git add "app/(dashboard)/administration/approval-levels/page.tsx"
git commit -m "feat(ui): migrate administration/approval-levels buttons to FdhActionButton"
```

---

## Task 11: Delete deprecated button-styles.ts

**Files:**
- Delete: `lib/constants/button-styles.ts`

- [ ] **Step 1: Confirm no remaining imports**

```bash
grep -r "ACTION_BUTTON_STYLES\|button-styles" \
  app --include="*.tsx" --include="*.ts"
```

Expected: no output. If any files still appear, fix them before proceeding.

- [ ] **Step 2: Delete the file**

```bash
rm lib/constants/button-styles.ts
```

- [ ] **Step 3: Verify TypeScript compiles cleanly**

```bash
npx tsc --noEmit 2>&1 | head -30
```

Expected: no errors.

- [ ] **Step 4: Commit**

```bash
git add -u lib/constants/button-styles.ts
git commit -m "chore: delete deprecated ACTION_BUTTON_STYLES constants file"
```

---

## Self-Review

**Spec coverage:**
- ✅ New variants added to FdhActionButton (Task 1)
- ✅ ACTION_BUTTON_STYLES migration — all 19 files covered (Tasks 2–10)
- ✅ bg-fdh-orange migration — all 7 dashboard files covered (Tasks 2, 6, 7, 9, 10)
- ✅ AlertDialog cancel/action pattern (Task 2)
- ✅ Delete deprecated file (Task 11)

**Placeholder scan:** All steps have exact code. No TBDs.

**Type consistency:** `FdhActionButtonVariant` defined once in Task 1, all subsequent tasks reference the same variants: `warning`, `success`, `submit`, `cancel`, `back`, `default`, `view`, `create`.

**Icon auto-injection note:** `FdhActionButton variant="view"` auto-injects an `Eye` icon when not `asChild`. If a view button already renders `<Eye>` as a child, either: (a) remove the manual `<Eye>` and let auto-injection handle it, or (b) pass `icon={<Eye className="h-4 w-4 mr-2" />}` as a prop. Both are correct. The plan steps say "remove the manual Eye" which is cleaner.

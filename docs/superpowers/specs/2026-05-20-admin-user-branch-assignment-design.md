# Admin User Branch Assignment — Design Spec

**Date:** 2026-05-20  
**Status:** Approved

## Overview

Allow AdminWebUsers to be assigned to one or more BranchLocations. The relationship is many-to-many: one admin can belong to many branches, one branch can have many admins. Assignment is managed from both sides, but removal is user-side only.

## Scope

This spec covers only the assignment mechanics — the data model, API, and UI to create and remove branch-user links. Branch-based access control and operational filtering are out of scope and will be addressed in a future spec.

---

## 1. Data Model

Add an implicit many-to-many relation between `AdminWebUser` and `BranchLocation` via Prisma's relation syntax.

**`prisma/schema/active/models/AdminWebUser.prisma`** — add field:
```prisma
branches BranchLocation[] @relation("AdminBranches")
```

**`prisma/schema/active/models/BranchLocation.prisma`** — add field:
```prisma
admins AdminWebUser[] @relation("AdminBranches")
```

Prisma generates the join table `_AdminBranches` automatically. No extra fields are required on the join. Migration: `prisma migrate dev`.

---

## 2. GraphQL API

### Type Extensions

**`lib/graphql/schema/typeDefs/support.ts`** — extend `BranchLocation`:
```graphql
admins: [AdminWebUser!]!
```

**`lib/graphql/schema/typeDefs/admin.ts`** (or wherever `AdminWebUser` is defined) — extend:
```graphql
branches: [BranchLocation!]!
```

### Mutations

Add to `lib/graphql/schema/typeDefs/`:
```graphql
setAdminUserBranches(userId: ID!, branchIds: [ID!]!): AdminWebUser!
addUserToBranch(branchId: ID!, userId: ID!): BranchLocation!
```

**`setAdminUserBranches`** — replaces all branch assignments for a given admin user. Called from the admin user side. Passing an empty `branchIds` array removes all assignments.

**`addUserToBranch`** — adds a single admin user to a branch. Idempotent (no error if already assigned). Called from the branch side. No removal counterpart on this side.

Both mutations require `system_config:update` permission, consistent with existing branch resolver guards.

### Resolver Implementation

Add to `lib/graphql/schema/resolvers/branchLocation.ts` (or a new `adminBranch.ts` resolver file):

- `setAdminUserBranches`: Use `prisma.adminWebUser.update` with `branches: { set: branchIds.map(id => ({ id })) }`.
- `addUserToBranch`: Use `prisma.branchLocation.update` with `admins: { connect: { id: userId } }`.
- Resolvers for `AdminWebUser.branches` and `BranchLocation.admins`: eager-load via Prisma `include` or resolve lazily.

---

## 3. UI

### Admin Users Page (`app/(dashboard)/admin-users/page.tsx`)

Add a third action button **"Assign Branches"** in each row's `ApprovalGuardedActions` block, alongside the existing "Assign Role" and "Reset Password" buttons.

Opens a dialog:
- Displays current branch assignments as removable badges.
- Provides a dropdown/combobox of active branches (`activeBranchLocations` query) to add more.
- On save, calls `setAdminUserBranches` with the complete updated branch ID list.
- On success, refetches the users list.

Query change: add `branches { id name }` to `ADMIN_WEB_USERS_QUERY`.

### Branch Location Edit Page (`app/(dashboard)/(authenticated)/customer-care/branch-locations/[id]/page.tsx`)

Add an **"Assigned Admins"** card below the existing edit form:
- Lists currently assigned admin users (name + email).
- An **"Add User"** button opens a dialog with a searchable list of admin users (from `adminWebUsers` query, filtered to active).
- Selecting a user and confirming calls `addUserToBranch(branchId, userId)`.
- No remove action on this side — removal is managed from the admin user detail.

Query change: add `admins { id name email }` to the single-branch query used on this page.

---

## 4. Error Handling

- `setAdminUserBranches`: If any `branchId` does not exist, Prisma throws — surface as a GraphQL user error.
- `addUserToBranch`: If `userId` or `branchId` does not exist, surface as a GraphQL user error.
- Both mutations: standard permission check via `requireAdminPermission`.

---

## 5. Out of Scope

- Branch-based access control (restricting what data an admin can see based on branch).
- Operational filtering by branch across other pages.
- MobileUser branch assignment.
- Audit logging for branch assignments (can be added as a follow-up following the existing audit pattern).

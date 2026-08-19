# Admin User Branch Assignment Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Allow AdminWebUsers to be assigned to one or more BranchLocations via a many-to-many relation, managed from both the admin users page (full replace) and the branch location edit page (add only).

**Architecture:** Prisma implicit many-to-many join table between `AdminWebUser` and `BranchLocation`. Two new GraphQL mutations: `setAdminUserBranches` (replaces all assignments for a user) in the adminWebUser resolver, and `addUserToBranch` (connects a single user to a branch) in the branchLocation resolver. Both field resolvers are lazy-loaded. Two UI touch points: an "Assign Branches" dialog on the admin users page, and an "Assigned Admins" card on the branch location edit page.

**Tech Stack:** Prisma (PostgreSQL), GraphQL (Apollo Server), Next.js App Router, Apollo Client, React, shadcn/ui, Vitest

---

## File Map

| File | Change |
|------|--------|
| `prisma/schema/active/models/AdminWebUser.prisma` | Add `branches` relation field |
| `prisma/schema/active/models/BranchLocation.prisma` | Add `admins` relation field |
| `lib/graphql/schema/typeDefs/admin.ts` | Add `branches` to `AdminWebUser` type; add `setAdminUserBranches` mutation |
| `lib/graphql/schema/typeDefs/support.ts` | Add `admins` to `BranchLocation` type; add `addUserToBranch` mutation |
| `lib/graphql/schema/resolvers/adminWebUser.ts` | Add `setAdminUserBranches` mutation + `AdminWebUser.branches` field resolver |
| `lib/graphql/schema/resolvers/branchLocation.ts` | Add `addUserToBranch` mutation + `BranchLocation.admins` field resolver |
| `lib/graphql/schema/resolvers/index.ts` | Spread new field resolvers into `AdminWebUser` and new `BranchLocation` keys |
| `__tests__/lib/graphql/resolvers/branchAssignment.test.ts` | New: unit tests for both mutations |
| `app/(dashboard)/admin-users/page.tsx` | Add branches to query, "Assign Branches" button + dialog |
| `app/(dashboard)/(authenticated)/customer-care/branch-locations/[id]/page.tsx` | Add admins to query, "Assigned Admins" card + "Add User" dialog |

---

## Task 1: Prisma Schema — Many-to-Many Relation

**Files:**
- Modify: `prisma/schema/active/models/AdminWebUser.prisma`
- Modify: `prisma/schema/active/models/BranchLocation.prisma`

- [ ] **Step 1: Add `branches` field to AdminWebUser model**

In `prisma/schema/active/models/AdminWebUser.prisma`, add the relation field at the end of the model body, before the closing `}`:

```prisma
  branches BranchLocation[] @relation("AdminBranches")
```

Full file after change:
```prisma
model AdminWebUser {
  id           Int      @id @default(autoincrement())
  email        String   @unique @db.Text
  passwordHash String   @db.Text
  name         String?  @db.Text
  isActive     Boolean  @default(true)
  roleId       Int?     @map("role_id")
  createdAt    DateTime @default(now()) @map("created_at")
  updatedAt    DateTime @updatedAt @map("updated_at")

  role                   Role?                        @relation(fields: [roleId], references: [id])
  resetTokens            AdminWebPasswordResetToken[]
  processedRegistrations RequestedRegistration[]
  approvedCheckbooks     CheckbookRequest[]
  passkeys               AdminWebPasskey[]
  onboardedUsers         MobileUser[]                 @relation("OnboardedUsers")
  branches               BranchLocation[]             @relation("AdminBranches")

  @@map("admin_web_users")
}
```

- [ ] **Step 2: Add `admins` field to BranchLocation model**

In `prisma/schema/active/models/BranchLocation.prisma`, add the relation field before the `@@index` line:

```prisma
  admins AdminWebUser[] @relation("AdminBranches")
```

Full file after change:
```prisma
model BranchLocation {
  id        String             @id @default(cuid())
  name      String             @db.Text
  type      BranchLocationType @default(BRANCH)
  latitude  Float
  longitude Float
  address   String?            @db.Text
  isActive  Boolean            @default(true) @map("is_active")
  createdAt DateTime           @default(now()) @map("created_at")
  updatedAt DateTime           @updatedAt @map("updated_at")

  admins AdminWebUser[] @relation("AdminBranches")

  @@index([isActive])
  @@map("branch_locations")
}
```

- [ ] **Step 3: Generate and apply migration**

```bash
cd /subsystem/home/jimmykamanga/Documents/Play/service_manager/admin
npx prisma migrate dev --name add_admin_branch_assignments
```

Expected output: Migration created and applied. Prisma generates `_AdminBranches` join table with columns `A` (AdminWebUser.id) and `B` (BranchLocation.id).

- [ ] **Step 4: Verify Prisma client is regenerated**

```bash
npx prisma generate
```

Expected: `Generated Prisma Client` with no errors. Confirm `prisma.adminWebUser.update` now accepts `branches: { set: [...] }` and `prisma.branchLocation.update` accepts `admins: { connect: {...} }`.

- [ ] **Step 5: Commit**

```bash
git add prisma/
git commit -m "feat: add many-to-many relation between AdminWebUser and BranchLocation"
```

---

## Task 2: GraphQL TypeDefs

**Files:**
- Modify: `lib/graphql/schema/typeDefs/admin.ts`
- Modify: `lib/graphql/schema/typeDefs/support.ts`

- [ ] **Step 1: Add `branches` field to `AdminWebUser` type in admin.ts**

In `lib/graphql/schema/typeDefs/admin.ts`, the `AdminWebUser` type currently ends with `approvalLock`. Add `branches` as the last field:

```graphql
  type AdminWebUser {
    id: ID!
    email: String!
    name: String
    isActive: Boolean!
    roleId: Int
    role: Role
    createdAt: String!
    updatedAt: String!
    approvalLock: EntityLock
    branches: [BranchLocation!]!
  }
```

- [ ] **Step 2: Add `setAdminUserBranches` to the Mutation extension in admin.ts**

Find the `extend type Mutation {` block in `admin.ts`. Add the new mutation after `adminWebSendPasswordResetLink`:

```graphql
  extend type Mutation {
    adminWebLogin(input: AdminWebLoginInput!): AdminWebLoginResult!
    adminWebCreateUser(input: AdminWebCreateUserInput!): AdminWebCreateUserResult!
    createRole(input: CreateRoleInput!): Role!
    updateRole(id: ID!, input: UpdateRoleInput!): Role!
    deleteRole(id: ID!): Boolean!
    adminWebUpdateUser(id: ID!, input: AdminWebUpdateUserInput!): AdminWebUser!
    adminWebSendPasswordResetLink(userId: ID!): AdminWebPasswordLinkResult!
    setAdminUserBranches(userId: ID!, branchIds: [ID!]!): AdminWebUser!
  }
```

- [ ] **Step 3: Add `admins` field to `BranchLocation` type in support.ts**

In `lib/graphql/schema/typeDefs/support.ts`, `BranchLocation` currently ends with `updatedAt`. Add `admins`:

```graphql
  type BranchLocation {
    id: ID!
    name: String!
    type: BranchLocationType!
    latitude: Float!
    longitude: Float!
    address: String
    isActive: Boolean!
    createdAt: String!
    updatedAt: String!
    admins: [AdminWebUser!]!
  }
```

- [ ] **Step 4: Add `addUserToBranch` to the Mutation extension in support.ts**

Find the `extend type Mutation {` block in `support.ts`. Add the new mutation after `deleteBranchLocation`:

```graphql
    deleteBranchLocation(id: ID!): Boolean!
    addUserToBranch(branchId: ID!, userId: ID!): BranchLocation!
```

- [ ] **Step 5: Commit**

```bash
git add lib/graphql/schema/typeDefs/admin.ts lib/graphql/schema/typeDefs/support.ts
git commit -m "feat: add branch/admin field types and assignment mutations to GraphQL schema"
```

---

## Task 3: Resolver Implementation

**Files:**
- Modify: `lib/graphql/schema/resolvers/adminWebUser.ts`
- Modify: `lib/graphql/schema/resolvers/branchLocation.ts`
- Modify: `lib/graphql/schema/resolvers/index.ts`

- [ ] **Step 1: Write the failing test (see Task 4 — do Task 4 Step 1 first, then come back)**

Skip ahead to Task 4 Step 1, run the test to confirm it fails, then return here.

- [ ] **Step 2: Add `setAdminUserBranches` mutation to adminWebUser.ts**

At the bottom of the `Mutation` object in `lib/graphql/schema/resolvers/adminWebUser.ts`, before the closing `}`, add:

```typescript
    async setAdminUserBranches(
      _: any,
      { userId, branchIds }: { userId: string; branchIds: string[] },
      context: GraphQLContext
    ) {
      await requireAdminPermission(context, "system_config", "update");

      const user = await prisma.adminWebUser.findUnique({ where: { id: parseInt(userId) } });
      if (!user) {
        throw new GraphQLError("Admin user not found", { extensions: { code: "NOT_FOUND" } });
      }

      return await prisma.adminWebUser.update({
        where: { id: parseInt(userId) },
        data: { branches: { set: branchIds.map((id) => ({ id })) } },
        include: { branches: true },
      });
    },
```

- [ ] **Step 3: Add `AdminWebUser.branches` field resolver to adminWebUser.ts**

After the closing `}` of the existing `adminWebUserResolvers` export, add a new named export:

```typescript
export const adminWebUserFieldResolvers = {
  AdminWebUser: {
    branches: async (parent: { id: number }) => {
      const user = await prisma.adminWebUser.findUnique({
        where: { id: parent.id },
        include: { branches: true },
      });
      return user?.branches ?? [];
    },
  },
};
```

- [ ] **Step 4: Add `addUserToBranch` mutation to branchLocation.ts**

At the bottom of the `Mutation` object in `lib/graphql/schema/resolvers/branchLocation.ts`, before the closing `}`, add:

```typescript
        async addUserToBranch(
            _: any,
            { branchId, userId }: { branchId: string; userId: string },
            context: GraphQLContext
        ) {
            await requireAdminPermission(context, "system_config", "update");

            const branch = await prisma.branchLocation.findUnique({ where: { id: branchId } });
            if (!branch) {
                throw new GraphQLError("Branch location not found", {
                    extensions: { code: "NOT_FOUND" },
                });
            }

            const user = await prisma.adminWebUser.findUnique({ where: { id: parseInt(userId) } });
            if (!user) {
                throw new GraphQLError("Admin user not found", {
                    extensions: { code: "NOT_FOUND" },
                });
            }

            return await prisma.branchLocation.update({
                where: { id: branchId },
                data: { admins: { connect: { id: parseInt(userId) } } },
                include: { admins: true },
            });
        },
```

- [ ] **Step 5: Add `BranchLocation.admins` field resolver to branchLocation.ts**

After the closing `}` of the existing `branchLocationResolvers` export, add a new named export:

```typescript
export const branchLocationFieldResolvers = {
    BranchLocation: {
        admins: async (parent: { id: string }) => {
            const branch = await prisma.branchLocation.findUnique({
                where: { id: parent.id },
                include: { admins: true },
            });
            return branch?.admins ?? [];
        },
    },
};
```

- [ ] **Step 6: Wire field resolvers into index.ts**

In `lib/graphql/schema/resolvers/index.ts`:

1. Add imports at the top alongside the existing imports:
```typescript
import { adminWebUserFieldResolvers } from "./adminWebUser";
import { branchLocationFieldResolvers } from "./branchLocation";
```

2. Merge `adminWebUserFieldResolvers.AdminWebUser` into the existing `AdminWebUser` key (around line 100):
```typescript
  AdminWebUser: {
    ...roleResolvers.AdminWebUser,
    ...adminWebUserFieldResolvers.AdminWebUser,
  },
```

3. Add a new `BranchLocation` key after the `AdminWebUser` key:
```typescript
  BranchLocation: {
    ...branchLocationFieldResolvers.BranchLocation,
  },
```

- [ ] **Step 7: Commit**

```bash
git add lib/graphql/schema/resolvers/adminWebUser.ts lib/graphql/schema/resolvers/branchLocation.ts lib/graphql/schema/resolvers/index.ts
git commit -m "feat: implement setAdminUserBranches and addUserToBranch resolvers with field resolvers"
```

---

## Task 4: Tests

**Files:**
- Create: `__tests__/lib/graphql/resolvers/branchAssignment.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `__tests__/lib/graphql/resolvers/branchAssignment.test.ts`:

```typescript
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    adminWebUser: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    branchLocation: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
  },
}));

vi.mock("@/lib/graphql/auth-guard", () => ({
  requireAdminPermission: vi.fn().mockResolvedValue(undefined),
}));

import { prisma } from "@/lib/db/prisma";
import { adminWebUserResolvers } from "@/lib/graphql/schema/resolvers/adminWebUser";
import { branchLocationResolvers } from "@/lib/graphql/schema/resolvers/branchLocation";

const ctx = { user: { id: "1" }, loaders: {} } as any;

const fakeBranches = [
  { id: "branch-1", name: "HQ Branch" },
  { id: "branch-2", name: "City Branch" },
];

const fakeUser = { id: 42, email: "admin@example.com", name: "Alice", branches: fakeBranches };
const fakeBranch = { id: "branch-1", name: "HQ Branch", admins: [fakeUser] };

describe("setAdminUserBranches", () => {
  beforeEach(() => vi.clearAllMocks());

  it("replaces all branch assignments for a user", async () => {
    vi.mocked(prisma.adminWebUser.findUnique).mockResolvedValue(fakeUser as any);
    vi.mocked(prisma.adminWebUser.update).mockResolvedValue(fakeUser as any);

    const result = await adminWebUserResolvers.Mutation.setAdminUserBranches(
      undefined,
      { userId: "42", branchIds: ["branch-1", "branch-2"] },
      ctx
    );

    expect(prisma.adminWebUser.update).toHaveBeenCalledWith({
      where: { id: 42 },
      data: { branches: { set: [{ id: "branch-1" }, { id: "branch-2" }] } },
      include: { branches: true },
    });
    expect(result).toEqual(fakeUser);
  });

  it("clears all branches when branchIds is empty", async () => {
    vi.mocked(prisma.adminWebUser.findUnique).mockResolvedValue(fakeUser as any);
    vi.mocked(prisma.adminWebUser.update).mockResolvedValue({ ...fakeUser, branches: [] } as any);

    await adminWebUserResolvers.Mutation.setAdminUserBranches(
      undefined,
      { userId: "42", branchIds: [] },
      ctx
    );

    expect(prisma.adminWebUser.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { branches: { set: [] } } })
    );
  });

  it("throws NOT_FOUND when user does not exist", async () => {
    vi.mocked(prisma.adminWebUser.findUnique).mockResolvedValue(null);

    await expect(
      adminWebUserResolvers.Mutation.setAdminUserBranches(
        undefined,
        { userId: "999", branchIds: [] },
        ctx
      )
    ).rejects.toThrow("Admin user not found");
  });
});

describe("addUserToBranch", () => {
  beforeEach(() => vi.clearAllMocks());

  it("connects a user to a branch", async () => {
    vi.mocked(prisma.branchLocation.findUnique).mockResolvedValue(fakeBranch as any);
    vi.mocked(prisma.adminWebUser.findUnique).mockResolvedValue(fakeUser as any);
    vi.mocked(prisma.branchLocation.update).mockResolvedValue(fakeBranch as any);

    const result = await branchLocationResolvers.Mutation.addUserToBranch(
      undefined,
      { branchId: "branch-1", userId: "42" },
      ctx
    );

    expect(prisma.branchLocation.update).toHaveBeenCalledWith({
      where: { id: "branch-1" },
      data: { admins: { connect: { id: 42 } } },
      include: { admins: true },
    });
    expect(result).toEqual(fakeBranch);
  });

  it("throws NOT_FOUND when branch does not exist", async () => {
    vi.mocked(prisma.branchLocation.findUnique).mockResolvedValue(null);

    await expect(
      branchLocationResolvers.Mutation.addUserToBranch(
        undefined,
        { branchId: "nonexistent", userId: "42" },
        ctx
      )
    ).rejects.toThrow("Branch location not found");
  });

  it("throws NOT_FOUND when user does not exist", async () => {
    vi.mocked(prisma.branchLocation.findUnique).mockResolvedValue(fakeBranch as any);
    vi.mocked(prisma.adminWebUser.findUnique).mockResolvedValue(null);

    await expect(
      branchLocationResolvers.Mutation.addUserToBranch(
        undefined,
        { branchId: "branch-1", userId: "999" },
        ctx
      )
    ).rejects.toThrow("Admin user not found");
  });
});
```

- [ ] **Step 2: Run tests to confirm they fail (resolvers not implemented yet)**

```bash
cd /subsystem/home/jimmykamanga/Documents/Play/service_manager/admin
npx vitest run __tests__/lib/graphql/resolvers/branchAssignment.test.ts
```

Expected: FAIL — `setAdminUserBranches is not a function` or similar, because the mutations don't exist yet. Now go complete Task 3.

- [ ] **Step 3: Run tests after resolvers are implemented (Task 3 complete)**

```bash
npx vitest run __tests__/lib/graphql/resolvers/branchAssignment.test.ts
```

Expected: All 6 tests pass.

- [ ] **Step 4: Run full test suite to confirm no regressions**

```bash
npx vitest run
```

Expected: All tests pass.

- [ ] **Step 5: Commit**

```bash
git add __tests__/lib/graphql/resolvers/branchAssignment.test.ts
git commit -m "test: add unit tests for setAdminUserBranches and addUserToBranch"
```

---

## Task 5: Admin Users Page — Assign Branches Dialog

**Files:**
- Modify: `app/(dashboard)/admin-users/page.tsx`

- [ ] **Step 1: Add `branches` to `ADMIN_WEB_USERS_QUERY` and add new query + mutation**

At the top of the file, add two new GQL constants after the existing ones. Also update `ADMIN_WEB_USERS_QUERY` to include `branches`:

```typescript
// Update the data block inside ADMIN_WEB_USERS_QUERY to include:
//   branches { id name }
// (add after the approvalLock block)
```

Updated `ADMIN_WEB_USERS_QUERY`:
```typescript
const ADMIN_WEB_USERS_QUERY = gql`
  query GetAdminWebUsers($page: Int, $pageSize: Int, $search: String) {
    adminWebUsers(page: $page, pageSize: $pageSize, search: $search) {
      data {
        id
        email
        name
        isActive
        createdAt
        roleId
        role {
          id
          name
        }
        approvalLock {
          requestId
          type
          currentLevel
          requiredLevels
          status
        }
        branches {
          id
          name
        }
      }
      pagination {
        page
        pageSize
        total
        totalPages
      }
    }
  }
`;
```

New query and mutation constants (add after `PENDING_ADMIN_CREATES_QUERY`):
```typescript
const ACTIVE_BRANCHES_QUERY = gql`
  query GetActiveBranches {
    activeBranchLocations {
      id
      name
    }
  }
`;

const SET_ADMIN_BRANCHES_MUTATION = gql`
  mutation SetAdminUserBranches($userId: ID!, $branchIds: [ID!]!) {
    setAdminUserBranches(userId: $userId, branchIds: $branchIds) {
      id
      branches {
        id
        name
      }
    }
  }
`;
```

- [ ] **Step 2: Update `AdminUser` interface to include branches**

In the `AdminUser` interface, add:
```typescript
interface AdminUser {
  id: number;
  email: string;
  name: string;
  isActive: boolean;
  createdAt: string;
  roleId: number | null;
  role?: {
    id: number;
    name: string;
  };
  branches?: {
    id: string;
    name: string;
  }[];
  approvalLock?: {
    requestId: string;
    type: string;
    currentLevel: number;
    requiredLevels: number;
    status: string;
  };
}
```

Also add a `Branch` interface:
```typescript
interface Branch {
  id: string;
  name: string;
}
```

- [ ] **Step 3: Add state and hooks inside `AdminUsersPage`**

After the existing `const [resetDialogOpen, setResetDialogOpen] = ...` state block, add:

```typescript
  // For assigning branches
  const [assignBranchesDialogOpen, setAssignBranchesDialogOpen] = useState(false);
  const [userToAssignBranches, setUserToAssignBranches] = useState<AdminUser | null>(null);
  const [pendingBranchIds, setPendingBranchIds] = useState<string[]>([]);
  const [savingBranches, setSavingBranches] = useState(false);
```

After the existing `useQuery` calls, add:
```typescript
  const { data: branchesData } = useQuery(ACTIVE_BRANCHES_QUERY);
  const activeBranches: Branch[] = branchesData?.activeBranchLocations ?? [];

  const [setAdminBranches] = useMutation(SET_ADMIN_BRANCHES_MUTATION);
```

- [ ] **Step 4: Add handler functions**

After `handleResetPassword`, add:

```typescript
  const handleOpenAssignBranches = (user: AdminUser) => {
    setUserToAssignBranches(user);
    setPendingBranchIds(user.branches?.map((b) => b.id) ?? []);
    setAssignBranchesDialogOpen(true);
  };

  const handleSaveAssignBranches = async () => {
    if (!userToAssignBranches) return;
    setSavingBranches(true);
    try {
      await setAdminBranches({
        variables: { userId: String(userToAssignBranches.id), branchIds: pendingBranchIds },
      });
      toast.success("Branch assignments updated");
      setAssignBranchesDialogOpen(false);
      setUserToAssignBranches(null);
      refetchUsers();
    } catch (err: any) {
      toast.error(err.message || "Failed to update branch assignments");
    } finally {
      setSavingBranches(false);
    }
  };

  const toggleBranch = (branchId: string) => {
    setPendingBranchIds((prev) =>
      prev.includes(branchId) ? prev.filter((id) => id !== branchId) : [...prev, branchId]
    );
  };
```

- [ ] **Step 5: Add "Assign Branches" button to the actions column**

In the `columns` array, inside the `actions` accessor within `ApprovalGuardedActions`, add the new button after the existing "Assign Role" button:

```typescript
          <FdhActionButton
            type="button"
            variant="default"
            size="sm"
            onClick={() => handleOpenAssignBranches(user)}
            title="Assign Branches"
          >
            <MapPin className="mr-2 h-4 w-4" />
            Assign Branches
          </FdhActionButton>
```

Also add `MapPin` to the lucide-react import:
```typescript
import { Plus, Mail, Calendar, Key, Shield, MapPin } from "lucide-react";
```

- [ ] **Step 6: Add Assign Branches dialog to JSX**

After the closing `</Dialog>` of the "Assign Role Dialog", add:

```tsx
      {/* Assign Branches Dialog */}
      <Dialog open={assignBranchesDialogOpen} onOpenChange={setAssignBranchesDialogOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Assign Branches</DialogTitle>
            <DialogDescription>
              Select branches for <strong>{userToAssignBranches?.email}</strong>. Unchecking a branch removes the assignment.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-4 max-h-80 overflow-y-auto">
            {activeBranches.length === 0 && (
              <p className="text-sm text-muted-foreground">No active branches found.</p>
            )}
            {activeBranches.map((branch) => (
              <div key={branch.id} className="flex items-center gap-3 px-1">
                <input
                  type="checkbox"
                  id={`branch-${branch.id}`}
                  checked={pendingBranchIds.includes(branch.id)}
                  onChange={() => toggleBranch(branch.id)}
                  className="h-4 w-4 rounded border-gray-300"
                />
                <label htmlFor={`branch-${branch.id}`} className="text-sm cursor-pointer">
                  {branch.name}
                </label>
              </div>
            ))}
          </div>
          <DialogFooter>
            <FdhActionButton
              variant="cancel"
              onClick={() => setAssignBranchesDialogOpen(false)}
              disabled={savingBranches}
            >
              Cancel
            </FdhActionButton>
            <FdhActionButton
              variant="submit"
              onClick={handleSaveAssignBranches}
              disabled={savingBranches}
            >
              {savingBranches ? "Saving..." : "Save"}
            </FdhActionButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>
```

- [ ] **Step 7: Start the dev server and manually verify**

```bash
npx next dev
```

Navigate to `/admin-users`. Confirm:
1. Each row has an "Assign Branches" button.
2. Clicking it opens the dialog with all active branches.
3. Branches previously assigned to the user are pre-checked.
4. Saving updates assignments and re-fetches the table.
5. Saving with no boxes checked clears all assignments.

- [ ] **Step 8: Commit**

```bash
git add app/\(dashboard\)/admin-users/page.tsx
git commit -m "feat: add Assign Branches dialog to admin users page"
```

---

## Task 6: Branch Location Edit Page — Assigned Admins Card

**Files:**
- Modify: `app/(dashboard)/(authenticated)/customer-care/branch-locations/[id]/page.tsx`

- [ ] **Step 1: Update `GET_BRANCH_LOCATION` to include `admins`**

In the `GET_BRANCH_LOCATION` query, add `admins { id name email }`:

```typescript
const GET_BRANCH_LOCATION = gql`
  query GetBranchLocation($id: ID!) {
    branchLocation(id: $id) {
      id
      name
      type
      latitude
      longitude
      address
      isActive
      admins {
        id
        name
        email
      }
    }
  }
`;
```

- [ ] **Step 2: Add new query and mutation constants**

After `UPDATE_BRANCH_LOCATION`, add:

```typescript
const ADMIN_USERS_QUERY = gql`
  query GetAdminWebUsersForBranch($page: Int, $pageSize: Int) {
    adminWebUsers(page: $page, pageSize: $pageSize) {
      data {
        id
        name
        email
        isActive
      }
    }
  }
`;

const ADD_USER_TO_BRANCH_MUTATION = gql`
  mutation AddUserToBranch($branchId: ID!, $userId: ID!) {
    addUserToBranch(branchId: $branchId, userId: $userId) {
      id
      admins {
        id
        name
        email
      }
    }
  }
`;
```

- [ ] **Step 3: Update `BranchLocation` interface to include `admins`**

```typescript
interface BranchLocation {
    id: string;
    name: string;
    type: "BRANCH" | "ATM";
    latitude: number;
    longitude: number;
    address: string | null;
    isActive: boolean;
    admins?: {
        id: string;
        name: string | null;
        email: string;
    }[];
}
```

Add an `AdminUserOption` interface:
```typescript
interface AdminUserOption {
    id: string;
    name: string | null;
    email: string;
    isActive: boolean;
}
```

- [ ] **Step 4: Add state and hooks inside the page component**

After the existing `const params = useParams()` line, add state:

```typescript
  const [addUserDialogOpen, setAddUserDialogOpen] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState<string>("");
  const [addingUser, setAddingUser] = useState(false);
```

After the existing `useQuery` and `useMutation` calls, add:

```typescript
  const { data: adminUsersData } = useQuery(ADMIN_USERS_QUERY, {
    variables: { page: 1, pageSize: 200 },
    skip: !addUserDialogOpen,
  });
  const adminUserOptions: AdminUserOption[] = (adminUsersData?.adminWebUsers?.data ?? []).filter(
    (u: AdminUserOption) => u.isActive
  );

  const [addUserToBranch] = useMutation(ADD_USER_TO_BRANCH_MUTATION);
```

- [ ] **Step 5: Add handler for adding a user**

After the existing save/update handlers, add:

```typescript
  const handleAddUserToBranch = async () => {
    if (!selectedUserId || !id) return;
    setAddingUser(true);
    try {
      await addUserToBranch({ variables: { branchId: id as string, userId: selectedUserId } });
      toast.success("User added to branch");
      setAddUserDialogOpen(false);
      setSelectedUserId("");
      refetch();
    } catch (err: any) {
      toast.error(err.message || "Failed to add user to branch");
    } finally {
      setAddingUser(false);
    }
  };
```

(Add a `refetch` to the existing `useQuery` destructuring: `const { data, loading, error, refetch } = useQuery(GET_BRANCH_LOCATION, ...)`)

- [ ] **Step 6: Add "Assigned Admins" card to the JSX**

In the return statement, after the closing `</Card>` of the existing edit form card and before any final closing tags, add:

```tsx
        {/* Assigned Admins */}
        <Card className="mt-6">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Assigned Admins</CardTitle>
              <CardDescription>Admin users assigned to this branch location.</CardDescription>
            </div>
            <FdhActionButton
              type="button"
              variant="default"
              size="sm"
              onClick={() => setAddUserDialogOpen(true)}
            >
              Add User
            </FdhActionButton>
          </CardHeader>
          <CardContent>
            {(!branchData?.admins || branchData.admins.length === 0) ? (
              <p className="text-sm text-muted-foreground">No admin users assigned to this branch.</p>
            ) : (
              <div className="space-y-2">
                {branchData.admins.map((admin) => (
                  <div key={admin.id} className="flex items-center gap-3 p-2 rounded-md border border-border">
                    <div>
                      <p className="text-sm font-medium">{admin.name ?? "—"}</p>
                      <p className="text-xs text-muted-foreground">{admin.email}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
```

Note: `branchData` refers to `data?.branchLocation` — use whatever the existing query data variable is named in the component.

- [ ] **Step 7: Add Add User dialog to JSX**

After the closing of the Assigned Admins card, add:

```tsx
        {/* Add User to Branch Dialog */}
        <Dialog open={addUserDialogOpen} onOpenChange={setAddUserDialogOpen}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Add Admin User to Branch</DialogTitle>
              <DialogDescription>Select an admin user to assign to this branch.</DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <div className="space-y-2">
                <Label htmlFor="select-user">Admin User</Label>
                <Select value={selectedUserId} onValueChange={setSelectedUserId}>
                  <SelectTrigger id="select-user">
                    <SelectValue placeholder="Select a user..." />
                  </SelectTrigger>
                  <SelectContent>
                    {adminUserOptions.map((u) => (
                      <SelectItem key={u.id} value={u.id}>
                        {u.name ?? u.email} — {u.email}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <DialogFooter>
              <FdhActionButton
                variant="cancel"
                onClick={() => { setAddUserDialogOpen(false); setSelectedUserId(""); }}
                disabled={addingUser}
              >
                Cancel
              </FdhActionButton>
              <FdhActionButton
                variant="submit"
                onClick={handleAddUserToBranch}
                disabled={addingUser || !selectedUserId}
              >
                {addingUser ? "Adding..." : "Add User"}
              </FdhActionButton>
            </DialogFooter>
          </DialogContent>
        </Dialog>
```

Add missing imports to the top of the file (if not already present):

```typescript
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
```

- [ ] **Step 8: Manually verify on the branch edit page**

Navigate to `/customer-care/branch-locations/<any-id>`. Confirm:
1. "Assigned Admins" card renders below the edit form.
2. Currently assigned admins are listed.
3. "Add User" opens a dialog with active admin users.
4. Selecting a user and confirming adds them and refreshes the list.

- [ ] **Step 9: Commit**

```bash
git add "app/(dashboard)/(authenticated)/customer-care/branch-locations/[id]/page.tsx"
git commit -m "feat: add Assigned Admins card and Add User dialog to branch location edit page"
```

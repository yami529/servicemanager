# Table & Button Consistency Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Migrate two beneficiaries pages from raw HTML tables and ad-hoc colored buttons to `DataTable` + `FdhActionButton`, and swap raw HTML `<table>` elements in three migrations pages to shadcn `<Table>` primitives.

**Architecture:** Five independent file edits. Tasks 1–2 are structural (DataTable + button swap in the same file). Tasks 3–5 are mechanical find-replace of HTML table elements with shadcn primitives. No new components, no API changes.

**Tech Stack:** Next.js App Router, Apollo Client, shadcn/ui (`Table`, `Button`), `FdhActionButton` (`components/ui/fdh-action-button.tsx`), `DataTable` (`components/data-table.tsx`), Tailwind CSS v4, TypeScript.

---

## File Map

| Task | File | Change |
|------|------|--------|
| 1 | `app/(dashboard)/mobile-banking/users/[id]/beneficiaries/page.tsx` | Buttons → FdhActionButton, `<table>` → DataTable |
| 2 | `app/(dashboard)/wallet/users/[id]/beneficiaries/page.tsx` | Same |
| 3 | `app/(dashboard)/system/migrations/new/page.tsx` | 2× `<table>` → shadcn `<Table>` primitives |
| 4 | `app/(dashboard)/system/migrations/new-with-mapper/page.tsx` | 1× `<table>` → shadcn `<Table>` primitives (gains sticky header) |
| 5 | `app/(dashboard)/system/migrations/[id]/edit/page.tsx` | 2× `<table>` → shadcn `<Table>` primitives (identical to Task 3) |

---

## Task 1: Mobile Beneficiaries — Buttons + DataTable

**File:** `app/(dashboard)/mobile-banking/users/[id]/beneficiaries/page.tsx`

- [ ] **Step 1: Update imports**

Replace the existing import block at the top of the file with:

```tsx
"use client";

import { useQuery, gql, useMutation } from "@apollo/client";
import { useParams, useRouter } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Plus, ArrowLeft, Power, Edit } from "lucide-react";
import { StatusBadge } from "@/components/ui/status-badge";
import Link from "next/link";
import { toast } from "sonner";
import { useApprovalMutation } from "@/hooks/use-approval-mutation";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { FdhActionButton } from "@/components/ui/fdh-action-button";
import { DataTable, type DataTableColumn } from "@/components/data-table";
```

Removed: `Trash2` (FdhActionButton variant="delete" auto-injects it).
Added: `FdhActionButton`, `DataTable`, `DataTableColumn`.

- [ ] **Step 2: Add a Beneficiary type above the component function**

Add this after the GraphQL mutations (before `export default function BeneficiariesPage()`):

```tsx
type Beneficiary = {
  id: string;
  name: string;
  beneficiaryType: string;
  accountNumber: string;
  externalBank: { id: string; name: string; code: string; type: string } | null;
  externalBankType: string;
  description: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
};
```

- [ ] **Step 3: Define columns inside the component**

Add this after `const beneficiaries = data?.beneficiaries || [];` (line 159), before `return`:

```tsx
  const columns: DataTableColumn<Beneficiary>[] = [
    {
      id: "name",
      header: "Name",
      accessor: (row) => row.name,
      sortKey: "name",
    },
    {
      id: "type",
      header: "Type",
      accessor: (row) => (
        <Badge variant="outline">{getBeneficiaryTypeLabel(row.beneficiaryType)}</Badge>
      ),
    },
    {
      id: "identifier",
      header: "Identifier",
      accessor: (row) => (
        <span className="font-mono text-sm">{getIdentifier(row)}</span>
      ),
    },
    {
      id: "bank",
      header: "Bank",
      accessor: (row) => getBankInfo(row),
    },
    {
      id: "status",
      header: "Status",
      accessor: (row) => (
        <StatusBadge
          status={row.isActive ? "ACTIVE" : "INACTIVE"}
          label={row.isActive ? "Active" : "Inactive"}
        />
      ),
    },
    {
      id: "actions",
      header: "Actions",
      accessor: (row) => (
        <div className="flex flex-wrap gap-2">
          <FdhActionButton variant="edit" size="sm" asChild>
            <Link href={`/mobile-banking/users/${userId}/beneficiaries/${row.id}/edit`}>
              <Edit className="size-4" />
              Edit
            </Link>
          </FdhActionButton>
          <Button
            size="sm"
            variant="outline"
            onClick={() => handleToggleStatus(row.id)}
          >
            <Power className="h-4 w-4 mr-2" />
            Toggle
          </Button>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <FdhActionButton variant="delete" size="sm">
                Delete
              </FdhActionButton>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete Beneficiary</AlertDialogTitle>
                <AlertDialogDescription>
                  Are you sure you want to delete &quot;{row.name}&quot;? This action cannot be undone.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  onClick={() => handleDelete(row.id)}
                  className="bg-red-500 hover:bg-red-600"
                >
                  Delete
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      ),
    },
  ];
```

- [ ] **Step 4: Replace the header Add button and table JSX**

Replace the `return (...)` JSX from the header `<Button asChild>` down through `</Card>`:

```tsx
  return (
    <div className="p-8">
      <div className="mb-6 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Button variant="outline" size="sm" asChild>
            <Link href={`/mobile-banking/users/${userId}`}>
              <ArrowLeft className="h-4 w-4 mr-2" />
              Back
            </Link>
          </Button>
          <div>
            <h1 className="text-3xl font-semibold">Beneficiaries</h1>
            <p className="text-muted-foreground">
              Manage beneficiaries for user #{userId}
            </p>
          </div>
        </div>
        <FdhActionButton variant="create" asChild>
          <Link href={`/mobile-banking/users/${userId}/beneficiaries/new`}>
            <Plus className="size-4" />
            Add Beneficiary
          </Link>
        </FdhActionButton>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>All Beneficiaries ({beneficiaries.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {beneficiaries.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <p>No beneficiaries found.</p>
              <FdhActionButton variant="create" className="mt-4" asChild>
                <Link href={`/mobile-banking/users/${userId}/beneficiaries/new`}>
                  <Plus className="size-4" />
                  Add Your First Beneficiary
                </Link>
              </FdhActionButton>
            </div>
          ) : (
            <DataTable
              data={beneficiaries}
              columns={columns}
              searchableKeys={["name", "accountNumber"]}
              initialSortKey="name"
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
```

- [ ] **Step 5: Verify TypeScript compilation**

```bash
cd /subsystem/home/jimmykamanga/Documents/Play/service_manager/admin
npx tsc --noEmit 2>&1 | grep "beneficiaries/page"
```

Expected: no output (no errors in this file).

- [ ] **Step 6: Commit**

```bash
git add app/\(dashboard\)/mobile-banking/users/\[id\]/beneficiaries/page.tsx
git commit -m "feat(ui): migrate mobile beneficiaries to DataTable + FdhActionButton"
```

---

## Task 2: Wallet Beneficiaries — Buttons + DataTable

**File:** `app/(dashboard)/wallet/users/[id]/beneficiaries/page.tsx`

Same structure as Task 1 with three differences: different route prefix (`/wallet/users/...`), no `useRouter`, and uses `translate()` for labels. Follow the same steps.

- [ ] **Step 1: Update imports**

```tsx
"use client";

import { useQuery, gql } from "@apollo/client";
import { useParams } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Plus, ArrowLeft, Power, Edit } from "lucide-react";
import { StatusBadge } from "@/components/ui/status-badge";
import Link from "next/link";
import { useI18n } from "@/components/providers/i18n-provider";
import { useApprovalMutation } from "@/hooks/use-approval-mutation";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { FdhActionButton } from "@/components/ui/fdh-action-button";
import { DataTable, type DataTableColumn } from "@/components/data-table";
```

- [ ] **Step 2: Add a WalletBeneficiary type above the component function**

```tsx
type WalletBeneficiary = {
  id: string;
  name: string;
  beneficiaryType: string;
  accountNumber: string;
  bankCode: string;
  bankName: string;
  branch: string;
  externalBankType: string;
  description: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
};
```

- [ ] **Step 3: Define columns inside the component**

Add after `const beneficiaries = data?.beneficiaries || [];`, before `return`:

```tsx
  const columns: DataTableColumn<WalletBeneficiary>[] = [
    {
      id: "name",
      header: translate("common.table.columns.name"),
      accessor: (row) => row.name,
      sortKey: "name",
    },
    {
      id: "type",
      header: translate("common.table.columns.type"),
      accessor: (row) => (
        <Badge variant="outline">{getBeneficiaryTypeLabel(row.beneficiaryType)}</Badge>
      ),
    },
    {
      id: "identifier",
      header: "Identifier",
      accessor: (row) => (
        <span className="font-mono text-sm">{getIdentifier(row)}</span>
      ),
    },
    {
      id: "bank",
      header: translate("common.table.columns.bank"),
      accessor: (row) => getBankInfo(row),
    },
    {
      id: "status",
      header: translate("common.table.columns.status"),
      accessor: (row) => (
        <StatusBadge status={row.isActive ? "ACTIVE" : "INACTIVE"} />
      ),
    },
    {
      id: "actions",
      header: translate("common.table.columns.actions"),
      accessor: (row) => (
        <div className="flex flex-wrap gap-2">
          <FdhActionButton variant="edit" size="sm" asChild>
            <Link href={`/wallet/users/${userId}/beneficiaries/${row.id}/edit`}>
              <Edit className="size-4" />
              {translate("common.actions.edit")}
            </Link>
          </FdhActionButton>
          <Button
            size="sm"
            variant="outline"
            onClick={() => handleToggleStatus(row.id)}
          >
            <Power className="h-4 w-4 mr-2" />
            {translate("common.actions.toggle")}
          </Button>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <FdhActionButton variant="delete" size="sm">
                {translate("common.actions.delete")}
              </FdhActionButton>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{translate("common.actions.delete")}</AlertDialogTitle>
                <AlertDialogDescription>
                  {translate("mobileUsers.userDetails.beneficiaries.deleteConfirm").replace("{name}", row.name)}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>{translate("common.actions.cancel")}</AlertDialogCancel>
                <AlertDialogAction
                  onClick={() => handleDelete(row.id)}
                  className="bg-red-500 hover:bg-red-600"
                >
                  {translate("common.actions.delete")}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      ),
    },
  ];
```

- [ ] **Step 4: Replace the header Add button and table JSX**

```tsx
  return (
    <div className="p-8">
      <div className="mb-6 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Button variant="outline" size="sm" asChild>
            <Link href={`/wallet/users/${userId}`}>
              <ArrowLeft className="h-4 w-4 mr-2" />
              {translate("common.actions.back")}
            </Link>
          </Button>
          <div>
            <h1 className="text-3xl font-semibold">
              {translate("mobileUsers.userDetails.beneficiaries.title")}
            </h1>
            <p className="text-muted-foreground">
              {translate("mobileUsers.userDetails.beneficiaries.manageForUser")} #{userId}
            </p>
          </div>
        </div>
        <FdhActionButton variant="create" asChild>
          <Link href={`/wallet/users/${userId}/beneficiaries/new`}>
            <Plus className="size-4" />
            {translate("common.actions.add")}
          </Link>
        </FdhActionButton>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>All Beneficiaries ({beneficiaries.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {beneficiaries.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <p>No beneficiaries found.</p>
              <FdhActionButton variant="create" className="mt-4" asChild>
                <Link href={`/wallet/users/${userId}/beneficiaries/new`}>
                  <Plus className="size-4" />
                  Add Your First Beneficiary
                </Link>
              </FdhActionButton>
            </div>
          ) : (
            <DataTable
              data={beneficiaries}
              columns={columns}
              searchableKeys={["name", "accountNumber"]}
              initialSortKey="name"
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
```

- [ ] **Step 5: Verify TypeScript compilation**

```bash
npx tsc --noEmit 2>&1 | grep "wallet.*beneficiaries/page"
```

Expected: no output.

- [ ] **Step 6: Commit**

```bash
git add app/\(dashboard\)/wallet/users/\[id\]/beneficiaries/page.tsx
git commit -m "feat(ui): migrate wallet beneficiaries to DataTable + FdhActionButton"
```

---

## Task 3: Migrations new/page.tsx — Shadcn Table Primitives

**File:** `app/(dashboard)/system/migrations/new/page.tsx`

Two tables to migrate. Both have `sticky top-0 bg-muted` headers and `text-xs` body text.

- [ ] **Step 1: Add Table primitive imports**

Find the existing import block and add:

```tsx
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from "@/components/ui/table";
```

- [ ] **Step 2: Replace the query preview table (first `<table>` at line ~270)**

Replace:
```tsx
                <table className="w-full text-xs">
                    <thead className="sticky top-0 bg-muted">
                      <tr className="border-b">
                        {previewData.columns.map((col: any, idx: number) => (
                          <th key={idx} className="p-2 text-left font-medium">
                            {col.name}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {previewData.rows.map((row: any, rowIdx: number) => (
                        <tr key={rowIdx} className="border-b border-border/50 hover:bg-muted/50">
                          {row.values.map((val: string, colIdx: number) => (
                            <td key={colIdx} className="p-2 font-mono text-[11px]">
                              {val}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
```

With:
```tsx
                <Table className="text-xs">
                    <TableHeader className="sticky top-0 bg-muted">
                      <TableRow>
                        {previewData.columns.map((col: any, idx: number) => (
                          <TableHead key={idx}>
                            {col.name}
                          </TableHead>
                        ))}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {previewData.rows.map((row: any, rowIdx: number) => (
                        <TableRow key={rowIdx}>
                          {row.values.map((val: string, colIdx: number) => (
                            <TableCell key={colIdx} className="font-mono text-[11px]">
                              {val}
                            </TableCell>
                          ))}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
```

- [ ] **Step 3: Replace the table structure table (second `<table>` at line ~325)**

Replace:
```tsx
                  <table className="w-full text-xs">
                    <thead className="sticky top-0 bg-muted">
                      <tr className="border-b">
                        <th className="p-2 text-left font-medium">Column</th>
                        <th className="p-2 text-left font-medium">Type</th>
                        <th className="p-2 text-left font-medium">Nullable</th>
                        <th className="p-2 text-left font-medium">Default</th>
                      </tr>
                    </thead>
                    <tbody>
                      {columns.map((col: any) => (
                        <tr key={col.name} className="border-b border-border/50">
                          <td className="p-2 font-mono">{col.name}</td>
                          <td className="p-2 text-muted-foreground">{col.dataType}</td>
                          <td className="p-2">
                            {col.isNullable ? (
                              <span className="text-emerald-600 dark:text-emerald-400">✓</span>
                            ) : (
                              <span className="text-destructive">✗</span>
                            )}
                          </td>
                          <td className="p-2 font-mono text-muted-foreground text-[10px]">
                            {col.defaultValue || '-'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
```

With:
```tsx
                  <Table className="text-xs">
                    <TableHeader className="sticky top-0 bg-muted">
                      <TableRow>
                        <TableHead>Column</TableHead>
                        <TableHead>Type</TableHead>
                        <TableHead>Nullable</TableHead>
                        <TableHead>Default</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {columns.map((col: any) => (
                        <TableRow key={col.name}>
                          <TableCell className="font-mono">{col.name}</TableCell>
                          <TableCell className="text-muted-foreground">{col.dataType}</TableCell>
                          <TableCell>
                            {col.isNullable ? (
                              <span className="text-emerald-600 dark:text-emerald-400">✓</span>
                            ) : (
                              <span className="text-destructive">✗</span>
                            )}
                          </TableCell>
                          <TableCell className="font-mono text-muted-foreground text-[10px]">
                            {col.defaultValue || '-'}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
```

- [ ] **Step 4: Verify TypeScript compilation**

```bash
npx tsc --noEmit 2>&1 | grep "migrations/new/page"
```

Expected: no output.

- [ ] **Step 5: Commit**

```bash
git add "app/(dashboard)/system/migrations/new/page.tsx"
git commit -m "feat(ui): migrate migrations/new schema preview tables to shadcn Table primitives"
```

---

## Task 4: Migrations new-with-mapper/page.tsx — Shadcn Table Primitives

**File:** `app/(dashboard)/system/migrations/new-with-mapper/page.tsx`

One table. Currently uses `text-sm` on `<table>` with `text-xs` on `<td>`s, and has **no sticky header**. Migration adds sticky header as an improvement.

- [ ] **Step 1: Add Table primitive imports**

```tsx
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from "@/components/ui/table";
```

- [ ] **Step 2: Replace the preview table (at line ~284)**

Replace:
```tsx
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b">
                          {sourceColumns.map((col: any) => (
                            <th key={col.name} className="text-left p-2 font-mono">{col.name}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {sourcePreviewData.previewSourceQuery.rows.slice(0, 3).map((row: any, idx: number) => (
                          <tr key={idx} className="border-b">
                            {row.values.map((val: string, vIdx: number) => (
                              <td key={vIdx} className="p-2 font-mono text-xs">
                                {val || <span className="text-muted-foreground">NULL</span>}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
```

With:
```tsx
                    <Table>
                      <TableHeader className="sticky top-0 bg-muted">
                        <TableRow>
                          {sourceColumns.map((col: any) => (
                            <TableHead key={col.name} className="font-mono">
                              {col.name}
                            </TableHead>
                          ))}
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {sourcePreviewData.previewSourceQuery.rows.slice(0, 3).map((row: any, idx: number) => (
                          <TableRow key={idx}>
                            {row.values.map((val: string, vIdx: number) => (
                              <TableCell key={vIdx} className="font-mono text-xs">
                                {val || <span className="text-muted-foreground">NULL</span>}
                              </TableCell>
                            ))}
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
```

Note: `text-sm` on the outer `<table>` is dropped — `<Table>` defaults to `text-sm`. Cell-level `text-xs` is preserved per `<TableCell>`.

- [ ] **Step 3: Verify TypeScript compilation**

```bash
npx tsc --noEmit 2>&1 | grep "new-with-mapper/page"
```

Expected: no output.

- [ ] **Step 4: Commit**

```bash
git add "app/(dashboard)/system/migrations/new-with-mapper/page.tsx"
git commit -m "feat(ui): migrate migrations/new-with-mapper preview table to shadcn Table primitives"
```

---

## Task 5: Migrations [id]/edit/page.tsx — Shadcn Table Primitives

**File:** `app/(dashboard)/system/migrations/[id]/edit/page.tsx`

Two tables identical in structure to Task 3. Both have `sticky top-0 bg-muted` and `text-xs`.

- [ ] **Step 1: Add Table primitive imports**

```tsx
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from "@/components/ui/table";
```

- [ ] **Step 2: Replace the query preview table (at line ~374)**

Replace:
```tsx
                  <table className="w-full text-xs">
                    <thead className="sticky top-0 bg-muted">
                      <tr className="border-b">
                        {previewData.columns.map((col: any, idx: number) => (
                          <th key={idx} className="p-2 text-left font-medium">
                            {col.name}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {previewData.rows.map((row: any, rowIdx: number) => (
                        <tr key={rowIdx} className="border-b border-border/50 hover:bg-muted/50">
                          {row.values.map((val: string, colIdx: number) => (
                            <td key={colIdx} className="p-2 font-mono text-[11px]">
                              {val}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
```

With:
```tsx
                  <Table className="text-xs">
                    <TableHeader className="sticky top-0 bg-muted">
                      <TableRow>
                        {previewData.columns.map((col: any, idx: number) => (
                          <TableHead key={idx}>
                            {col.name}
                          </TableHead>
                        ))}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {previewData.rows.map((row: any, rowIdx: number) => (
                        <TableRow key={rowIdx}>
                          {row.values.map((val: string, colIdx: number) => (
                            <TableCell key={colIdx} className="font-mono text-[11px]">
                              {val}
                            </TableCell>
                          ))}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
```

- [ ] **Step 3: Replace the table structure table (at line ~429)**

Replace:
```tsx
                  <table className="w-full text-xs">
                    <thead className="sticky top-0 bg-muted">
                      <tr className="border-b">
                        <th className="p-2 text-left font-medium">Column</th>
                        <th className="p-2 text-left font-medium">Type</th>
                        <th className="p-2 text-left font-medium">Nullable</th>
                        <th className="p-2 text-left font-medium">Default</th>
                      </tr>
                    </thead>
                    <tbody>
                      {columns.map((col: any) => (
                        <tr key={col.name} className="border-b border-border/50">
                          <td className="p-2 font-mono">{col.name}</td>
                          <td className="p-2 text-muted-foreground">{col.dataType}</td>
                          <td className="p-2">
                            {col.isNullable ? (
                              <span className="text-emerald-600 dark:text-emerald-400">✓</span>
                            ) : (
                              <span className="text-destructive">✗</span>
                            )}
                          </td>
                          <td className="p-2 font-mono text-muted-foreground text-[10px]">
                            {col.defaultValue || '-'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
```

With:
```tsx
                  <Table className="text-xs">
                    <TableHeader className="sticky top-0 bg-muted">
                      <TableRow>
                        <TableHead>Column</TableHead>
                        <TableHead>Type</TableHead>
                        <TableHead>Nullable</TableHead>
                        <TableHead>Default</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {columns.map((col: any) => (
                        <TableRow key={col.name}>
                          <TableCell className="font-mono">{col.name}</TableCell>
                          <TableCell className="text-muted-foreground">{col.dataType}</TableCell>
                          <TableCell>
                            {col.isNullable ? (
                              <span className="text-emerald-600 dark:text-emerald-400">✓</span>
                            ) : (
                              <span className="text-destructive">✗</span>
                            )}
                          </TableCell>
                          <TableCell className="font-mono text-muted-foreground text-[10px]">
                            {col.defaultValue || '-'}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
```

- [ ] **Step 4: Verify TypeScript compilation**

```bash
npx tsc --noEmit 2>&1 | grep "migrations/\[id\]/edit/page"
```

Expected: no output.

- [ ] **Step 5: Commit**

```bash
git add "app/(dashboard)/system/migrations/[id]/edit/page.tsx"
git commit -m "feat(ui): migrate migrations/edit schema preview tables to shadcn Table primitives"
```

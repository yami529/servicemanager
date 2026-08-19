"use client";
export const dynamic = "force-dynamic";

import { useQuery, gql } from "@apollo/client";
import { useEntityTypeLockSubscription } from "@/hooks/use-entity-type-lock-subscription";
import { useI18n } from "@/components/providers/i18n-provider";
import { TablePageCard } from "@/components/ui/table-page-card";
import { Button } from "@/components/ui/button";
import { FdhActionButton } from "@/components/ui/fdh-action-button";
import { DataTable, type DataTableColumn } from "@/components/data-table";
import { Plus } from "lucide-react";
import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { ApprovalGuardedActions } from "@/components/approvals/approval-guard";
import { ApprovalGuardedSwitch } from "@/components/approvals/approval-guarded-switch";
import { useApprovalMutation } from "@/hooks/use-approval-mutation";

const GET_ACCOUNT_CATEGORIES = gql`
  query GetAccountCategories {
    accountCategories {
      id
      category
      categoryName
      displayToMobile
      dailyLimit
      weeklyLimit
      monthlyLimit
      createdAt
      updatedAt
      approvalLock {
        requestId
        type
        currentLevel
        requiredLevels
        requestedBy { name email }
      }
    }
  }
`;

const CREATE_ACCOUNT_CATEGORY = gql`
  mutation CreateAccountCategory($input: CreateAccountCategoryInput!) {
    createAccountCategory(input: $input) {
      id
      category
      categoryName
      displayToMobile
      dailyLimit
      weeklyLimit
      monthlyLimit
    }
  }
`;

const UPDATE_ACCOUNT_CATEGORY = gql`
  mutation UpdateAccountCategory($input: UpdateAccountCategoryInput!) {
    updateAccountCategory(input: $input) {
      id
      category
      categoryName
      displayToMobile
      dailyLimit
      weeklyLimit
      monthlyLimit
    }
  }
`;

const DELETE_ACCOUNT_CATEGORY = gql`
  mutation DeleteAccountCategory($id: ID!) {
    deleteAccountCategory(id: $id)
  }
`;

interface AccountCategory {
  id: string;
  category: string;
  categoryName?: string | null;
  displayToMobile: boolean;
  dailyLimit: number;
  weeklyLimit: number;
  monthlyLimit: number;
  createdAt: string;
  updatedAt: string;
  approvalLock?: {
    requestId: string;
    type: string;
    currentLevel: number;
    requiredLevels: number;
    requestedBy: { name: string | null; email: string };
  } | null;
}

export default function AccountCategoriesPage() {
  const { translate } = useI18n();
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [selectedCategory, setSelectedCategory] =
    useState<AccountCategory | null>(null);
  const [categoryInput, setCategoryInput] = useState("");

  const [categoryNameInput, setCategoryNameInput] = useState("");
  const [addCategoryNameInput, setAddCategoryNameInput] = useState("");

  const [displayToMobile, setDisplayToMobile] = useState(true);
  const [dailyLimit, setDailyLimit] = useState("0");
  const [weeklyLimit, setWeeklyLimit] = useState("0");
  const [monthlyLimit, setMonthlyLimit] = useState("0");

  const { data, loading, error, refetch } = useQuery(GET_ACCOUNT_CATEGORIES);
  useEntityTypeLockSubscription("AccountCategory", "AccountCategory");
  const [createCategory, { loading: creating }] = useApprovalMutation(
    CREATE_ACCOUNT_CATEGORY,
    {
  checkSuccess: (data) => !!data?.createAccountCategory,
  successMessage: "common.messages.createdSuccessfully",
  onSuccess: () => {
  setIsAddDialogOpen(false);
  setCategoryInput("");
  setCategoryNameInput("");
  setDisplayToMobile(true);
  setDailyLimit("");
  setWeeklyLimit("");
  setMonthlyLimit("");
  refetch();
},
  onApprovalRequired: (_msg) => {
  setIsAddDialogOpen(false);
  setCategoryInput("");
  setCategoryNameInput("");
  setDisplayToMobile(true);
  setDailyLimit("");
  setWeeklyLimit("");
  setMonthlyLimit("");
},
    }
  );

  const [updateCategory, { loading: updating }] = useApprovalMutation(
    UPDATE_ACCOUNT_CATEGORY,
    {
      checkSuccess: (data) => !!data?.updateAccountCategory,
      successMessage: "common.messages.updatedSuccessfully",
      onSuccess: () => {
        setIsEditDialogOpen(false);
        setSelectedCategory(null);
        refetch();
      },
      onApprovalRequired: (_msg) => {
        setIsEditDialogOpen(false);
        setSelectedCategory(null);
      },
    }
  );

  const [deleteCategory, { loading: deleting }] = useApprovalMutation(
    DELETE_ACCOUNT_CATEGORY,
    {
      checkSuccess: (data) => !!data?.deleteAccountCategory,
      successMessage: "common.messages.deletedSuccessfully",
      onSuccess: () => {
        setIsDeleteDialogOpen(false);
        setSelectedCategory(null);
        refetch();
      },
      onApprovalRequired: (_msg) => {
        setIsDeleteDialogOpen(false);
        setSelectedCategory(null);
      },
    }
  );

  const handleCreate = () => {
    if (!categoryInput.trim()) {
      toast.error("Category cannot be empty");
      return;
    }
    createCategory({
    variables: {
      input: {
        category: categoryInput.trim(),
        categoryName: addCategoryNameInput.trim(),
        displayToMobile,
        dailyLimit: parseFloat(dailyLimit) || 0,
        weeklyLimit: parseFloat(weeklyLimit) || 0,
        monthlyLimit: parseFloat(monthlyLimit) || 0,
      },
    },
  });
};

const handleEdit = () => {
  if (!selectedCategory) return;

  updateCategory({
    variables: {
      input: {
        id: selectedCategory.id,
        category: categoryInput.trim(),
        categoryName: categoryNameInput.trim(),
        displayToMobile,
        dailyLimit: parseFloat(dailyLimit) || 0,
        weeklyLimit: parseFloat(weeklyLimit) || 0,
        monthlyLimit: parseFloat(monthlyLimit) || 0,
      },
    },
  });
};

  const handleDelete = () => {
    if (!selectedCategory) return;
    deleteCategory({
      variables: { id: selectedCategory.id },
    });
  };

  const handleToggleDisplay = (category: AccountCategory) => {
    updateCategory({
      variables: {
        input: {
          id: category.id,
          displayToMobile: !category.displayToMobile,
        },
      },
    });
  };

  const openAddDialog = () => {
    setCategoryInput("");
    setAddCategoryNameInput("");
    setDisplayToMobile(true);
    setDailyLimit("0");
    setWeeklyLimit("0");
    setMonthlyLimit("0");
    setIsAddDialogOpen(true);
  };

 const openEditDialog = (category: AccountCategory) => {
  setSelectedCategory(category);
  setCategoryInput(category.category);
  setCategoryNameInput(category.categoryName ?? "");
  setDisplayToMobile(category.displayToMobile);
  setDailyLimit(category.dailyLimit.toString());
  setWeeklyLimit(category.weeklyLimit.toString());
  setMonthlyLimit(category.monthlyLimit.toString());
  setIsEditDialogOpen(true);
};

  const openDeleteDialog = (category: AccountCategory) => {
    setSelectedCategory(category);
    setIsDeleteDialogOpen(true);
  };

  const rows = data?.accountCategories ?? [];

  const columns: DataTableColumn<AccountCategory>[] = [
    {
      id: "category",
      header: translate("accountCategories.columns.category"),
      accessor: (row) => (
        <div className="flex items-center gap-2">
          <span>{row.category}</span>
        </div>
      ),
      sortKey: "category",
    },
    {
      id: "categoryName",
      header: translate("accountCategories.columns.categoryName"),
      accessor: (row) => row.categoryName || <span className="text-gray-400 italic">N/A</span>,
    },
    {
      id: "dailyLimit",
      header: translate("accountCategories.columns.dailyLimit"),
      accessor: (row) => row.dailyLimit.toLocaleString(),
    },
    {
      id: "weeklyLimit",
      header: translate("accountCategories.columns.weeklyLimit"),
      accessor: (row) => row.weeklyLimit.toLocaleString(),
    },
    {
      id: "monthlyLimit",
      header: translate("accountCategories.columns.monthlyLimit"),
      accessor: (row) => row.monthlyLimit.toLocaleString(),
    },
    {
      id: "displayToMobile",
      header: translate("accountCategories.columns.displayToMobile"),
      accessor: (row) => (
        <ApprovalGuardedSwitch
          entityType="AccountCategory"
          entityId={row.id}
          checked={row.displayToMobile}
          onCheckedChange={() => handleToggleDisplay(row)}
          lock={row.approvalLock}
        />
      ),
    },
    {
      id: "actions",
      header: translate("accountCategories.columns.actions"),
      accessor: (row) => (
        <ApprovalGuardedActions entityType="AccountCategory" entityId={row.id} lock={row.approvalLock}>
          <div className="flex gap-2 justify-center">
            <FdhActionButton
              variant="edit"
              size="sm"
              onClick={() => openEditDialog(row)}
            >
              Edit
            </FdhActionButton>
            <FdhActionButton
              variant="delete"
              size="sm"
              onClick={() => openDeleteDialog(row)}
            >
              Delete
            </FdhActionButton>
          </div>
        </ApprovalGuardedActions>
      ),
    },
  ];

  return (
    <>
    <TablePageCard
      title={
        <div>
          <div>{translate("accountCategories.title")}</div>
          <p className="mt-1 text-sm text-muted-foreground font-normal">
            {translate("accountCategories.subtitle")}
          </p>
        </div>
      }
      controls={
        <>
          <Button variant="outline" size="sm" className="text-muted-foreground" onClick={() => refetch()}>
            Refresh
          </Button>
          <Button size="sm" onClick={openAddDialog}>
            <Plus className="mr-2 h-4 w-4" />
            {translate("accountCategories.addCategory")}
          </Button>
        </>
      }
      error={error?.message}
    >
      <DataTable<AccountCategory>
        data={rows}
        columns={columns}
        searchableKeys={["category"]}
        initialSortKey="category"
        pageSize={10}
        searchPlaceholder="Search categories"
        showRowNumbers
        rowNumberHeader="#"
      />
    </TablePageCard>

      {/* Add Category Dialog */}
      <Dialog open={isAddDialogOpen} onOpenChange={setIsAddDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {translate("accountCategories.addCategory")}
            </DialogTitle>
            <DialogDescription>
              Enter the account category number (e.g., 1000, 2000, 3000)
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="category">
                {translate("accountCategories.columns.category")}
              </Label>
              <Input
                id="category"
                placeholder={translate("accountCategories.categoryPlaceholder")}
                value={categoryInput}
                onChange={(e) => setCategoryInput(e.target.value)}
              />
            </div>

            <div className="space-y-2">
            <Label htmlFor="add-category-name">
              Category Name
            </Label>
            <Input
              id="add-category-name"
              placeholder="Enter category name"
              value={addCategoryNameInput}
              onChange={(e) => setAddCategoryNameInput(e.target.value)}
            />
          </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="daily-limit">{translate("accountCategories.columns.dailyLimit")}</Label>
                <Input
                  id="daily-limit"
                  type="number"
                  value={dailyLimit}
                  onChange={(e) => setDailyLimit(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="weekly-limit">{translate("accountCategories.columns.weeklyLimit")}</Label>
                <Input
                  id="weekly-limit"
                  type="number"
                  value={weeklyLimit}
                  onChange={(e) => setWeeklyLimit(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="monthly-limit">{translate("accountCategories.columns.monthlyLimit")}</Label>
                <Input
                  id="monthly-limit"
                  type="number"
                  value={monthlyLimit}
                  onChange={(e) => setMonthlyLimit(e.target.value)}
                />
              </div>
            </div>
            <div className="flex items-center space-x-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsAddDialogOpen(false)}
                disabled={creating}
              >
                Cancel
              </Button>
              <Button onClick={handleCreate} disabled={creating}>
                {creating ? "Creating..." : "Create"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Edit Category Dialog */}
      <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {translate("accountCategories.editCategory")}
            </DialogTitle>
            <DialogDescription>
              Update the account category information
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="edit-category">
                {translate("accountCategories.columns.category")}
              </Label>
              <Input
                id="edit-category"
                placeholder={translate("accountCategories.categoryPlaceholder")}
                value={categoryInput}
                onChange={(e) => setCategoryInput(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="edit-category-name">
                Category Name
              </Label>
              <Input
                id="edit-category-name"
                placeholder="Enter category name"
                value={categoryNameInput}
                onChange={(e) => setCategoryNameInput(e.target.value)}
              />
            </div>
              <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="edit-daily-limit">{translate("accountCategories.columns.dailyLimit")}</Label>
                <Input
                  id="edit-daily-limit"
                  type="number"
                  value={dailyLimit}
                  onChange={(e) => setDailyLimit(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-weekly-limit">{translate("accountCategories.columns.weeklyLimit")}</Label>
                <Input
                  id="edit-weekly-limit"
                  type="number"
                  value={weeklyLimit}
                  onChange={(e) => setWeeklyLimit(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-monthly-limit">{translate("accountCategories.columns.monthlyLimit")}</Label>
                <Input
                  id="edit-monthly-limit"
                  type="number"
                  value={monthlyLimit}
                  onChange={(e) => setMonthlyLimit(e.target.value)}
                />
              </div>
            </div>
            <div className="flex items-center space-x-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsEditDialogOpen(false)}
                disabled={updating}
              >
                Cancel
              </Button>
              <Button onClick={handleEdit} disabled={updating}>
                {updating ? "Updating..." : "Update"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <AlertDialog
        open={isDeleteDialogOpen}
        onOpenChange={setIsDeleteDialogOpen}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {translate("accountCategories.deleteCategory")}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {translate("accountCategories.confirmDelete")}
              <br />
              <span className="font-semibold">
                {selectedCategory?.category}
              </span>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              disabled={deleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleting ? "Deleting..." : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

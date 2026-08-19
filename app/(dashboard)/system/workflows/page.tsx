"use client";

import { gql, useQuery } from "@apollo/client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { TablePageCard } from "@/components/ui/table-page-card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { COMMON_TABLE_HEADERS, DataTable, type DataTableColumn } from "@/components/data-table";
import { useI18n } from "@/components/providers/i18n-provider";
import { translateStatusOneWord } from "@/lib/utils";
import { RowActionsMenu } from "@/components/ui/row-actions-menu";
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
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

import {
  Plus,
} from "lucide-react";
import { StatusBadge } from "@/components/ui/status-badge";

import { useRouter } from "next/navigation";
import { toast } from "sonner";

const WORKFLOWS_QUERY = gql`
  query Workflows($page: Int, $limit: Int, $isActive: Boolean) {
    workflows(page: $page, limit: $limit, isActive: $isActive) {
      workflows {
        id
        name
        description
        isActive
        version
        createdAt
        updatedAt
        screenPages {
          id
          page {
            id
            name
            screen {
              name
              context
            }
          }
        }
      }
      total
    }
  }
`;

const DELETE_WORKFLOW = gql`
  mutation DeleteWorkflow($id: ID!) {
    deleteWorkflow(id: $id)
  }
`;

const CREATE_WORKFLOW = gql`
  mutation CreateWorkflow($input: CreateWorkflowInput!) {
    createWorkflow(input: $input) {
      id
      name
    }
  }
`;

const UPDATE_WORKFLOW = gql`
  mutation UpdateWorkflow($id: ID!, $input: UpdateWorkflowInput!) {
    updateWorkflow(id: $id, input: $input) {
      id
      name
      description
      isActive
    }
  }
`;

export default function WorkflowsPage() {
  const { translate } = useI18n();
  const router = useRouter();
  const [filterActive, setFilterActive] = useState<boolean | undefined>(undefined);
  
  // Dialog state
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingWorkflow, setEditingWorkflow] = useState<any>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [isActive, setIsActive] = useState(true);

  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<
    { id: string; name: string } | null
  >(null);

  const { data, loading, error, refetch } = useQuery(WORKFLOWS_QUERY, {
    variables: {
      page: 1,
      limit: 100,
      isActive: filterActive,
    },
  });

  const [deleteWorkflow] = useApprovalMutation(DELETE_WORKFLOW, {
    checkSuccess: (data) => data?.deleteWorkflow === true,
    successMessage: "common.messages.deletedSuccessfully",
    onSuccess: () => refetch(),
    onApprovalRequired: () => refetch(),
  });

  const [createWorkflow, { loading: creating }] = useApprovalMutation(CREATE_WORKFLOW, {
    checkSuccess: (data) => !!data?.createWorkflow,
    successMessage: "common.messages.createdSuccessfully",
    onSuccess: (data) => {
      router.push(`/system/workflows/${data.createWorkflow.id}`);
    },
    onApprovalRequired: () => {
      handleCloseDialog();
      refetch();
    },
  });

  const [updateWorkflow, { loading: updating }] = useApprovalMutation(UPDATE_WORKFLOW, {
    checkSuccess: (data) => !!data?.updateWorkflow,
    successMessage: "common.messages.updatedSuccessfully",
    onSuccess: () => { handleCloseDialog(); refetch(); },
    onApprovalRequired: () => { handleCloseDialog(); refetch(); },
  });

  const workflows = data?.workflows?.workflows || [];
  const total = data?.workflows?.total || 0;

  const rows = workflows as any[];

  const columns: DataTableColumn<any>[] = [
    {
      id: "name",
      header: COMMON_TABLE_HEADERS.name,
      accessor: (row) => <p className="font-medium">{row.name}</p>,
      sortKey: "name",
    },
    {
      id: "description",
      header: COMMON_TABLE_HEADERS.description,
      accessor: (row) => (
        <p className="text-sm text-muted-foreground truncate max-w-xs">
          {row.description || "—"}
        </p>
      ),
    },
    {
      id: "status",
      header: COMMON_TABLE_HEADERS.status,
      accessor: (row) => (
        <StatusBadge
          status={row.isActive ? "ACTIVE" : "INACTIVE"}
          label={translateStatusOneWord(row.isActive ? "ACTIVE" : "INACTIVE", translate, row.isActive ? "ACTIVE" : "INACTIVE")}
        />
      ),
      sortKey: "isActive",
      alignCenter: true,
    },
    {
      id: "version",
      header: COMMON_TABLE_HEADERS.version,
      accessor: (row) => <Badge variant="outline">v{row.version}</Badge>,
      sortKey: "version",
    },
    {
      id: "attachedTo",
      header: COMMON_TABLE_HEADERS.attachedTo,
      accessor: (row) =>
        row.screenPages?.length > 0 ? (
          <div className="flex flex-col gap-1">
            {row.screenPages.slice(0, 2).map((sp: any) => (
              <Badge key={sp.id} variant="outline" className="text-xs">
                {sp.page.screen.name} / {sp.page.name}
              </Badge>
            ))}
            {row.screenPages.length > 2 && (
              <span className="text-xs text-muted-foreground">
                {translate("workflows.more").replace("{count}", (row.screenPages.length - 2).toString())}
              </span>
            )}
          </div>
        ) : (
          <span className="text-sm text-muted-foreground">{translate("workflows.notAttached")}</span>
        ),
    },
    {
      id: "actions",
      header: COMMON_TABLE_HEADERS.actions,
      accessor: (row) => (
        <RowActionsMenu actions={[
          { label: translate("common.actions.viewDetails"), onClick: () => router.push(`/system/workflows/${row.id}`) },
          { label: translate("common.actions.edit"), onClick: () => handleOpenDialog(row) },
          { label: translate("common.actions.clone"), onClick: () => toast("Clone functionality coming soon") },
          { label: translate("common.actions.delete"), variant: "delete", onClick: () => handleDelete(row.id, row.name) },
        ]} />
      ),
      alignCenter: true,
    },
  ];

  const handleOpenDialog = (workflow?: any) => {
    if (workflow) {
      setEditingWorkflow(workflow);
      setName(workflow.name);
      setDescription(workflow.description || "");
      setIsActive(workflow.isActive);
    } else {
      setEditingWorkflow(null);
      setName("");
      setDescription("");
      setIsActive(true);
    }
    setDialogOpen(true);
  };

  const handleCloseDialog = () => {
    setDialogOpen(false);
    setEditingWorkflow(null);
    setName("");
    setDescription("");
    setIsActive(true);
  };

  const handleSubmit = async () => {
    if (!name.trim()) {
      toast.error(translate("workflows.validation.pleaseEnterName"));
      return;
    }

    if (editingWorkflow) {
      await updateWorkflow({
        variables: {
          id: editingWorkflow.id,
          input: {
            name,
            description,
            isActive,
          },
        },
      });
    } else {
      await createWorkflow({
        variables: {
          input: {
            name,
            description,
            isActive,
          },
        },
      });
    }
  };

  const handleDelete = (id: string, name: string) => {
    setDeleteTarget({ id, name });
    setDeleteDialogOpen(true);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    await deleteWorkflow({ variables: { id: deleteTarget.id } });
    setDeleteDialogOpen(false);
    setDeleteTarget(null);
  };

  return (
    <>
      <TablePageCard
        title={translate("workflows.title")}
        controls={
          <Button onClick={() => handleOpenDialog()}>
            <Plus className="h-4 w-4 mr-2" />
            {`${translate("common.actions.new")} ${translate("common.entities.workflow")}`}
          </Button>
        }
        error={error?.message}
      >
        {/* Filters */}
        <div className="flex gap-2 mb-6">
          <Button
            variant={filterActive === undefined ? "default" : "outline"}
            size="sm"
            onClick={() => setFilterActive(undefined)}
          >
            {translate("workflows.filters.all")}
          </Button>
          <Button
            variant={filterActive === true ? "default" : "outline"}
            size="sm"
            onClick={() => setFilterActive(true)}
          >
            {translate("workflows.filters.active")}
          </Button>
          <Button
            variant={filterActive === false ? "default" : "outline"}
            size="sm"
            onClick={() => setFilterActive(false)}
          >
            {translate("workflows.filters.inactive")}
          </Button>
        </div>

        {/* Empty State */}
        {rows.length === 0 && (
          <div className="text-center py-12">
            <div className="text-6xl mb-4">🔄</div>
            <div className="text-muted-foreground mb-4">
              {translate("workflows.emptyState")}
            </div>
            <Button onClick={() => handleOpenDialog()}>
              <Plus className="h-4 w-4 mr-2" />
              {`${translate("common.actions.createFirst")} ${translate("common.entities.workflow")}`}
            </Button>
          </div>
        )}

        {/* Workflows Table */}
        {rows.length > 0 && (
          <DataTable<any>
            data={rows}
            columns={columns}
            searchableKeys={["name", "description"]}
            initialSortKey="name"
            pageSize={10}
            searchPlaceholder={translate("workflows.searchPlaceholder")}
            showRowNumbers
            rowNumberHeader={COMMON_TABLE_HEADERS.index}
          />
        )}

        {/* Results Summary */}
      </TablePageCard>

      {/* Create/Edit Workflow Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>
              {editingWorkflow ? translate("workflows.dialogs.createEdit.editTitle") : translate("workflows.dialogs.createEdit.createTitle")}
            </DialogTitle>
            <DialogDescription>
              {editingWorkflow
                ? translate("workflows.dialogs.createEdit.editDescription")
                : translate("workflows.dialogs.createEdit.createDescription")}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            {/* Workflow Name */}
            <div className="space-y-2">
              <Label htmlFor="name">{translate("workflows.dialogs.createEdit.nameLabel")}</Label>
              <Input
                id="name"
                placeholder={translate("workflows.dialogs.createEdit.namePlaceholder")}
                value={name}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setName(e.target.value)
                }
              />
            </div>

            {/* Description */}
            <div className="space-y-2">
              <Label htmlFor="description">{translate("workflows.dialogs.createEdit.descriptionLabel")}</Label>
              <Textarea
                id="description"
                placeholder={translate("workflows.dialogs.createEdit.descriptionPlaceholder")}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={4}
              />
            </div>

            {/* Active Status */}
            <div className="flex items-center space-x-2">
              <Switch
                id="active"
                checked={isActive}
                onCheckedChange={setIsActive}
              />
              <Label htmlFor="active">{translate("workflows.dialogs.createEdit.activeLabel")}</Label>
            </div>

            {!editingWorkflow && (
              <div className="p-3 bg-muted rounded-lg">
                <p className="text-sm text-muted-foreground">
                  💡 {translate("workflows.dialogs.createEdit.hint")}
                </p>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={handleCloseDialog}
              disabled={creating || updating}
            >
              {translate("common.actions.cancel")}
            </Button>
            <Button
              onClick={handleSubmit}
              disabled={creating || updating || !name.trim()}
            >
              {creating || updating
                ? editingWorkflow
                  ? translate("common.state.updating")
                  : translate("common.state.creating")
                : editingWorkflow
                ? `${translate("common.actions.update")} ${translate("common.entities.workflow")}`
                : `${translate("common.actions.create")} ${translate("common.entities.workflow")}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{translate("workflows.dialogs.delete.title")}</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget
                ? translate("workflows.dialogs.delete.confirmWithTarget").replace("{name}", deleteTarget.name)
                : translate("workflows.dialogs.delete.confirmGeneric")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setDeleteTarget(null)}>
              {translate("common.actions.cancel")}
            </AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={confirmDelete}
            >
              {translate("common.actions.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

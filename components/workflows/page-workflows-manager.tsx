"use client";

import { gql, useQuery, useMutation } from "@apollo/client";
import { useState } from "react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/ui/status-badge";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/components/providers/i18n-provider";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Plus, ExternalLink } from "lucide-react";
import { RowActionsMenu } from "@/components/ui/row-actions-menu";
import { DataTable, COMMON_TABLE_HEADERS, type DataTableColumn } from "@/components/data-table";
import Link from "next/link";
import { toast } from "sonner";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from "@dnd-kit/core";
import { arrayMove, sortableKeyboardCoordinates } from "@dnd-kit/sortable";

const PAGE_WORKFLOWS_QUERY = gql`
  query PageWorkflows($pageId: ID!) {
    pageWorkflows(pageId: $pageId) {
      id
      order
      isActive
      configOverride
      workflow {
        id
        name
        description
        version
        isActive
      }
    }
  }
`;

const ALL_WORKFLOWS_QUERY = gql`
  query AllWorkflows {
    workflows(limit: 100, isActive: true) {
      workflows {
        id
        name
        description
      }
    }
  }
`;

const ATTACH_WORKFLOW = gql`
  mutation AttachWorkflow($input: AttachWorkflowToPageInput!) {
    attachWorkflowToPage(input: $input) {
      id
    }
  }
`;

const DETACH_WORKFLOW = gql`
  mutation DetachWorkflow($id: ID!) {
    detachWorkflowFromPage(id: $id)
  }
`;

const REORDER_WORKFLOWS = gql`
  mutation ReorderPageWorkflows($pageId: ID!, $workflowIds: [ID!]!) {
    reorderPageWorkflows(pageId: $pageId, workflowIds: $workflowIds) {
      id
      order
    }
  }
`;

export function PageWorkflowsManager({ pageId }: { pageId: string }) {
  const { translate } = useI18n();
  const [attachDialogOpen, setAttachDialogOpen] = useState(false);
  const [selectedWorkflowId, setSelectedWorkflowId] = useState("");

  const [detachDialogOpen, setDetachDialogOpen] = useState(false);
  const [detachTarget, setDetachTarget] = useState<
    { id: string; name: string } | null
  >(null);

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const { data, loading, error, refetch } = useQuery(PAGE_WORKFLOWS_QUERY, {
    variables: { pageId },
  });

  const { data: allWorkflowsData } = useQuery(ALL_WORKFLOWS_QUERY);

  const [attachWorkflow, { loading: attaching }] = useMutation(ATTACH_WORKFLOW, {
    onCompleted: () => {
      refetch();
      setAttachDialogOpen(false);
      setSelectedWorkflowId("");
    },
    onError: (error) => {
      toast.error(error.message);
    },
  });

  const [detachWorkflow] = useMutation(DETACH_WORKFLOW, {
    onCompleted: () => refetch(),
  });

  const [reorderWorkflows] = useMutation(REORDER_WORKFLOWS, {
    onError: (error) => {
      toast.error("Failed to reorder: " + error.message);
      refetch();
    },
  });

  const pageWorkflows = data?.pageWorkflows || [];
  const allWorkflows = allWorkflowsData?.workflows?.workflows || [];

  // Filter out workflows that are already attached
  const attachedWorkflowIds = pageWorkflows.map((pw: any) => pw.workflow.id);
  const availableWorkflows = allWorkflows.filter(
    (w: any) => !attachedWorkflowIds.includes(w.id)
  );

  const handleAttach = async () => {
    if (!selectedWorkflowId) {
      toast.error("Please select a workflow");
      return;
    }

    const maxOrder = pageWorkflows.reduce((max: number, pw: any) => Math.max(max, pw.order ?? 0), 0);

    await attachWorkflow({
      variables: {
        input: {
          pageId,
          workflowId: selectedWorkflowId,
          order: maxOrder + 1,
        },
      },
    });
  };

  const handleDetach = (id: string, name: string) => {
    setDetachTarget({ id, name });
    setDetachDialogOpen(true);
  };

  const confirmDetach = async () => {
    if (!detachTarget) return;
    await detachWorkflow({ variables: { id: detachTarget.id } });
    setDetachDialogOpen(false);
    setDetachTarget(null);
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;

    if (!over || active.id === over.id) {
      return;
    }

    const oldIndex = pageWorkflows.findIndex((pw: any) => pw.id === active.id);
    const newIndex = pageWorkflows.findIndex((pw: any) => pw.id === over.id);

    const reordered = arrayMove(pageWorkflows, oldIndex, newIndex);

    await reorderWorkflows({
      variables: {
        pageId,
        workflowIds: reordered.map((pw: any) => pw.id),
      },
    });

    refetch();
  };

  const columns: DataTableColumn<any>[] = [
    {
      id: "workflow",
      header: translate("common.table.columns.workflow"),
      accessor: (pageWorkflow: any) => (
        <div className="flex items-center gap-2">
          <p className="font-medium">{pageWorkflow.workflow.name}</p>
          <Link href={`/system/workflows/${pageWorkflow.workflow.id}`} target="_blank">
            <ExternalLink className="h-3 w-3 text-muted-foreground" />
          </Link>
        </div>
      ),
    },
    {
      id: "status",
      header: COMMON_TABLE_HEADERS.status,
      accessor: (pageWorkflow: any) => (
        <div className="flex justify-center">
          <StatusBadge status={pageWorkflow.isActive ? "ACTIVE" : "INACTIVE"} />
        </div>
      ),
      alignCenter: true,
    },
    {
      id: "version",
      header: COMMON_TABLE_HEADERS.version,
      accessor: (pageWorkflow: any) => (
        <div className="flex justify-center">
          <Badge variant="outline">v{pageWorkflow.workflow.version}</Badge>
        </div>
      ),
      alignCenter: true,
    },
    {
      id: "actions",
      header: COMMON_TABLE_HEADERS.actions,
      accessor: (pageWorkflow: any) => (
        <RowActionsMenu actions={[
          { label: "Detach", onClick: () => handleDetach(pageWorkflow.id, pageWorkflow.workflow.name) },
        ]} />
      ),
      alignCenter: true,
    },
  ];

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <div>
          <CardTitle>Attached Workflows</CardTitle>
          <p className="text-sm text-muted-foreground mt-1">
            Workflows define what happens when users interact with this page
          </p>
        </div>
        <Button
          onClick={() => setAttachDialogOpen(true)}
          size="sm"
          className="w-full sm:w-auto"
        >
          <Plus className="h-4 w-4 mr-2" />
          {`${translate("common.actions.attach")} ${translate("common.entities.workflow")}`}
        </Button>
      </CardHeader>
      <CardContent>
        {loading && (
          <div className="text-center py-8 text-muted-foreground">
            Loading workflows...
          </div>
        )}

        {error && (
          <div className="text-center py-8 text-destructive">
            Error loading workflows: {error.message}
          </div>
        )}

        {!loading && !error && pageWorkflows.length === 0 && (
          <div className="text-center py-12">
            <div className="text-4xl mb-4">🔄</div>
            <div className="text-muted-foreground mb-4">
              No workflows attached yet
            </div>
            <Button
              onClick={() => setAttachDialogOpen(true)}
              size="sm"
              className="w-full sm:w-auto"
            >
              <Plus className="h-4 w-4 mr-2" />
              {`${translate("common.actions.attachFirst")} ${translate("common.entities.workflow")}`}
            </Button>
          </div>
        )}

        {!loading && !error && pageWorkflows.length > 0 && (
          <div className="border rounded-lg">
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={handleDragEnd}
            >
              <DataTable
                data={pageWorkflows}
                columns={columns}
                searchableKeys={["workflow.name"]}
                searchPlaceholder="Search workflows..."
                showRowNumbers
                pageSize={100}
                sortable={{
                  ids: pageWorkflows.map((pw: any) => pw.id),
                  onDragEnd: handleDragEnd,
                  rowId: (row: any) => row.id,
                }}
              />
            </DndContext>
          </div>
        )}
      </CardContent>

      {/* Attach Workflow Dialog */}
      <Dialog open={attachDialogOpen} onOpenChange={setAttachDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Attach Workflow</DialogTitle>
            <DialogDescription>
              Select a workflow to attach to this page
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            {availableWorkflows.length === 0 ? (
              <div className="text-center py-6">
                <p className="text-muted-foreground mb-4">
                  No workflows available. All active workflows are already attached.
                </p>
                <Link href="/system/workflows/new" target="_blank">
                  <Button variant="default" size="sm">
                    Create New Workflow
                  </Button>
                </Link>
              </div>
            ) : (
              <div className="space-y-2">
                <Label htmlFor="workflow">Select Workflow</Label>
                <Select
                  value={selectedWorkflowId}
                  onValueChange={setSelectedWorkflowId}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Choose a workflow" />
                  </SelectTrigger>
                  <SelectContent>
                    {availableWorkflows.map((workflow: any) => (
                      <SelectItem key={workflow.id} value={workflow.id}>
                        <div>
                          <p className="font-medium">{workflow.name}</p>
                          {workflow.description && (
                            <p className="text-xs text-muted-foreground">
                              {workflow.description}
                            </p>
                          )}
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setAttachDialogOpen(false)}
              disabled={attaching}
            >
              {translate("common.actions.cancel")}
            </Button>
            <Button
              onClick={handleAttach}
              disabled={attaching || !selectedWorkflowId}
              className="w-full sm:w-auto"
            >
              {attaching
                ? translate("common.state.creating")
                : `${translate("common.actions.attach")} ${translate("common.entities.workflow")}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={detachDialogOpen} onOpenChange={setDetachDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Detach workflow</AlertDialogTitle>
            <AlertDialogDescription>
              {detachTarget
                ? `Are you sure you want to detach "${detachTarget.name}" from this page?`
                : "Are you sure you want to detach this workflow from this page?"}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setDetachTarget(null)}>
              {translate("common.actions.cancel")}
            </AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={confirmDetach}
            >
              Detach
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}

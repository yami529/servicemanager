"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
    Plus,
    HelpCircle,
    RefreshCw,
    GripVertical
} from "lucide-react";
import { gql, useQuery, useMutation } from "@apollo/client";

import { Button } from "@/components/ui/button";
import { DataTable, type DataTableColumn } from "@/components/data-table";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/ui/status-badge";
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
import { useI18n } from "@/components/providers/i18n-provider";
import { FdhActionButton } from "@/components/ui/fdh-action-button";
import { TablePageCard } from "@/components/ui/table-page-card";

interface FAQ {
    id: string;
    question: string;
    answer: string;
    category: string | null;
    isActive: boolean;
    order: number;
    createdAt: string;
    updatedAt: string;
}

const GET_FAQS = gql`
  query GetFAQs {
    faqs {
      id
      question
      answer
      category
      isActive
      order
      createdAt
      updatedAt
    }
  }
`;

const DELETE_FAQ = gql`
  mutation DeleteFAQ($id: ID!) {
    deleteFAQ(id: $id)
  }
`;

export default function FAQsPage() {
    const router = useRouter();
    const { translate } = useI18n();
    const [deleteTarget, setDeleteTarget] = React.useState<FAQ | null>(null);

    const { data, loading, error, refetch } = useQuery<{ faqs: FAQ[] }>(GET_FAQS);

    const [deleteFAQ, { loading: deleting }] = useMutation(DELETE_FAQ, {
        onCompleted: () => {
            toast.success(translate("common.toasts.deleteSuccess") || "FAQ deleted successfully");
            setDeleteTarget(null);
            refetch();
        },
        onError: (err) => {
            toast.error(`${translate("common.toasts.deleteFailed") || "Failed to delete"}: ${err.message}`);
        },
    });

    const faqs = data?.faqs || [];

    const columns: DataTableColumn<FAQ>[] = [
        {
            id: "order",
            header: "#",
            accessor: (row) => (
                <div className="flex items-center gap-2">
                    <GripVertical className="w-4 h-4 text-muted-foreground/30 cursor-grab" />
                    <span className="text-xs font-mono text-muted-foreground">{row.order}</span>
                </div>
            ),
            width: "60px",
        },
        {
            id: "question",
            header: translate("common.table.columns.question"),
            sortKey: "question",
            accessor: (row) => (
                <div className="flex flex-col gap-0.5 max-w-[400px]">
                    <span className="font-medium text-sm line-clamp-1">{row.question}</span>
                    <span className="text-xs text-muted-foreground line-clamp-1">
                        {row.answer.replace(/<[^>]*>?/gm, '')}
                    </span>
                </div>
            ),
        },
        {
            id: "category",
            header: translate("common.table.columns.category"),
            sortKey: "category",
            accessor: (row) => (
                <Badge variant="outline" className="text-[10px] uppercase tracking-wider px-1.5 h-5 bg-muted/50 border-muted">
                    {row.category || "General"}
                </Badge>
            ),
            alignCenter: true,
        },
        {
            id: "status",
            header: translate("common.table.columns.status"),
            sortKey: "isActive",
            accessor: (row) => (
                <StatusBadge
                    status={row.isActive ? "ACTIVE" : "INACTIVE"}
                    label={row.isActive ? translate("common.status.active") : translate("common.status.inactive")}
                />
            ),
            alignCenter: true,
        },
        {
            id: "actions",
            header: translate("common.table.columns.actions"),
            accessor: (row) => (
                <div className="flex gap-2 justify-center">
                    <FdhActionButton
                        variant="edit"
                        size="sm"
                        onClick={() => router.push(`/customer-care/faqs/${row.id}`)}
                    >
                        {translate("common.actions.edit")}
                    </FdhActionButton>
                    <FdhActionButton
                        variant="delete"
                        size="sm"
                        onClick={() => setDeleteTarget(row)}
                    >
                        {translate("common.actions.delete")}
                    </FdhActionButton>
                </div>
            ),
            alignCenter: true,
        },
    ];

    return (
        <>
            <TablePageCard
                title={
                    <span className="flex items-center gap-2">
                        <HelpCircle className="w-5 h-5 text-[#f59e0b]" />
                        {translate("sidebar.faqs")}
                    </span>
                }
                controls={
                    <>
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={() => refetch()}
                            className="h-9 px-3"
                        >
                            <RefreshCw className={`w-4 h-4 mr-2 ${loading ? "animate-spin" : ""}`} />
                            {translate("common.actions.refresh")}
                        </Button>
                        <FdhActionButton
                            variant="submit"
                            icon={<Plus className="size-4" />}
                            onClick={() => router.push("/customer-care/faqs/new")}
                            className="h-9"
                        >
                            {translate("common.actions.add")}
                        </FdhActionButton>
                    </>
                }
                error={error?.message}
            >
                <DataTable
                    columns={columns}
                    data={faqs}
                    searchPlaceholder="Search FAQs by question..."
                    searchableKeys={["question", "category"]}
                />
            </TablePageCard>

            <AlertDialog open={!!deleteTarget} onOpenChange={() => setDeleteTarget(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>{translate("common.actions.confirm")}</AlertDialogTitle>
                        <AlertDialogDescription>
                            Are you sure you want to delete this FAQ? This action cannot be undone and it will be removed from all mobile clients.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={deleting}>{translate("common.actions.cancel")}</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={() => deleteTarget && deleteFAQ({ variables: { id: deleteTarget.id } })}
                            disabled={deleting}
                            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                        >
                            {deleting ? (
                                <>
                                    <RefreshCw className="w-4 h-4 mr-2 animate-spin" />
                                    {translate("common.state.deleting") || "Deleting..."}
                                </>
                            ) : (
                                translate("common.actions.delete")
                            )}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </>
    );
}

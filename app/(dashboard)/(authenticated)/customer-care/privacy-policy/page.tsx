"use client";

import { useState } from "react";
import { useQuery, useMutation, gql } from "@apollo/client";
import { format } from "date-fns";
import { FileText, Upload, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { useI18n } from "@/components/providers/i18n-provider";
import { Button } from "@/components/ui/button";
import { FdhActionButton } from "@/components/ui/fdh-action-button";
import { StatusBadge } from "@/components/ui/status-badge";
import { DataTable, type DataTableColumn } from "@/components/data-table";
import { PrivacyUploadDialog } from "@/components/customer-care/privacy-upload-dialog";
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
import { TablePageCard } from "@/components/ui/table-page-card";

const GET_PRIVACY_POLICIES = gql`
  query GetPrivacyPolicies {
    privacyPolicies {
      id
      filename
      url
      sizeBytes
      createdAt
      createdBy {
        name
        email
      }
      isPublished
      isArchived
      publishedAt
    }
  }
`;

const PUBLISH_PRIVACY_POLICY = gql`
  mutation PublishPrivacyPolicy($id: ID!) {
    publishPrivacyPolicy(id: $id) {
      id
      isPublished
      isArchived
      publishedAt
    }
  }
`;

interface PrivacyPolicy {
    id: string;
    filename: string;
    url: string;
    sizeBytes: string;
    createdAt: string;
    createdBy?: {
        name: string;
        email: string;
    };
    isPublished: boolean;
    isArchived: boolean;
    publishedAt?: string;
}

export default function PrivacyPolicyPage() {
    useI18n();
    const [isUploadOpen, setIsUploadOpen] = useState(false);
    const [publishTarget, setPublishTarget] = useState<{ id: string; filename: string } | null>(null);

    const { data, loading, error, refetch } = useQuery<{ privacyPolicies: PrivacyPolicy[] }>(GET_PRIVACY_POLICIES);

    const [publishPrivacyPolicy, { loading: publishing }] = useMutation(PUBLISH_PRIVACY_POLICY, {
        onCompleted: () => {
            toast.success("Privacy policy published and notifications sent");
            refetch();
        },
        onError: (err) => toast.error(err.message),
    });

    const handlePublish = (id: string, filename: string) => {
        setPublishTarget({ id, filename });
    };

    const confirmPublish = async () => {
        if (!publishTarget) return;
        try {
            await publishPrivacyPolicy({ variables: { id: publishTarget.id } });
        } finally {
            setPublishTarget(null);
        }
    };

    const columns: DataTableColumn<PrivacyPolicy>[] = [
        {
            id: "status",
            header: "Status",
            sortKey: "isPublished",
            accessor: (row) => (
                <div className="flex justify-center">
                    {row.isPublished ? (
                        <StatusBadge status="ACTIVE" label="Active" tone="success" />
                    ) : row.isArchived ? (
                        <StatusBadge status="ARCHIVED" label="Archived" tone="neutral" />
                    ) : (
                        <StatusBadge status="DRAFT" label="Draft" tone="info" />
                    )}
                </div>
            ),
            alignCenter: true,
            width: "100px",
        },
        {
            id: "filename",
            header: "Filename",
            sortKey: "filename",
            accessor: (row) => (
                <div className="flex items-center gap-2 font-medium">
                    <FileText className="h-4 w-4 text-blue-500" />
                    {row.filename}
                </div>
            ),
        },
        {
            id: "uploadedBy",
            header: "Uploaded By",
            accessor: (row) => (
                <div className="flex flex-col">
                    <span className="text-sm font-medium">{row.createdBy?.name || "System"}</span>
                    <span className="text-xs text-muted-foreground">{row.createdBy?.email}</span>
                </div>
            )
        },
        {
            id: "createdAt",
            header: "Date Uploaded",
            sortKey: "createdAt",
            accessor: (row) => format(new Date(row.createdAt), "PPP p"),
        },
        {
            id: "publishedAt",
            header: "Published Date",
            sortKey: "publishedAt",
            accessor: (row) => row.publishedAt ? format(new Date(row.publishedAt), "PPP p") : "-",
        },
        {
            id: "actions",
            header: "Actions",
            accessor: (row) => (
                <div className="flex gap-2 justify-center">
                    <FdhActionButton
                        variant="view"
                        size="sm"
                        asChild
                    >
                        <a href={row.url} target="_blank" rel="noopener noreferrer">
                            View
                        </a>
                    </FdhActionButton>
                    {!row.isPublished && !row.isArchived && (
                        <FdhActionButton
                            variant="warning"
                            size="sm"
                            onClick={() => handlePublish(row.id, row.filename)}
                            disabled={publishing}
                        >
                            Publish
                        </FdhActionButton>
                    )}
                </div>
            ),
            alignCenter: true,
        },
    ];

    const policies = data?.privacyPolicies || [];

    return (
        <>
            <TablePageCard
                title="Privacy Policy"
                controls={
                    <>
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={() => refetch()}
                            className="h-9 px-3"
                        >
                            <RefreshCw className={`w-4 h-4 mr-2 ${loading ? "animate-spin" : ""}`} />
                            Refresh
                        </Button>
                        <FdhActionButton
                            variant="submit"
                            onClick={() => setIsUploadOpen(true)}
                        >
                            <Upload className="w-4 h-4 mr-2" />
                            Upload New Version
                        </FdhActionButton>
                    </>
                }
                error={error?.message}
            >
                <DataTable
                    columns={columns}
                    data={policies}
                    searchPlaceholder="Search files..."
                    searchableKeys={["filename"]}
                />
            </TablePageCard>

            <PrivacyUploadDialog
                open={isUploadOpen}
                onOpenChange={setIsUploadOpen}
                onSuccess={() => refetch()}
            />

            <AlertDialog open={!!publishTarget} onOpenChange={(open) => !open && setPublishTarget(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Publish Privacy Policy</AlertDialogTitle>
                        <AlertDialogDescription>
                            Are you sure you want to publish <strong>{publishTarget?.filename}</strong>?
                            <br /><br />
                            This version will become the active privacy policy for all mobile banking users. This action will notify all active users via push notification.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={publishing}>Cancel</AlertDialogCancel>
                        <AlertDialogAction asChild>
                            <FdhActionButton variant="submit" onClick={confirmPublish} disabled={publishing}>
                                {publishing ? (
                                    <>
                                        <RefreshCw className="w-4 h-4 mr-2 animate-spin" />
                                        Publishing...
                                    </>
                                ) : (
                                    "Publish"
                                )}
                            </FdhActionButton>
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </>
    );
}

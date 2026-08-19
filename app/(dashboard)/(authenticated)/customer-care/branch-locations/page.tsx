"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
    Plus,
    MapPin,
    RefreshCw
} from "lucide-react";
import { gql, useQuery, useMutation } from "@apollo/client";

import { Button } from "@/components/ui/button";
import { DataTable, type DataTableColumn, COMMON_TABLE_HEADERS } from "@/components/data-table";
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

interface BranchLocation {
    id: string;
    name: string;
    type: "BRANCH" | "ATM" | "BRANCH_AND_ATM";
    latitude: number;
    longitude: number;
    address: string | null;
    isActive: boolean;
    createdAt: string;
    updatedAt: string;
}

const GET_BRANCH_LOCATIONS = gql`
  query GetBranchLocations {
    branchLocations {
      id
      name
      type
      latitude
      longitude
      address
      isActive
      createdAt
      updatedAt
    }
  }
`;

const DELETE_BRANCH_LOCATION = gql`
  mutation DeleteBranchLocation($id: ID!) {
    deleteBranchLocation(id: $id)
  }
`;

export default function BranchLocationsPage() {
    const router = useRouter();
    const { translate } = useI18n();
    const [deleteTarget, setDeleteTarget] = React.useState<BranchLocation | null>(null);

    const { data, loading, error, refetch } = useQuery<{ branchLocations: BranchLocation[] }>(GET_BRANCH_LOCATIONS);

    const [deleteBranchLocation, { loading: deleting }] = useMutation(DELETE_BRANCH_LOCATION, {
        onCompleted: () => {
            toast.success(translate("common.toasts.deleteSuccess") || "Branch location deleted successfully");
            setDeleteTarget(null);
            refetch();
        },
        onError: (err) => {
            toast.error(`${translate("common.toasts.deleteFailed") || "Failed to delete"}: ${err.message}`);
        },
    });

    const locations = data?.branchLocations || [];

    const handleDelete = () => {
        if (deleteTarget) {
            deleteBranchLocation({ variables: { id: deleteTarget.id } });
        }
    };

    const formatCoordinates = (lat: number, lng: number) => {
        return `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
    };

    const formatDate = (dateString: string) => {
        if (!dateString) return "—";
        const date = new Date(dateString);
        if (isNaN(date.getTime())) return "—";
        return date.toLocaleDateString(undefined, {
            year: 'numeric',
            month: 'short',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit'
        });
    };

    const columns: DataTableColumn<BranchLocation>[] = [
        {
            id: "name",
            header: COMMON_TABLE_HEADERS.name,
            sortKey: "name",
            accessor: (row) => (
                <div className="flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-[#f59e0b]" />
                    <span className="font-medium text-sm line-clamp-1">{row.name}</span>
                </div>
            ),
        },
        {
            id: "type",
            header: COMMON_TABLE_HEADERS.type,
            sortKey: "type" as any,
            accessor: (row) => (
                <Badge variant="outline" className="font-semibold text-[10px] uppercase">
                    {row.type === "ATM" ? translate("common.status.atm") : row.type === "BRANCH_AND_ATM" ? "Branch & ATM" : translate("common.status.branch")}
                </Badge>
            ),
            alignCenter: true,
        },
        {
            id: "address",
            header: "Address",
            accessor: (row) => (
                <span className="text-xs text-muted-foreground line-clamp-1 max-w-[200px]">
                    {row.address || "—"}
                </span>
            ),
        },
        {
            id: "coordinates",
            header: COMMON_TABLE_HEADERS.location,
            accessor: (row) => (
                <code className="text-xs font-mono bg-muted px-2 py-0.5 rounded text-muted-foreground whitespace-nowrap">
                    {formatCoordinates(row.latitude, row.longitude)}
                </code>
            ),
        },
        {
            id: "status",
            header: COMMON_TABLE_HEADERS.status,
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
            id: "createdAt",
            header: COMMON_TABLE_HEADERS.created,
            sortKey: "createdAt" as any,
            accessor: (row) => (
                <span className="text-xs text-muted-foreground whitespace-nowrap">
                    {formatDate(row.createdAt)}
                </span>
            ),
            alignCenter: true,
        },
        {
            id: "actions",
            header: COMMON_TABLE_HEADERS.actions,
            accessor: (row) => (
                <div className="flex gap-2 justify-center">
                    <FdhActionButton
                        variant="edit"
                        size="sm"
                        onClick={() => router.push(`/customer-care/branch-locations/${row.id}`)}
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
                title={translate("sidebar.branchLocations")}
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
                            onClick={() => router.push("/customer-care/branch-locations/new")}
                            className="h-9"
                        >
                            {translate("common.actions.add")}
                        </FdhActionButton>
                    </>
                }
                error={error?.message}
            >
                <DataTable
                    data={locations}
                    columns={columns}
                    searchableKeys={["name", "address"]}
                    initialSortKey="name"
                    pageSize={10}
                    showRowNumbers
                    searchPlaceholder={translate("common.actions.searchPlaceholder") || "Search branches..."}
                    rowNumberHeader={COMMON_TABLE_HEADERS.index}
                />
            </TablePageCard>

            <AlertDialog open={!!deleteTarget} onOpenChange={() => setDeleteTarget(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>{translate("common.actions.delete")} Branch Location</AlertDialogTitle>
                        <AlertDialogDescription>
                            Are you sure you want to delete <strong>{deleteTarget?.name}</strong>?
                            <br /><br />
                            This action will permanently remove the branch from the system and mapping services.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={deleting}>
                            {translate("common.actions.cancel")}
                        </AlertDialogCancel>
                        <AlertDialogAction
                            onClick={handleDelete}
                            disabled={deleting}
                            className="bg-red-600 hover:bg-red-700 text-white"
                        >
                            {deleting ? translate("common.state.updating") : translate("common.actions.delete")}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </>
    );
}

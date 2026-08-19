"use client";

import { useState } from "react";
import { useQuery, gql, useMutation } from "@apollo/client";
import { useParams } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ArrowLeft, Power } from "lucide-react";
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
import { RowActionsMenu } from "@/components/ui/row-actions-menu";
import { DataTable, type DataTableColumn } from "@/components/data-table";

const GET_BENEFICIARIES = gql`
  query GetBeneficiaries($userId: ID!) {
    beneficiaries(userId: $userId) {
      id
      name
      beneficiaryType
      accountNumber
      externalBank {
        id
        name
        code
        type
      }
      externalBankType
      description
      isActive
      createdAt
      updatedAt
    }
  }
`;

const DELETE_BENEFICIARY = gql`
  mutation DeleteBeneficiary($id: ID!) {
    deleteBeneficiary(id: $id)
  }
`;

const TOGGLE_BENEFICIARY_STATUS = gql`
  mutation ToggleBeneficiaryStatus($id: ID!) {
    toggleBeneficiaryStatus(id: $id) {
      id
      isActive
    }
  }
`;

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

export default function BeneficiariesPage() {
  const params = useParams();
  const userId = params.id as string;

  const { data, loading, error, refetch } = useQuery(GET_BENEFICIARIES, {
    variables: { userId },
  });

  const [deleteBeneficiary] = useApprovalMutation(DELETE_BENEFICIARY, {
    checkSuccess: (data) => !!data?.deleteBeneficiary,
    successMessage: "common.messages.deletedSuccessfully",
    onSuccess: () => {
      refetch();
    },
    onApprovalRequired: () => refetch(),
  });

  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);

  const [toggleStatus] = useMutation(TOGGLE_BENEFICIARY_STATUS, {
    onCompleted: () => {
      toast.success("Beneficiary status updated");
      refetch();
    },
    onError: (error) => {
      toast.error(`Failed to update status: ${error.message}`);
    },
  });

  const handleDelete = async (id: string) => {
    await deleteBeneficiary({ variables: { id } });
  };

  const handleToggleStatus = async (id: string) => {
    await toggleStatus({ variables: { id } });
  };

  const getBeneficiaryTypeLabel = (type: string) => {
    switch (type) {
      case "WALLET":
        return "Wallet";
      case "BANK_INTERNAL":
        return "Bank (Internal)";
      case "BANK_EXTERNAL":
        return "Bank (External)";
      default:
        return type;
    }
  };

  const getIdentifier = (beneficiary: any) => {
    switch (beneficiary.beneficiaryType) {
      case "WALLET":
      case "FDH_WALLET":
      case "EXTERNAL_WALLET":
        return beneficiary.accountNumber; // Phone number stored in accountNumber
      case "BANK_INTERNAL":
      case "FDH_BANK":
      case "BANK_EXTERNAL":
      case "EXTERNAL_BANK":
        return beneficiary.accountNumber;
      default:
        return "-";
    }
  };

  const getBankInfo = (beneficiary: any) => {
    if (beneficiary.beneficiaryType === "BANK_INTERNAL" || beneficiary.beneficiaryType === "FDH_BANK") {
      return "FDH Bank";
    }
    if (beneficiary.beneficiaryType === "FDH_WALLET") {
      return "FDH Wallet";
    }
    if (beneficiary.externalBank) {
      return beneficiary.externalBank.name;
    }
    if (beneficiary.beneficiaryType === "BANK_EXTERNAL" || beneficiary.beneficiaryType === "EXTERNAL_BANK" || beneficiary.beneficiaryType === "EXTERNAL_WALLET") {
      return "External";
    }
    return "-";
  };

  if (loading) {
    return (
      <div className="p-8">
        <p>Loading beneficiaries...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-8">
        <p className="text-red-500">Error: {error.message}</p>
      </div>
    );
  }

  const beneficiaries = data?.beneficiaries || [];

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
        <RowActionsMenu actions={[
          { label: "Toggle", icon: <Power className="h-4 w-4" />, onClick: () => handleToggleStatus(row.id) },
          { label: "Delete", onClick: () => setDeleteTarget(row.id) },
        ]} />
      ),
    },
  ];

  return (
    <div className="p-8">
      <div className="mb-6 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Button variant="outline" size="sm" className="text-muted-foreground" asChild>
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
      </div>

      <Card>
        <CardHeader>
          <CardTitle>All Beneficiaries ({beneficiaries.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {beneficiaries.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <p>No beneficiaries found.</p>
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

      <AlertDialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Beneficiary</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete this beneficiary?
              This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setDeleteTarget(null)}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => { if (deleteTarget) handleDelete(deleteTarget); setDeleteTarget(null); }}
              className="bg-red-500 hover:bg-red-600"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

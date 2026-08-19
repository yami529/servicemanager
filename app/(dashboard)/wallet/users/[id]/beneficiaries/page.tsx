"use client";

import { useQuery, gql } from "@apollo/client";
import { useParams } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ArrowLeft, Power } from "lucide-react";
import { FdhActionButton } from "@/components/ui/fdh-action-button";
import { DataTable, type DataTableColumn } from "@/components/data-table";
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

const GET_BENEFICIARIES = gql`
  query GetBeneficiaries($userId: ID!) {
    beneficiaries(userId: $userId) {
      id
      name
      beneficiaryType
      accountNumber
      bankCode
      bankName
      branch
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

export default function BeneficiariesPage() {
  const { translate } = useI18n();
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

  const [toggleStatus] = useApprovalMutation(TOGGLE_BENEFICIARY_STATUS, {
    checkSuccess: (data) => !!data?.toggleBeneficiaryStatus,
    successMessage: "common.messages.statusUpdated",
    onSuccess: () => refetch(),
    onApprovalRequired: () => refetch(),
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
        return beneficiary.accountNumber; // Phone number
      case "BANK_INTERNAL":
      case "BANK_EXTERNAL":
        return beneficiary.accountNumber;
      default:
        return "-";
    }
  };

  const getBankInfo = (beneficiary: any) => {
    if (beneficiary.beneficiaryType === "BANK_INTERNAL") {
      return "FDH Bank";
    }
    if (beneficiary.beneficiaryType === "BANK_EXTERNAL") {
      return beneficiary.bankName || beneficiary.bankCode || "-";
    }
    return "-";
  };

  if (loading) {
    return (
      <div className="p-8">
        <p>{translate("common.state.loading")}</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-8">
        <p className="text-red-500">{translate("common.state.error")}: {error.message}</p>
      </div>
    );
  }

  const beneficiaries = data?.beneficiaries || [];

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

  return (
    <div className="p-8">
      <div className="mb-6 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Button variant="outline" size="sm" className="text-muted-foreground" asChild>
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
    </div>
  );
}

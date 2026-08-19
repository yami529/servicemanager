"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { gql, useMutation, useQuery } from "@apollo/client";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { TablePageCard } from "@/components/ui/table-page-card";
import { useI18n } from "@/components/providers/i18n-provider";
import {
  COMMON_TABLE_HEADERS,
  DataTable,
  type DataTableColumn,
} from "@/components/data-table";
import {
  CoreBankingConnectionDialog,
  type CoreBankingConnection,
  type CoreBankingConnectionDialogMode,
} from "@/components/core-banking/core-banking-connection-dialog";
import { Calendar, FlaskConical } from "lucide-react";
import { StatusBadge } from "@/components/ui/status-badge";
import { translateStatusOneWord } from "@/lib/utils";
import { RowActionsMenu } from "@/components/ui/row-actions-menu";

const CORE_BANKING_CONNECTIONS_QUERY = gql`
  query CoreBankingConnections {
    coreBankingConnections {
      id
      name
      username
      baseUrl
      isActive
      createdAt
      lastTestedAt
      lastTestOk
      lastTestMessage
    }
  }
`;

const TEST_CORE_BANKING_CONNECTION = gql`
  mutation TestCoreBankingConnection($id: ID!) {
    testCoreBankingConnection(id: $id) {
      ok
      message
    }
  }
`;

type CoreBankingConnectionRow = {
  id: number;
  name: string;
  username: string;
  baseUrl: string;
  isActive: boolean;
  createdAt: string;
  lastTestedAt?: string | null;
  lastTestOk?: boolean | null;
  lastTestMessage?: string | null;
};

function mapConnections(data: any): CoreBankingConnectionRow[] {
  return (data?.coreBankingConnections ?? []).map((c: any) => ({
    id: c.id,
    name: c.name,
    username: c.username,
    baseUrl: c.baseUrl,
    isActive: c.isActive,
    createdAt: c.createdAt,
    lastTestedAt: c.lastTestedAt,
    lastTestOk: c.lastTestOk,
    lastTestMessage: c.lastTestMessage,
  }));
}

export default function CoreBankingConnectionsPage() {
  const { data, loading, error, refetch } = useQuery(
    CORE_BANKING_CONNECTIONS_QUERY,
  );
  const { translate } = useI18n();

  const [testConnection, { loading: testing }] = useMutation(
    TEST_CORE_BANKING_CONNECTION,
  );

  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogMode, setDialogMode] =
    useState<CoreBankingConnectionDialogMode>("create");
  const [selectedConnection, setSelectedConnection] =
    useState<CoreBankingConnection | null>(null);

  const rows = mapConnections(data);

  const columns: DataTableColumn<CoreBankingConnectionRow>[] = [
    {
      id: "name",
      header: COMMON_TABLE_HEADERS.name,
      accessor: (row) => row.name,
      sortKey: "name",
    },
    {
      id: "username",
      header: COMMON_TABLE_HEADERS.username,
      accessor: (row) => row.username,
      sortKey: "username",
    },
    {
      id: "baseUrl",
      header: translate("coreBanking.connections.columns.baseUrl"),
      accessor: (row) => row.baseUrl,
      sortKey: "baseUrl",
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
      id: "lastTest",
      header: translate("coreBanking.connections.columns.lastTest"),
      accessor: (row) => {
        if (!row.lastTestedAt)
          return translate("coreBanking.connections.lastTest.never");

        const statusKey = row.lastTestOk
          ? "coreBanking.connections.lastTest.ok"
          : "coreBanking.connections.lastTest.failed";
        const when = new Date(row.lastTestedAt).toLocaleString();
        return `${translate(statusKey)} – ${when}`;
      },
    },
    {
      id: "createdAt",
      header: COMMON_TABLE_HEADERS.created,
      accessor: (row) => (
        <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
          <Calendar size={16} />
          {new Date(row.createdAt).toLocaleString(undefined, {
            year: "numeric",
            month: "short",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
          })}
        </div>
      ),
      sortKey: "createdAt",
      alignCenter: true,
    },
    {
      id: "actions",
      header: COMMON_TABLE_HEADERS.actions,
      accessor: (row) => {
        const router = useRouter();
        return (
          <RowActionsMenu actions={[
            { label: translate("coreBanking.connections.actions.details"), onClick: () => router.push(`/system/core-banking/${row.id}`) },
            { label: translate("common.actions.edit"), onClick: () => {
              setSelectedConnection({
                id: row.id,
                name: row.name,
                username: row.username,
                baseUrl: row.baseUrl,
                isActive: row.isActive,
              });
              setDialogMode("edit");
              setDialogOpen(true);
            }},
            { label: translate("coreBanking.connections.actions.test"), icon: <FlaskConical className="h-4 w-4" />, variant: "warning", disabled: testing, onClick: async () => {
              try {
                const { data: result } = await testConnection({
                  variables: { id: row.id },
                });

                const outcome = result?.testCoreBankingConnection;
                if (outcome?.ok) {
                  toast.success(
                    outcome.message ||
                      translate("coreBanking.connections.test.success"),
                  );
                } else {
                  toast.error(
                    outcome?.message ||
                      translate("coreBanking.connections.test.failed"),
                  );
                }

                await refetch();
              } catch (error: any) {
                toast.error(
                  error?.message ||
                    translate("coreBanking.connections.test.error"),
                );
              }
            }},
          ]} />
        );
      },
    },
  ];

  return (
    <>
      <TablePageCard
        title={
          <div>
            <p className="font-semibold text-lg">{translate("coreBanking.connections.title")}</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {translate("coreBanking.connections.subtitle")}
            </p>
          </div>
        }
        controls={
          <div className="flex gap-2">
            <Button variant="outline" size="sm" className="text-muted-foreground" onClick={() => refetch()}>
              {translate("common.actions.refresh")}
            </Button>
            <Button
              size="sm"
              onClick={() => {
                setSelectedConnection(null);
                setDialogMode("create");
                setDialogOpen(true);
              }}
            >
              {translate("coreBanking.connections.actions.newConnection")}
            </Button>
          </div>
        }
        error={error?.message}
      >
        <DataTable<CoreBankingConnectionRow>
          data={rows}
          columns={columns}
          searchableKeys={["name", "username", "baseUrl"]}
          initialSortKey="name"
          pageSize={10}
          searchPlaceholder={translate(
            "coreBanking.connections.searchPlaceholder",
          )}
          showRowNumbers
          rowNumberHeader="#"
        />
      </TablePageCard>

      <CoreBankingConnectionDialog
        open={dialogOpen}
        mode={dialogMode}
        initialData={selectedConnection}
        onOpenChange={setDialogOpen}
        onCompleted={refetch}
      />
    </>
  );
}

"use client";
export const dynamic = "force-dynamic";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { gql, useMutation, useQuery } from "@apollo/client";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { TablePageCard } from "@/components/ui/table-page-card";
import { useI18n } from "@/components/providers/i18n-provider";
import { FlaskConical } from "lucide-react";
import { StatusBadge } from "@/components/ui/status-badge";
import { DatabaseConnectionDialog } from "@/components/database-connection-dialog";
import { translateStatusOneWord } from "@/lib/utils";
import { RowActionsMenu } from "@/components/ui/row-actions-menu";
import {
  COMMON_TABLE_HEADERS,
  DataTable,
  type DataTableColumn,
} from "@/components/data-table";

const DB_CONNECTIONS_QUERY = gql`
  query DbConnections {
    dbConnections {
      id
      name
      engine
      host
      port
      database
      username
      isReadOnly
      createdAt
      lastTestedAt
      lastTestOk
      lastTestMessage
    }
  }
`;

const TEST_DB_CONNECTION = gql`
  mutation TestDbConnection($id: ID!) {
    testDbConnection(id: $id) {
      ok
      message
    }
  }
`;

type ConnectionRow = {
  id: number;
  name: string;
  engine: string;
  host: string;
  port: number;
  database: string;
  username: string;
  isReadOnly: boolean;
  lastTestedAt?: string | null;
  lastTestOk?: boolean | null;
  lastTestMessage?: string | null;
};

function mapConnections(data: any): ConnectionRow[] {
  return (data?.dbConnections ?? []).map((conn: any) => ({
    id: conn.id,
    name: conn.name,
    engine: conn.engine,
    host: conn.host,
    port: conn.port,
    database: conn.database,
    username: conn.username,
    isReadOnly: conn.isReadOnly,
    lastTestedAt: conn.lastTestedAt,
    lastTestOk: conn.lastTestOk,
    lastTestMessage: conn.lastTestMessage,
  }));
}

export default function DatabaseConnectionsPage() {
  const router = useRouter();
  const { data, loading, error, refetch } = useQuery(DB_CONNECTIONS_QUERY);
  const { translate } = useI18n();
  const [dialogOpen, setDialogOpen] = useState(false);

  const [testConnection, { loading: testing }] = useMutation(TEST_DB_CONNECTION);
  const [lastTestMessage, setLastTestMessage] = useState<string | null>(null);
  const [lastTestSuccessful, setLastTestSuccessful] = useState<boolean | null>(
    null,
  );

  const rows: ConnectionRow[] = mapConnections(data);

  const columns: DataTableColumn<ConnectionRow>[] = [
    {
      id: "name",
      header: translate("databaseConnections.name"),
      accessor: (row) => row.name,
      sortKey: "name",
    },
    {
      id: "engine",
      header: translate("databaseConnections.engine"),
      accessor: (row) => row.engine,
      sortKey: "engine",
    },
    {
      id: "host",
      header: translate("databaseConnections.host"),
      accessor: (row) => `${row.host}:${row.port}`,
      sortKey: "host",
    },
    {
      id: "database",
      header: translate("databaseConnections.database"),
      accessor: (row) => row.database,
      sortKey: "database",
    },
    {
      id: "username",
      header: translate("databaseConnections.user"),
      accessor: (row) => row.username,
      sortKey: "username",
    },
    {
      id: "status",
      header: COMMON_TABLE_HEADERS.status,
      accessor: (row) => {
        const hasTest = !!row.lastTestedAt;
        const when = hasTest
          ? new Date(row.lastTestedAt as string).toLocaleString()
          : null;

        const tooltip = !hasTest
          ? translate("databaseConnections.tooltips.notTested")
          : row.lastTestOk
            ? translate("databaseConnections.tooltips.testSuccess").replace("{when}", when || "")
            : translate("databaseConnections.tooltips.testFailed").replace("{when}", when || "");

        if (!hasTest) {
          return (
            <span title={tooltip} aria-label={tooltip}>
              <StatusBadge status="UNTESTED" label={translateStatusOneWord("UNTESTED", translate, "UNTESTED")} tone="warning" />
            </span>
          );
        }

        if (row.lastTestOk) {
          return (
            <span title={tooltip} aria-label={tooltip}>
              <StatusBadge status="OK" label={translateStatusOneWord("OK", translate, "OK")} tone="success" />
            </span>
          );
        }

        return (
          <span title={tooltip} aria-label={tooltip}>
            <StatusBadge status="FAILED" label={translateStatusOneWord("FAILED", translate, "FAILED")} />
          </span>
        );
      },
      sortKey: "lastTestedAt",
      alignCenter: true,
    },
    {
      id: "mode",
      header: translate("databaseConnections.mode"),
      accessor: (row) =>
        row.isReadOnly
          ? translate("databaseConnections.readOnly")
          : translate("databaseConnections.readWrite"),
      sortKey: "isReadOnly",
    },
    {
      id: "actions",
      header: COMMON_TABLE_HEADERS.actions,
      accessor: (row) => {
        return (
          <RowActionsMenu actions={[
            { label: translate("common.actions.details"), onClick: () => router.push(`/system/databases/${row.id}`) },
            { label: translate("databaseConnections.test"), icon: <FlaskConical className="h-4 w-4" />, variant: "warning", disabled: testing, onClick: async () => {
              try {
                const result = await testConnection({
                  variables: { id: String(row.id) },
                });
                const payload = result.data?.testDbConnection;
                if (payload) {
                  setLastTestSuccessful(payload.ok);
                  setLastTestMessage(
                    payload.message ||
                    (payload.ok
                      ? translate("databaseConnections.messages.success")
                      : translate("databaseConnections.messages.failed")),
                  );
                  if (payload.ok) {
                    toast.success(
                      payload.message || translate("databaseConnections.messages.success"),
                    );
                  } else {
                    toast.error(payload.message || translate("databaseConnections.messages.failed"));
                  }
                  await refetch();
                }
              } catch (mutationError: any) {
                const errorMsg = translate("databaseConnections.messages.testError").replace("{error}", mutationError?.message ?? String(mutationError));
                setLastTestSuccessful(false);
                setLastTestMessage(errorMsg);
                toast.error(errorMsg);
                await refetch();
              }
            }},
          ]} />
        );
      },
      alignRight: false,
    },
  ];

  return (
    <>
      <TablePageCard
        title={
          <div>
            <p className="font-semibold text-lg">{translate("databaseConnections.title")}</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {translate("databaseConnections.subtitle")}
            </p>
          </div>
        }
        controls={
          <div className="flex gap-2">
            <Button variant="outline" size="sm" className="text-muted-foreground" onClick={() => refetch()}>
              {translate("common.actions.refresh")}
            </Button>
            <Button size="sm" onClick={() => setDialogOpen(true)}>
              {translate("databaseConnections.newConnection")}
            </Button>
          </div>
        }
        error={error?.message}
      >
        <DataTable<ConnectionRow>
          data={rows}
          columns={columns}
          searchableKeys={["name", "engine", "host", "database", "username"]}
          initialSortKey="name"
          pageSize={10}
          searchPlaceholder={translate("databaseConnections.searchPlaceholder")}
          showRowNumbers
          rowNumberHeader={translate("common.table.columns.index")}
        />
      </TablePageCard>

      <DatabaseConnectionDialog
        open={dialogOpen}
        onOpenChange={(open) => {
          setDialogOpen(open);
          if (!open) {
            refetch();
          }
        }}
        mode="create"
      />
    </>
  );
}
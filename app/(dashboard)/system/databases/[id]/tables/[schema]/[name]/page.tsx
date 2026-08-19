"use client";

import { useMemo } from "react";
import { useParams, useRouter } from "next/navigation";
import { gql, useQuery } from "@apollo/client";

import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { DataTable, type DataTableColumn } from "@/components/data-table";

import { useI18n } from "@/components/providers/i18n-provider";

const TABLE_DATA_QUERY = gql`
  query DbConnectionTableData($id: ID!, $schema: String!, $table: String!) {
    dbConnection(id: $id) {
      id
      name
    }
    dbConnectionTableData(id: $id, schema: $schema, table: $table) {
      columns {
        name
        dataType
        isNullable
      }
      rows {
        values
      }
    }
  }
`;

type TablePageParams = {
  id: string;
  schema: string;
  name: string;
};

type GenericRow = Record<string, any>;

export default function DatabaseTableShowPage() {
  const { translate } = useI18n();
  const router = useRouter();
  const params = useParams<TablePageParams>();
  const connectionId = params.id;
  const schema = decodeURIComponent(params.schema);
  const tableName = decodeURIComponent(params.name);

  const { data, loading, error } = useQuery(TABLE_DATA_QUERY, {
    variables: {
      id: connectionId,
      schema,
      table: tableName,
    },
    skip: !connectionId || !schema || !tableName,
  });

  const connection = data?.dbConnection;
  const tableData = data?.dbConnectionTableData;

  const columns: DataTableColumn<GenericRow>[] = useMemo(() => {
    if (!tableData?.columns) return [];

    return tableData.columns.map((col: { name: string; dataType: string }) => ({
      id: col.name,
      header: col.name,
      accessor: (row: GenericRow) => {
        const val = row[col.name];
        if (val === null) return <span className="text-muted-foreground italic">null</span>;
        if (typeof val === "boolean") return val ? "true" : "false";
        if (typeof val === "object") return JSON.stringify(val);
        return String(val);
      },
      sortKey: col.name,
    }));
  }, [tableData]);

  const rows: GenericRow[] = useMemo(() => {
    const cols = tableData?.columns ?? [];
    return (tableData?.rows ?? []).map((row: { values: string[] }) =>
      Object.fromEntries(cols.map((col: any, i: number) => [col.name, row.values[i] ?? null]))
    );
  }, [tableData]);

  return (
    <div className="min-h-screen bg-background px-4 py-6">
      <Card className="w-full">
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>
              {translate("databaseConnections.tables.tableLabel")} {schema}.{tableName}
              {connection?.name ? ` (${translate("databaseConnections.connectionLabel")}: ${connection.name})` : ""}
            </CardTitle>
          </div>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => router.push(`/system/databases/${connectionId}`)}
            >
              {translate("databaseConnections.tables.backToConnection")}
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {loading && (
            <p className="text-sm text-muted-foreground">{translate("databaseConnections.tables.loadingData")}</p>
          )}
          {error && (
            <p className="text-sm text-destructive">{error.message}</p>
          )}
          {!loading && !error && (
            <DataTable<GenericRow>
              data={rows}
              columns={columns}
              searchableKeys={tableData?.columns.map((col: any) => col.name) ?? []}
              initialSortKey={tableData?.columns[0]?.name}
              pageSize={10}
              searchPlaceholder={translate("databaseConnections.tables.searchRows")}
              showRowNumbers
              rowNumberHeader="#"
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}

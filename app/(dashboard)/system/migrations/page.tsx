"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { gql, useMutation, useQuery, useSubscription } from "@apollo/client";
import { toast } from "sonner";
import { Calendar, Repeat, CheckCircle, XCircle, Loader2 } from "lucide-react";
import { StatusBadge } from "@/components/ui/status-badge";
import { translateStatusOneWord } from "@/lib/utils";
import { RowActionsMenu } from "@/components/ui/row-actions-menu";

import { Button } from "@/components/ui/button";
import { TablePageCard } from "@/components/ui/table-page-card";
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
  COMMON_TABLE_HEADERS,
  DataTable,
  type DataTableColumn,
} from "@/components/data-table";
import { RunMigrationDialog } from "@/components/migrations/run-migration-dialog";

const MIGRATIONS_QUERY = gql`
  query Migrations {
    migrations {
      id
      name
      description
      sourceConnectionName
      targetTable
      status
      lastRunAt
      lastRunSuccess
      lastRunRowsAffected
      createdAt
      isRecurring
      nextRunAt
    }
  }
`;

const DELETE_MIGRATION = gql`
  mutation DeleteMigration($id: ID!) {
    deleteMigration(id: $id)
  }
`;

const MIGRATION_UPDATED_SUBSCRIPTION = gql`
  subscription MigrationUpdated {
    migrationUpdated
  }
`;

type MigrationRow = {
  id: number;
  name: string;
  description?: string | null;
  sourceConnectionName: string;
  targetTable: string;
  status: string;
  lastRunAt?: string | null;
  lastRunSuccess?: boolean | null;
  lastRunRowsAffected?: number | null;
  createdAt: string;
  isRecurring: boolean;
  nextRunAt?: string | null;
};

function mapMigrations(data: any): MigrationRow[] {
  return (data?.migrations ?? []).map((m: any) => ({
    id: m.id,
    name: m.name,
    description: m.description,
    sourceConnectionName: m.sourceConnectionName,
    targetTable: m.targetTable,
    status: m.status,
    lastRunAt: m.lastRunAt,
    lastRunSuccess: m.lastRunSuccess,
    lastRunRowsAffected: m.lastRunRowsAffected,
    createdAt: m.createdAt,
    isRecurring: m.isRecurring,
    nextRunAt: m.nextRunAt,
  }));
}

export default function MigrationsPage() {
  const router = useRouter();
  const { translate } = useI18n();
  const { data, loading, error, refetch } = useQuery(MIGRATIONS_QUERY);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<MigrationRow | null>(null);
  useSubscription(MIGRATION_UPDATED_SUBSCRIPTION, {
    onData: () => { void refetch(); },
  });
  const [deleteMigration, { loading: deleting }] = useMutation(DELETE_MIGRATION);

  const rows: MigrationRow[] = mapMigrations(data);

  const columns: DataTableColumn<MigrationRow>[] = [
    {
      id: "name",
      header: COMMON_TABLE_HEADERS.name,
      accessor: (row) => (
        <div className="flex items-center gap-2">
          {row.name}
          {row.isRecurring && (
            <span title="Recurring Migration" className="text-blue-600">
              <Repeat className="h-3 w-3" />
            </span>
          )}
        </div>
      ),
      sortKey: "name",
    },
    {
      id: "source",
      header: COMMON_TABLE_HEADERS.source,
      accessor: (row) => row.sourceConnectionName,
      sortKey: "sourceConnectionName",
    },
    {
      id: "target",
      header: COMMON_TABLE_HEADERS.targetTable,
      accessor: (row) => row.targetTable,
      sortKey: "targetTable",
    },
    {
      id: "status",
      header: COMMON_TABLE_HEADERS.status,
      accessor: (row) => {
        const label = translateStatusOneWord(row.status, translate, "UNKNOWN");
        if (row.status === "RUNNING") {
          return <StatusBadge status="RUNNING" label={label} tone="info" icon={Loader2} />;
        }
        return <StatusBadge status={row.status} label={label} />;
      },
      sortKey: "status",
      alignCenter: true,
    },
    {
      id: "lastRun",
      header: COMMON_TABLE_HEADERS.lastRun,
      accessor: (row) => {
        if (!row.lastRunAt) {
          return <span className="text-sm text-muted-foreground">Never</span>;
        }

        const rowsAffected = row.lastRunRowsAffected ?? 0;

        return (
          <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
            {row.lastRunSuccess ? (
              <CheckCircle size={16} className="text-emerald-600 dark:text-emerald-400" />
            ) : (
              <XCircle size={16} className="text-destructive" />
            )}
            <Calendar size={16} />
            {new Date(row.lastRunAt).toLocaleString(undefined, {
              year: "numeric",
              month: "short",
              day: "2-digit",
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit",
            })}
            <span className="text-muted-foreground">({rowsAffected} rows)</span>
          </div>
        );
      },
      sortKey: "lastRunAt",
      alignCenter: true,
    },
    {
      id: "nextRun",
      header: COMMON_TABLE_HEADERS.nextRun,
      accessor: (row) => {
        if (!row.isRecurring || !row.nextRunAt) return "";
        return (
          <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
            <Calendar size={16} />
            {new Date(row.nextRunAt).toLocaleString(undefined, {
              year: "numeric",
              month: "short",
              day: "2-digit",
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit",
            })}
          </div>
        );
      },
      sortKey: "nextRunAt",
      alignCenter: true,
    },
    {
      id: "actions",
      header: COMMON_TABLE_HEADERS.actions,
      accessor: (row) => {
        return (
          <div className="flex items-center justify-center gap-2">
            <RowActionsMenu actions={[
              { label: "Details", onClick: () => router.push(`/system/migrations/${row.id}`) },
              { label: "Edit", onClick: () => router.push(`/system/migrations/${row.id}/edit`) },
              { label: "Delete", variant: "delete", disabled: deleting || row.status === "RUNNING", onClick: () => {
                setDeleteTarget(row);
                setDeleteDialogOpen(true);
              }},
            ]} />
            <RunMigrationDialog
              id={row.id}
              name={row.name}
              status={row.status}
              onCompleted={refetch}
            />
          </div>
        );
      },
    },
  ];

  return (
    <TablePageCard
      title={
        <div>
          <p className="font-semibold text-lg">Database Migrations</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Manage data migrations from external databases to your application database
          </p>
        </div>
      }
      controls={
        <div className="flex gap-2">
          <Button variant="outline" size="sm" className="text-muted-foreground" onClick={() => refetch()}>
            Refresh
          </Button>
          <Button asChild size="sm" variant="outline" className="text-primary">
            <Link href="/system/migrations/new">Manual Mode</Link>
          </Button>
          <Button asChild size="sm">
            <Link href="/system/migrations/new-with-mapper">Visual Builder (Recommended)</Link>
          </Button>
        </div>
      }
      error={error?.message}
    >
      <DataTable<MigrationRow>
        data={rows}
        columns={columns}
        searchableKeys={["name", "sourceConnectionName", "targetTable"]}
        initialSortKey="name"
        pageSize={10}
        searchPlaceholder="Search migrations"
        showRowNumbers
        rowNumberHeader={COMMON_TABLE_HEADERS.index}
      />
      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Delete migration "{deleteTarget?.name}"?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently remove this migration definition. Executed
              runs and any data already migrated will not be affected, but you
              will not be able to run or edit this migration again.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setDeleteTarget(null)}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                if (!deleteTarget) return;
                try {
                  await deleteMigration({
                    variables: { id: String(deleteTarget.id) },
                  });
                  toast.success("Migration deleted.");
                  await refetch();
                } catch (mutationError: any) {
                  toast.error(
                    `Delete failed: ${mutationError?.message ?? String(mutationError)}`,
                  );
                } finally {
                  setDeleteTarget(null);
                }
              }}
            >
              Confirm delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </TablePageCard>
  );
}


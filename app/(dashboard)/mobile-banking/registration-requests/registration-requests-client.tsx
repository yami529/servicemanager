"use client";
import { AuditStatus, AuditUserType } from '@/types/enums';

import { useState, useEffect, useMemo, useCallback } from "react";
import { useRouter } from "next/navigation";
import { TablePageCard } from "@/components/ui/table-page-card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { COMMON_TABLE_HEADERS, DataTable, type DataTableColumn } from "@/components/data-table";
import { useI18n } from "@/components/providers/i18n-provider";
import type { RequestedRegistration } from "@/types/registration";
import { AddRegistrationDialog } from "@/components/registration/add-registration-dialog";
import {
  UserPlus,
  RefreshCw,
  Calendar,
  PlayCircle,
  Plus
} from "lucide-react";
import { StatusBadge } from "@/components/ui/status-badge";
import { translateStatusOneWord, getCurrentMonthRange } from "@/lib/utils";
import { RowActionsMenu } from "@/components/ui/row-actions-menu";
import { useQuery, gql } from "@apollo/client";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { useServerTable } from "@/hooks/use-server-table";
import { useDisplayData } from "@/hooks/use-display-data";
import { usePermissions } from "@/lib/hooks/use-permissions";

const REGISTRATIONS_QUERY = gql`
  query RegistrationRequests(
    $page: Int
    $pageSize: Int
    $status: RegistrationStatus
    $dateFrom: DateTime
    $dateTo: DateTime
    $search: String
  ) {
    registrationRequests(
      page: $page
      pageSize: $pageSize
      status: $status
      dateFrom: $dateFrom
      dateTo: $dateTo
      search: $search
    ) {
      data {
        id
        firstName
        lastName
        customerNumber
        phoneNumber
        emailAddress
        source
        sourceIp
        status
        retryCount
        createdAt
        updatedAt
      }
      pagination {
        page
        pageSize
        total
        totalPages
      }
    }
  }
`;

const RegistrationStatus = {
  PENDING: AuditStatus.PENDING,
  APPROVED: "APPROVED",
  COMPLETED: "COMPLETED",
  FAILED: "FAILED",
  DUPLICATE: "DUPLICATE",
} as const;

type RegistrationStatus =
  (typeof RegistrationStatus)[keyof typeof RegistrationStatus];

// Minimal Type matching the GraphQL Response for the table
interface RegistrationRequest extends Pick<RequestedRegistration, 'id' | 'customerNumber' | 'phoneNumber' | 'emailAddress' | 'firstName' | 'lastName' | 'sourceIp' | 'retryCount' | 'source' | 'status'> {
  createdAt: string;
  updatedAt: string;
}

export function RegistrationRequestsTable({ registrationRequestsEnabled }: { registrationRequestsEnabled: boolean }) {
  const router = useRouter();
  const { translate } = useI18n();
  const { hasPermission } = usePermissions();
  const canCreateRegistrations = hasPermission("registration_requests", "create");
  const server = useServerTable();
  const [statusFilter, setStatusFilter] = useState<RegistrationStatus | "ALL">("ALL");
  const [dialogOpen, setDialogOpen] = useState(false);

  const defaultRange = getCurrentMonthRange();
  const [dateFrom, setDateFrom] = useState(defaultRange.from);
  const [dateTo, setDateTo] = useState(defaultRange.to);

  const { data, loading, error, refetch } = useQuery(REGISTRATIONS_QUERY, {
    variables: {
      ...server.vars,
      status: statusFilter === "ALL" ? undefined : statusFilter,
      dateFrom: dateFrom ? new Date(dateFrom).toISOString() : undefined,
      dateTo: dateTo ? new Date(dateTo + "T23:59:59.999Z").toISOString() : undefined,
    },
  });

  const rawRegistrations = data?.registrationRequests?.data as any[] | undefined;
  const { data: registrations, hasData } = useDisplayData(rawRegistrations);
  const pagination = data?.registrationRequests?.pagination || { total: 0, totalPages: 1 };
  const total = pagination.total;
  const totalPages = pagination.totalPages;

  // Server-side date filtering is now handled by GraphQL
  const filteredRegistrations = registrations;

  const handleProcess = useCallback(async (id: number) => {
    try {
      const response = await fetch(`/api/registrations/${id}/process`, {
        method: "POST",
      });

      const result = await response.json();

      if (result.status === "pending_approval") {
        alert(result.message || translate("common.messages.approvalRequired"));
        void refetch();
      } else if (result.success) {
        const stages = result.processLog?.map((log: any) =>
          `${log.status === 'completed' ? '✅' : log.status === 'failed' ? '❌' : '▶️'} ${log.stage}: ${log.details || log.status}${log.duration ? ` (${log.duration}ms)` : ''}`
        ).join('\n');

        alert(`${translate("registrations.messages.validationSuccess")}\n\n${translate("registrations.messages.foundAccounts").replace("{count}", result.accountsFound)}\n${translate("registrations.messages.totalTime").replace("{ms}", result.totalDuration)}\n\n${translate("registrations.messages.processStages")}\n${stages}`);
        void refetch();
      } else {
        const stages = result.processLog?.map((log: any) =>
          `${log.status === 'completed' ? '✅' : log.status === 'failed' ? '❌' : '▶️'} ${log.stage}: ${log.error || log.details || log.status}${log.duration ? ` (${log.duration}ms)` : ''}`
        ).join('\n');

        alert(`${translate("registrations.messages.validationFailed").replace("{message}", result.message)}\n\n${translate("registrations.messages.processStages")}\n${stages || translate("registrations.messages.noStageInfo")}`);
        void refetch();
      }
    } catch (err) {
      alert(translate("registrations.messages.error").replace("{message}", err instanceof Error ? err.message : "Unknown"));
    }
  }, [translate, refetch]);

  const handleViewDetails = useCallback((id: number) => {
    router.push(`/mobile-banking/registration-requests/${id}`);
  }, [router]);

  const columns = useMemo<DataTableColumn<RegistrationRequest>[]>(
    () => [
      {
        id: "customer",
        header: COMMON_TABLE_HEADERS.customerInfo,
        accessor: (row) => (
          <div className="space-y-1">
            <div className="font-medium">
              {row.firstName || ""} {row.lastName || ""}
            </div>
            <div className="text-xs text-muted-foreground font-mono">
              {row.customerNumber}
            </div>
            <div className="text-xs text-muted-foreground">
              {row.phoneNumber}
            </div>
          </div>
        ),
        sortKey: "customerNumber",
      },
      {
        id: "email",
        header: COMMON_TABLE_HEADERS.email,
        accessor: (row) => (
          <span className="text-sm">{row.emailAddress || "-"}</span>
        ),
      },
      {
        id: "source",
        header: COMMON_TABLE_HEADERS.source,
        accessor: (row) => (
          <Badge variant="outline" className="text-xs">
            {row.source}
          </Badge>
        ),
      },
      {
        id: "sourceIp",
        header: COMMON_TABLE_HEADERS.sourceIp,
        accessor: (row) => (
          <span className="font-mono text-xs">{row.sourceIp}</span>
        ),
      },
      {
        id: "status",
        header: COMMON_TABLE_HEADERS.status,
        accessor: (row) => (
          <StatusBadge status={row.status} label={translateStatusOneWord(row.status, translate, row.status)} />
        ),
        alignCenter: true,
      },
      {
        id: "retry",
        header: COMMON_TABLE_HEADERS.retries,
        accessor: (row) => (
          <div className="text-center">
            {row.retryCount > 0 ? (
              <Badge variant="secondary" className="text-xs">
                {row.retryCount}
              </Badge>
            ) : (
              <span className="text-muted-foreground text-xs">-</span>
            )}
          </div>
        ),
      },
      {
        id: "created",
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
        accessor: (row) => (
          <RowActionsMenu actions={[
            { label: translate("common.actions.details"), onClick: () => handleViewDetails(Number(row.id)) },
            { label: translate("registrations.actions.validate"), variant: "warning", icon: <PlayCircle className="h-3 w-3" />, onClick: () => handleProcess(Number(row.id)), hidden: row.status !== RegistrationStatus.PENDING },
          ]} />
        ),
      },
    ],
    [handleProcess, handleViewDetails, translate]
  );

  return (
    <>
      <TablePageCard
        title={
          <div className="flex items-center gap-3">
            <UserPlus className="h-6 w-6 text-primary" />
            <div>
              <div>{translate("registrations.title")}</div>
              <p className="mt-1 text-sm text-muted-foreground font-normal">
                {translate("registrations.subtitle")}
                {total > 0 && ` (${total} total)`}
              </p>
            </div>
          </div>
        }
        controls={
          <>
            {canCreateRegistrations && (
              <Button
                variant="default"
                size="sm"
                onClick={() => setDialogOpen(true)}
                disabled={!registrationRequestsEnabled}
                title={registrationRequestsEnabled ? "" : "Admin registration requests are currently disabled"}
              >
                <Plus className="h-4 w-4 mr-1" />
                {translate("registrations.addRegistration")}
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              className="text-muted-foreground"
              onClick={() => refetch()}
              disabled={loading}
            >
              <RefreshCw className={`h-4 w-4 mr-1 ${loading ? 'animate-spin' : ''}`} />
              {translate("common.actions.refresh")}
            </Button>
          </>
        }
        error={error?.message}
      >
        {canCreateRegistrations && !registrationRequestsEnabled && (
          <Alert variant="destructive" className="mb-4">
            <AlertTitle>Registration requests disabled</AlertTitle>
            <AlertDescription>
              Admin registration requests are currently disabled. New requests cannot be created until the setting is turned back on.
            </AlertDescription>
          </Alert>
        )}
        {!loading && !error && registrations.length === 0 && (
          <div className="text-center py-12">
            <UserPlus className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
            <p className="text-sm text-muted-foreground">
              {translate("registrations.noRecords")}
            </p>
          </div>
        )}
        {!loading && !error && registrations.length > 0 && filteredRegistrations.length === 0 && (
          <div className="text-center py-12">
            <Calendar className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
            <p className="text-sm text-muted-foreground">
              {translate("registrations.messages.noDateRangeRecords")}
            </p>
          </div>
        )}
        {!loading && !error && filteredRegistrations.length > 0 && (
          <DataTable<RegistrationRequest>
            data={filteredRegistrations}
            columns={columns}
            initialSortKey="createdAt"
            showRowNumbers
            rowNumberHeader="#"
            {...server.tableProps}
            search={server.search}
            serverPage={pagination?.page ?? 1}
            serverTotalPages={totalPages ?? 1}
            serverTotal={total}
            serverLoading={loading && !hasData}
            filters={
              <select
                className="h-9 rounded-md border border-input bg-background px-3 text-sm"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as RegistrationStatus | "ALL")}
              >
                <option value="ALL">{translate("registrations.filters.allStatuses")}</option>
                <option value={RegistrationStatus.PENDING}>
                  {translateStatusOneWord(RegistrationStatus.PENDING, translate, "Pending")}
                </option>
                <option value={RegistrationStatus.APPROVED}>
                  {translateStatusOneWord(RegistrationStatus.APPROVED, translate, "Approved")}
                </option>
                <option value={RegistrationStatus.COMPLETED}>
                  {translateStatusOneWord(RegistrationStatus.COMPLETED, translate, "Completed")}
                </option>
                <option value={RegistrationStatus.FAILED}>
                  {translateStatusOneWord(RegistrationStatus.FAILED, translate, "Failed")}
                </option>
                <option value={RegistrationStatus.DUPLICATE}>
                  {translateStatusOneWord(RegistrationStatus.DUPLICATE, translate, "Duplicate")}
                </option>
              </select>
            }
          />
        )}

      </TablePageCard>

      <AddRegistrationDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        onCompleted={() => void refetch()}
      />
    </>
  );
}



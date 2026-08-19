"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { TablePageCard } from "@/components/ui/table-page-card";
import { RowActionsMenu } from "@/components/ui/row-actions-menu";
import { useI18n } from "@/components/providers/i18n-provider";
import { COMMON_TABLE_HEADERS, DataTable, type DataTableColumn } from "@/components/data-table";
import {
  Plus,
  RefreshCw,
  Calendar,
  CheckCircle,
  Users,
  Key,
  Activity,
  AlertTriangle,
  Code,
  Eye,
} from "lucide-react";
import { toast } from "sonner";
import { translateStatusOneWord } from "@/lib/utils";
import { StatusBadge } from "@/components/ui/status-badge";

interface ThirdPartyClient {
  id: string;
  name: string;
  description: string | null;
  contactEmail: string | null;
  isActive: boolean;
  createdAt: string;
  _count: {
    apiKeys: number;
    accessLogs: number;
  };
}

export default function ThirdPartyClientsPage() {
  const router = useRouter();
  const { translate } = useI18n();
  const [clients, setClients] = useState<ThirdPartyClient[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [migrationNeeded, setMigrationNeeded] = useState(false);

  const columns: DataTableColumn<ThirdPartyClient>[] = [
    {
      id: "name",
      header: COMMON_TABLE_HEADERS.name,
      accessor: (client) => (
        <div>
          <p className="font-medium">{client.name}</p>
          {client.description && (
            <p className="text-sm text-muted-foreground">{client.description}</p>
          )}
        </div>
      ),
      sortKey: "name",
    },
    {
      id: "contactEmail",
      header: COMMON_TABLE_HEADERS.contactEmail,
      accessor: (client) =>
        client.contactEmail || <span className="text-muted-foreground">-</span>,
      sortKey: "contactEmail",
    },
    {
      id: "status",
      header: COMMON_TABLE_HEADERS.status,
      accessor: (client) => (
        <StatusBadge
          status={client.isActive ? "ACTIVE" : "INACTIVE"}
          label={translateStatusOneWord(client.isActive ? "ACTIVE" : "INACTIVE", translate, client.isActive ? "ACTIVE" : "INACTIVE")}
        />
      ),
      sortKey: "isActive",
      alignCenter: true,
    },
    {
      id: "tokens",
      header: COMMON_TABLE_HEADERS.tokens,
      accessor: (client) => (
        <span className="inline-flex items-center justify-center gap-1">
          <Key className="h-4 w-4 text-fdh-orange" />
          {client._count.apiKeys}
        </span>
      ),
      alignCenter: true,
    },
    {
      id: "apiCalls",
      header: COMMON_TABLE_HEADERS.apiCalls,
      accessor: (client) => (
        <span className="inline-flex items-center justify-center gap-1">
          <Activity className="h-4 w-4 text-primary" />
          {client._count.accessLogs.toLocaleString()}
        </span>
      ),
      alignCenter: true,
    },
    {
      id: "createdAt",
      header: COMMON_TABLE_HEADERS.created,
      accessor: (client) => (
        <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
          <Calendar size={16} />
          {new Date(client.createdAt).toLocaleString(undefined, {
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
      accessor: (client) => (
        <RowActionsMenu actions={[
          { label: translate("common.actions.details"), onClick: () => router.push(`/system/third-party/clients/${client.id}`) },
        ]} />
      ),
      alignCenter: true,
    },
  ];

  useEffect(() => {
    fetchClients();
  }, []);

  const fetchClients = async () => {
    try {
      setRefreshing(true);
      const response = await fetch("/api/admin/third-party/clients");
      const result = await response.json();

      if (result.success) {
        setClients(result.data);

        // Check if tables not created
        if (result.message?.includes("migrate")) {
          setMigrationNeeded(true);
          toast.warning(translate("thirdParty.clients.messages.loadFailed"), { duration: 5000 });
        }
      } else {
        toast.error(translate("thirdParty.clients.messages.loadFailed"));
      }
    } catch (error) {
      console.error("Error fetching clients:", error);
      toast.error(translate("thirdParty.clients.messages.loadFailed"));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  return (
    <div className="min-h-screen bg-background px-4 py-6">
      {/* Migration Warning Banner */}
      {migrationNeeded && (
        <div className="mb-6 p-4 bg-muted/50 border border-border rounded-lg">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-fdh-orange mt-0.5" />
            <div className="flex-1">
              <h3 className="font-semibold text-foreground">
                {translate("thirdParty.clients.migration.title")}
              </h3>
              <p className="text-sm text-muted-foreground mt-1">
                {translate("thirdParty.clients.migration.description")}
              </p>
              <code className="block mt-2 p-2 bg-muted text-foreground border border-border rounded text-sm">
                npx prisma migrate dev --name add_third_party_api_management
              </code>
            </div>
          </div>
        </div>
      )}

      <div className="mb-6">
        <h1 className="text-3xl font-bold">{translate("thirdParty.clients.title")}</h1>
        <p className="text-muted-foreground mt-2">
          {translate("thirdParty.clients.subtitle")}
        </p>
      </div>

      {/* Quick Stats */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-4">
              <div className="p-3 bg-primary/10 rounded-full">
                <Users className="h-6 w-6 text-primary" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">{translate("thirdParty.clients.stats.total")}</p>
                <p className="text-2xl font-bold">{clients.length}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-4">
              <div className="p-3 bg-emerald-600/10 rounded-full">
                <CheckCircle className="h-6 w-6 text-emerald-600 dark:text-emerald-400" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">{translate("thirdParty.clients.stats.active")}</p>
                <p className="text-2xl font-bold">
                  {clients.filter((c) => c.isActive).length}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-4">
              <div className="p-3 bg-fdh-orange/10 rounded-full">
                <Key className="h-6 w-6 text-fdh-orange" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">{translate("thirdParty.clients.stats.totalTokens")}</p>
                <p className="text-2xl font-bold">
                  {clients.reduce((sum, c) => sum + c._count.apiKeys, 0)}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <TablePageCard
        title={translate("thirdParty.clients.apiClients")}
        controls={
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={fetchClients}
              disabled={refreshing}
            >
              <RefreshCw
                className={`h-4 w-4 mr-2 ${refreshing ? "animate-spin" : ""}`}
              />
              {translate("common.actions.refresh")}
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href="/system/third-party/endpoints">
                <Code className="h-4 w-4 mr-2" />
                {translate("thirdParty.apiReference.title")}
              </Link>
            </Button>
            <Button size="sm" asChild>
              <Link href="/system/third-party/clients/new">
                <Plus className="h-4 w-4 mr-2" />
                {translate("thirdParty.clients.newClient")}
              </Link>
            </Button>
          </div>
        }
      >
        {clients.length === 0 && (
          <div className="text-center py-12">
            <Users className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
            <p className="text-lg font-medium">{translate("thirdParty.clients.noClients")}</p>
            <p className="text-sm text-muted-foreground mb-4">
              {translate("thirdParty.clients.createFirst")}
            </p>
            <Button asChild>
              <Link href="/system/third-party/clients/new">
                <Plus className="h-4 w-4 mr-2" />
                {translate("thirdParty.clients.createClient")}
              </Link>
            </Button>
          </div>
        )}

        {clients.length > 0 && (
          <DataTable<ThirdPartyClient>
            data={clients}
            columns={columns}
            searchableKeys={["name", "description", "contactEmail"]}
            initialSortKey="createdAt"
            pageSize={10}
            searchPlaceholder={translate("thirdParty.clients.searchPlaceholder")}
            showRowNumbers
            rowNumberHeader="#"
          />
        )}
      </TablePageCard>
    </div>
  );
}

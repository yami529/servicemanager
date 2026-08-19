"use client";

import { useState } from "react";
import { gql, useQuery } from "@apollo/client";
import { TablePageCard } from "@/components/ui/table-page-card";
import { FdhActionButton } from "@/components/ui/fdh-action-button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { DataTable } from "@/components/data-table";
import type { DataTableColumn } from "@/components/data-table";
import { useI18n } from "@/components/providers/i18n-provider";
import { Settings, Shield, Clock } from "lucide-react";
import { StatusBadge } from "@/components/ui/status-badge";
import { useApprovalMutation } from "@/hooks/use-approval-mutation";

const GET_APPROVAL_CONFIGS = gql`
  query GetApprovalConfigs {
    approvalConfigs {
      id
      type
      requiredLevels
      expiryHours
      isActive
      updatedAt
    }
  }
`;

const UPDATE_APPROVAL_CONFIG = gql`
  mutation UpdateApprovalConfig(
    $type: ApprovalRequestType!
    $requiredLevels: Int
    $expiryHours: Int
    $isActive: Boolean
  ) {
    updateApprovalConfig(
      type: $type
      requiredLevels: $requiredLevels
      expiryHours: $expiryHours
      isActive: $isActive
    ) {
      id
      type
      requiredLevels
      expiryHours
      isActive
      updatedAt
    }
  }
`;

interface ApprovalConfig {
  id: string;
  type: string;
  requiredLevels: number;
  expiryHours: number;
  isActive: boolean;
  updatedAt: string;
}

export default function ApprovalLevelsPage() {
  const { translate } = useI18n();
  const [editingConfig, setEditingConfig] = useState<ApprovalConfig | null>(null);
  const [requiredLevels, setRequiredLevels] = useState<number>(1);
  const [expiryHours, setExpiryHours] = useState<number>(24);
  const [isActive, setIsActive] = useState<boolean>(true);

  const { data, loading, error, refetch } = useQuery(GET_APPROVAL_CONFIGS);
  const [updateConfig, { loading: updating }] = useApprovalMutation(UPDATE_APPROVAL_CONFIG, {
    checkSuccess: (data) => !!data?.updateApprovalConfig?.id,
    successMessage: "common.messages.updatedSuccessfully",
    onSuccess: () => {
      setEditingConfig(null);
      refetch();
    },
  });

  const configs: ApprovalConfig[] = data?.approvalConfigs || [];

  const handleEdit = (config: ApprovalConfig) => {
    setEditingConfig(config);
    setRequiredLevels(config.requiredLevels);
    setExpiryHours(config.expiryHours);
    setIsActive(config.isActive);
  };

  const handleSave = async () => {
    if (!editingConfig) return;

    await updateConfig({
      variables: {
        type: editingConfig.type,
        requiredLevels: parseInt(requiredLevels.toString()),
        expiryHours: parseInt(expiryHours.toString()),
        isActive,
      },
    });
  };

  const formatType = (type: string) => {
    return type
      .replace(/_/g, " ")
      .toLowerCase()
      .replace(/\b\w/g, (l) => l.toUpperCase());
  };

  const columns: DataTableColumn<ApprovalConfig>[] = [
    {
      id: "type",
      header: translate("approvalLevels.columns.operationType"),
      accessor: (config) => (
        <div className="flex flex-col">
          <span className="font-medium">{formatType(config.type)}</span>
          <span className="text-xs text-muted-foreground">{config.type}</span>
        </div>
      ),
      sortKey: "type",
    },
    {
      id: "requiredLevels",
      header: translate("approvalLevels.columns.requiredLevels"),
      accessor: (config) => (
        <div className="flex items-center gap-2">
          <Shield className="h-4 w-4 text-fdh-blue" />
          <span>{config.requiredLevels}</span>
        </div>
      ),
      sortKey: "requiredLevels",
      alignCenter: true,
    },
    {
      id: "expiryHours",
      header: translate("approvalLevels.columns.expiryHours"),
      accessor: (config) => (
        <div className="flex items-center gap-2">
          <Clock className="h-4 w-4 text-muted-foreground" />
          <span>{config.expiryHours}h</span>
        </div>
      ),
      sortKey: "expiryHours",
      alignCenter: true,
    },
    {
      id: "status",
      header: translate("approvalLevels.columns.status"),
      accessor: (config) => (
        <StatusBadge
          status={config.isActive ? "active" : "inactive"}
          label={config.isActive ? translate("approvalLevels.status.active") : translate("approvalLevels.status.disabled")}
        />
      ),
      sortKey: "isActive",
      alignCenter: true,
    },
    {
      id: "updatedAt",
      header: translate("approvalLevels.columns.lastUpdated"),
      accessor: (config) => (
        <span className="text-sm text-muted-foreground">
          {new Date(config.updatedAt).toLocaleString()}
        </span>
      ),
      sortKey: "updatedAt",
      alignCenter: true,
    },
    {
      id: "actions",
      header: translate("common.actions.actions"),
      accessor: (config) => (
        <div className="flex gap-2 justify-center">
          <FdhActionButton
            variant="edit"
            size="sm"
            onClick={() => handleEdit(config)}
          >
            {translate("common.actions.edit")}
          </FdhActionButton>
        </div>
      ),
      alignCenter: true,
    },
  ];

  return (
    <>
      <TablePageCard
        title={
          <div className="flex items-center gap-2">
            <Settings className="h-6 w-6 text-fdh-blue" />
            <div>
              <div>{translate("approvalLevels.title")}</div>
              <p className="mt-0.5 text-sm text-muted-foreground font-normal">
                {translate("approvalLevels.subtitle")}
              </p>
            </div>
          </div>
        }
        error={error?.message}
      >
        <DataTable<ApprovalConfig>
          data={configs}
          columns={columns}
          searchableKeys={["type"]}
          pageSize={10}
          searchPlaceholder={translate("common.table.searchPlaceholder")}
          showRowNumbers
          rowNumberHeader="#"
        />
      </TablePageCard>

      <Dialog open={!!editingConfig} onOpenChange={(open) => !open && setEditingConfig(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{translate("approvalLevels.dialogs.editTitle")}</DialogTitle>
            <DialogDescription>
              {translate("approvalLevels.dialogs.editDescription")} <strong>{editingConfig ? formatType(editingConfig.type) : ""}</strong>
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="requiredLevels">{translate("approvalLevels.dialogs.requiredLevelsLabel")}</Label>
              <Input
                id="requiredLevels"
                type="number"
                min={1}
                max={2}
                value={requiredLevels}
                onChange={(e) => setRequiredLevels(parseInt(e.target.value))}
              />
              <p className="text-xs text-muted-foreground">
                {translate("approvalLevels.dialogs.requiredLevelsHint")}
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="expiryHours">{translate("approvalLevels.dialogs.expiryHoursLabel")}</Label>
              <Input
                id="expiryHours"
                type="number"
                min={1}
                value={expiryHours}
                onChange={(e) => setExpiryHours(parseInt(e.target.value))}
              />
              <p className="text-xs text-muted-foreground">
                {translate("approvalLevels.dialogs.expiryHoursHint")}
              </p>
            </div>

            <div className="flex items-center justify-between space-x-2">
              <Label htmlFor="isActive" className="flex flex-col gap-1">
                <span>{translate("approvalLevels.dialogs.activeStatusLabel")}</span>
                <span className="font-normal text-xs text-muted-foreground">
                  {translate("approvalLevels.dialogs.activeStatusHint")}
                </span>
              </Label>
              <Switch
                id="isActive"
                checked={isActive}
                onCheckedChange={setIsActive}
              />
            </div>
          </div>

          <DialogFooter>
            <FdhActionButton variant="cancel" onClick={() => setEditingConfig(null)}>
              {translate("common.actions.cancel")}
            </FdhActionButton>
            <FdhActionButton variant="submit" onClick={handleSave} disabled={updating}>
              {updating ? translate("common.state.saving") : translate("common.actions.save")}
            </FdhActionButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

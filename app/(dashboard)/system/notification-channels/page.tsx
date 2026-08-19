"use client";
export const dynamic = "force-dynamic";

import { useQuery, gql } from "@apollo/client";
import { useState, useMemo } from "react";
import { NotificationType } from "@prisma/client";
import { useI18n } from "@/components/providers/i18n-provider";
import { TablePageCard } from "@/components/ui/table-page-card";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useApprovalMutation } from "@/hooks/use-approval-mutation";

const GET_NOTIFICATION_CHANNEL_CONFIGS = gql`
  query GetNotificationChannelConfigs {
    notificationChannelConfigs {
      id
      notificationType
      pushEnabled
      smsEnabled
      emailEnabled
    }
  }
`;

const UPDATE_NOTIFICATION_CHANNEL_CONFIGS = gql`
  mutation UpdateNotificationChannelConfigs($input: UpdateNotificationChannelConfigsInput!) {
    updateNotificationChannelConfigs(input: $input) {
      success
      configs {
        id
        notificationType
        pushEnabled
        smsEnabled
        emailEnabled
      }
    }
  }
`;

const ALL_NOTIFICATION_TYPES = Object.values(NotificationType).filter(
  (v): v is NotificationType => typeof v === "string"
);

type ChannelField = "pushEnabled" | "smsEnabled" | "emailEnabled";

interface NotificationChannelConfigRow {
  id: string;
  notificationType: NotificationType;
  pushEnabled: boolean;
  smsEnabled: boolean;
  emailEnabled: boolean;
}

export default function NotificationChannelsPage() {
  const { translate } = useI18n();
  const { data, loading, error, refetch } = useQuery(GET_NOTIFICATION_CHANNEL_CONFIGS);
  const [edits, setEdits] = useState<Record<string, Partial<Pick<NotificationChannelConfigRow, ChannelField>>>>({});

  const [updateConfigs, { loading: saving }] = useApprovalMutation(UPDATE_NOTIFICATION_CHANNEL_CONFIGS, {
    checkSuccess: (d) => !!d?.updateNotificationChannelConfigs?.success,
    successMessage: "common.messages.updatedSuccessfully",
    onSuccess: () => {
      setEdits({});
      refetch();
    },
    onApprovalRequired: () => {
      setEdits({});
      refetch();
    },
  });

  const rows: NotificationChannelConfigRow[] = data?.notificationChannelConfigs ?? [];

  const rowMap = useMemo(() => {
    const map = new Map<string, NotificationChannelConfigRow>();
    for (const row of rows) {
      map.set(row.notificationType, row);
    }
    return map;
  }, [rows]);

  const getValue = (notificationType: NotificationType, field: ChannelField): boolean => {
    if (field in (edits[notificationType] ?? {})) {
      return edits[notificationType]![field]!;
    }
    return rowMap.get(notificationType)?.[field] ?? true;
  };

  const handleToggle = (notificationType: NotificationType, field: ChannelField, value: boolean) => {
    setEdits((prev) => ({
      ...prev,
      [notificationType]: {
        ...prev[notificationType],
        [field]: value,
      },
    }));
  };

  const handleSave = () => {
    const changedTypes = Object.keys(edits);
    if (changedTypes.length === 0) return;

    const entries = changedTypes.map((notificationType) => ({
      notificationType,
      pushEnabled: getValue(notificationType as NotificationType, "pushEnabled"),
      smsEnabled: getValue(notificationType as NotificationType, "smsEnabled"),
      emailEnabled: getValue(notificationType as NotificationType, "emailEnabled"),
    }));

    updateConfigs({ variables: { input: { entries } } });
  };

  const CHANNEL_FIELDS: ChannelField[] = ["pushEnabled", "smsEnabled", "emailEnabled"];

  return (
    <TablePageCard
      title={
        <div>
          <div>{translate("notificationChannels.title")}</div>
          <p className="mt-1 text-sm text-muted-foreground font-normal">
            {translate("notificationChannels.subtitle")}
          </p>
        </div>
      }
      controls={
        <>
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            Refresh
          </Button>
          <Button size="sm" onClick={handleSave} disabled={saving || Object.keys(edits).length === 0}>
            {saving ? "Saving..." : "Save changes"}
          </Button>
        </>
      }
      error={error?.message}
    >
      <div className="overflow-x-auto">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr>
              <th className="border p-2 text-left">Notification Type</th>
              <th className="border p-2 text-center">{translate("notificationChannels.columns.push")}</th>
              <th className="border p-2 text-center">{translate("notificationChannels.columns.sms")}</th>
              <th className="border p-2 text-center">{translate("notificationChannels.columns.email")}</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={4} className="p-4 text-center">
                  Loading...
                </td>
              </tr>
            ) : (
              ALL_NOTIFICATION_TYPES.map((notificationType) => (
                <tr key={notificationType}>
                  <td className="border p-2 font-medium">{notificationType}</td>
                  {CHANNEL_FIELDS.map((field) => (
                    <td key={`${notificationType}-${field}`} className="border p-2 text-center">
                      <Switch
                        checked={getValue(notificationType, field)}
                        onCheckedChange={(checked) => handleToggle(notificationType, field, checked)}
                      />
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </TablePageCard>
  );
}

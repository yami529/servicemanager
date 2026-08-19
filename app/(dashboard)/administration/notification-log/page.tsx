"use client";

import Link from "next/link";
import { gql, useQuery } from "@apollo/client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/components/providers/i18n-provider";
import { History, Smartphone, MessageSquare, Mail, ArrowRight } from "lucide-react";

const GET_NOTIFICATION_LOG_SUMMARY = gql`
  query GetNotificationLogSummary {
    notificationLogSummary {
      push {
        total
        sent
        failed
      }
      sms {
        total
        sent
        failed
      }
      email {
        total
        sent
        failed
      }
    }
  }
`;

type Channel = "push" | "sms" | "email";

interface SummaryChannel {
  total: number;
  sent: number;
  failed: number;
}

interface SummaryData {
  notificationLogSummary: {
    push: SummaryChannel;
    sms: SummaryChannel;
    email: SummaryChannel;
  };
}

const CHANNEL_META: Record<
  Channel,
  { icon: React.ElementType; colorClass: string; iconClass: string }
> = {
  push: {
    icon: Smartphone,
    colorClass: "bg-blue-100 dark:bg-blue-900",
    iconClass: "text-blue-600 dark:text-blue-400",
  },
  sms: {
    icon: MessageSquare,
    colorClass: "bg-green-100 dark:bg-green-900",
    iconClass: "text-emerald-600 dark:text-emerald-400",
  },
  email: {
    icon: Mail,
    colorClass: "bg-purple-100 dark:bg-purple-900",
    iconClass: "text-purple-600 dark:text-purple-400",
  },
};

function ChannelCard({
  channel,
  summary,
}: {
  channel: Channel;
  summary: SummaryChannel;
}) {
  const { translate } = useI18n();
  const meta = CHANNEL_META[channel];
  const Icon = meta.icon;

  return (
    <Card className="hover:shadow-md transition-shadow">
      <CardContent className="pt-6">
        <div className="flex items-center gap-4">
          <div className={`p-3 rounded-full ${meta.colorClass}`}>
            <Icon className={`h-6 w-6 ${meta.iconClass}`} />
          </div>
          <div className="flex-1">
            <p className="text-sm text-muted-foreground">
              {translate(`notificationLog.channels.${channel}`)}
            </p>
            <p className="text-2xl font-bold">{summary.total}</p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 mt-4">
          <div>
            <p className="text-xs text-muted-foreground">
              {translate("notificationLog.stats.sent")}
            </p>
            <p className="text-lg font-semibold text-emerald-600">{summary.sent}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">
              {translate("notificationLog.stats.failed")}
            </p>
            <p className="text-lg font-semibold text-red-600">{summary.failed}</p>
          </div>
        </div>

        <div className="mt-4 flex justify-end">
          <Button variant="outline" size="sm" asChild>
            <Link href={`/administration/notification-log/${channel}`}>
              {translate("notificationLog.stats.viewDetails")}
              <ArrowRight className="ml-2 h-4 w-4" />
            </Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

export default function NotificationLogPage() {
  const { translate } = useI18n();
  const { data } = useQuery<SummaryData>(GET_NOTIFICATION_LOG_SUMMARY);

  const summary = data?.notificationLogSummary ?? {
    push: { total: 0, sent: 0, failed: 0 },
    sms: { total: 0, sent: 0, failed: 0 },
    email: { total: 0, sent: 0, failed: 0 },
  };

  return (
    <div className="min-h-screen bg-background px-4 py-6">
      <div className="mb-6">
        <h1 className="text-3xl font-bold flex items-center gap-3">
          <History className="h-8 w-8 text-primary" />
          {translate("notificationLog.title")}
        </h1>
        <p className="text-muted-foreground mt-2">
          {translate("notificationLog.subtitle")}
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <ChannelCard channel="push" summary={summary.push} />
        <ChannelCard channel="sms" summary={summary.sms} />
        <ChannelCard channel="email" summary={summary.email} />
      </div>
    </div>
  );
}

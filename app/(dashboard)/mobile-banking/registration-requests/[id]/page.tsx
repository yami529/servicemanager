"use client";
import { AuditStatus, AuditUserType } from '@/types/enums';

import { useState, useEffect } from "react";
import { useRouter, useParams } from "next/navigation";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { RequestedRegistrationWithRelations } from "@/types/registration";
import { useRegistrationUpdates } from "@/lib/hooks/useRegistrationUpdates";
import {
  ArrowLeft,
  CheckCircle,
  XCircle,
  Clock,
  Copy,
  PlayCircle,
  AlertCircle,
  User,
  Phone,
  Mail,
  Building,
  Calendar,
  MapPin,
  FileJson,
  Radio,
} from "lucide-react";
import { translateStatusOneWord } from "@/lib/utils";
import { useI18n } from "@/components/providers/i18n-provider";

const RegistrationStatus = {
  PENDING: AuditStatus.PENDING,
  APPROVED: "APPROVED",
  COMPLETED: "COMPLETED",
  FAILED: "FAILED",
  DUPLICATE: "DUPLICATE",
} as const;

type RegistrationStatus =
  (typeof RegistrationStatus)[keyof typeof RegistrationStatus];

interface RegistrationRequest extends Omit<RequestedRegistrationWithRelations, 'createdAt' | 'updatedAt' | 'processedAt' | 'lastRetryAt'> {
  createdAt: string;
  updatedAt: string;
  processedAt: string | null;
  lastRetryAt: string | null;
}

const statusConfig = {
  [RegistrationStatus.PENDING]: {
    variant: "secondary" as const,
    icon: Clock,
    label: "Pending",
  },
  [RegistrationStatus.APPROVED]: {
    variant: "default" as const,
    icon: CheckCircle,
    label: "Approved",
  },
  [RegistrationStatus.COMPLETED]: {
    variant: "default" as const,
    icon: CheckCircle,
    label: "Completed",
  },
  [RegistrationStatus.FAILED]: {
    variant: "destructive" as const,
    icon: XCircle,
    label: "Failed",
  },
  [RegistrationStatus.DUPLICATE]: {
    variant: "outline" as const,
    icon: Copy,
    label: "Duplicate",
  },
};

export default function RegistrationRequestDetailPage() {
  const router = useRouter();
  const { translate } = useI18n();
  const params = useParams();
  const id = params.id as string;

  const [registration, setRegistration] = useState<RegistrationRequest | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);
  const [realtimeUpdate, setRealtimeUpdate] = useState<string | null>(null);

  // Real-time updates via SSE
  const { isConnected, latestUpdate } = useRegistrationUpdates({
    registrationId: parseInt(id),
    onUpdate: (update) => {
      console.log('📢 Real-time update received:', update);
      
      // Show real-time update message
      if (update.stage) {
        setRealtimeUpdate(`${update.stage}: ${update.message || update.status}`);
      }

      // If final status reached, refresh the registration
      const finalStatuses = new Set<RegistrationStatus>([
        RegistrationStatus.COMPLETED,
        RegistrationStatus.FAILED,
        RegistrationStatus.DUPLICATE,
        RegistrationStatus.APPROVED,
      ]);

      if (finalStatuses.has(update.status as any)) {
        setTimeout(() => {
          fetchRegistration();
          setRealtimeUpdate(null);
        }, 1000);
      }
    },
    onConnected: () => {
      console.log('✅ Connected to registration updates');
    },
  });

  const fetchRegistration = async () => {
    setLoading(true);
    setError(null);

    try {
      const response = await fetch(`/api/registrations/${id}`);

      if (!response.ok) {
        throw new Error(translate("registrations.messages.error").replace("{message}", "fetch failed"));
      }

      const result = await response.json();

      if (result.success) {
        setRegistration(result.data);
      } else {
        throw new Error(result.error || translate("registrations.messages.unknownError"));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : translate("registrations.messages.unknownError"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRegistration();
  }, [id]);

  const handleProcess = async () => {
    if (!registration) return;

    setProcessing(true);
    try {
      const response = await fetch(`/api/registrations/${id}/process`, {
        method: "POST",
      });

      const result = await response.json();

      if (result.status === "pending_approval") {
        await fetchRegistration();
        alert(result.message || translate("common.messages.approvalRequired"));
      } else if (result.success) {
        await fetchRegistration();
        
        const stages = result.processLog?.map((log: any) => 
          `${log.status === 'completed' ? '✅' : log.status === 'failed' ? '❌' : '▶️'} ${log.stage}: ${log.details || log.status}${log.duration ? ` (${log.duration}ms)` : ''}`
        ).join('\n');
        
        alert(`${translate("registrations.messages.validationSuccess")}\n\n${translate("registrations.messages.foundAccounts").replace("{count}", result.accountsFound)}\n${translate("registrations.messages.totalTime").replace("{ms}", result.totalDuration)}\n\n${translate("registrations.messages.processStages")}\n${stages}`);
      } else {
        await fetchRegistration();
        
        const stages = result.processLog?.map((log: any) => 
          `${log.status === 'completed' ? '✅' : log.status === 'failed' ? '❌' : '▶️'} ${log.stage}: ${log.error || log.details || log.status}${log.duration ? ` (${log.duration}ms)` : ''}`
        ).join('\n');
        
        alert(`${translate("registrations.messages.validationFailed").replace("{message}", result.message)}\n\n${translate("registrations.messages.processStages")}\n${stages || translate("registrations.messages.noStageInfo")}`);
      }
    } catch (err) {
      alert(translate("registrations.messages.error").replace("{message}", err instanceof Error ? err.message : "Unknown"));
    } finally {
      setProcessing(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background px-4 py-6">
        <Card>
          <CardContent className="py-12">
            <p className="text-center text-muted-foreground">{translate("common.state.loading")}</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (error || !registration) {
    return (
      <div className="min-h-screen bg-background px-4 py-6">
        <Card>
          <CardContent className="py-12">
            <p className="text-center text-destructive">
              {error || translate("registrations.noRecords")}
            </p>
            <div className="flex justify-center mt-4">
              <Button onClick={() => router.back()}>
                <ArrowLeft className="h-4 w-4 mr-2" />
                {translate("common.actions.back")}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const config = statusConfig[registration.status];
  const StatusIcon = config.icon;

  return (
    <div className="min-h-screen bg-background px-4 py-6">
      <div className="mb-4">
        <Button variant="ghost" className="text-muted-foreground hover:text-foreground" onClick={() => router.back()}>
          <ArrowLeft className="h-4 w-4 mr-2" />
          {translate("registrations.details.backToList")}
        </Button>
      </div>

      <div className="grid gap-4">
        {/* Header Card */}
        <Card>
          <CardHeader className="flex flex-row items-start justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                {translate("registrations.details.title").replace("{id}", String(registration.id))}
                {isConnected && (
                  <Badge variant="outline" className="gap-1 text-xs">
                    <Radio className="h-3 w-3 animate-pulse text-green-500" />
                    {translate("registrations.details.live")}
                  </Badge>
                )}
              </CardTitle>
              <p className="text-sm text-muted-foreground mt-1">
                {translate("common.table.columns.created")}: {new Date(registration.createdAt).toLocaleString()}
              </p>
              {realtimeUpdate && (
                <div className="mt-2 flex items-center gap-2 text-sm text-blue-600 dark:text-blue-400">
                  <Clock className="h-3 w-3 animate-spin" />
                  {realtimeUpdate}
                </div>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Badge variant={config.variant} className="gap-1">
                <StatusIcon className="h-3 w-3" />
                {translateStatusOneWord(registration.status, translate, config.label)}
              </Badge>
              {registration.status === RegistrationStatus.PENDING && (
                <Button
                  size="sm"
                  onClick={handleProcess}
                  disabled={processing}
                >
                  <PlayCircle className="h-4 w-4 mr-2" />
                  {processing ? translate("registrations.details.validating") : translate("registrations.details.validateCustomer")}
                </Button>
              )}
              {registration.status === RegistrationStatus.APPROVED && (
                <Badge variant="default" className="gap-1">
                  <CheckCircle className="h-3 w-3" />
                  {translate("registrations.details.awaitingCron")}
                </Badge>
              )}
            </div>
          </CardHeader>
        </Card>

        <div className="grid gap-4 md:grid-cols-2">
          {/* Customer Information */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">{translate("registrations.details.customerInfo")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-start gap-2">
                <User className="h-4 w-4 text-muted-foreground mt-0.5" />
                <div>
                  <p className="text-sm font-medium">{translate("common.table.columns.name")}</p>
                  <p className="text-sm text-muted-foreground">
                    {registration.firstName || ""} {registration.lastName || translate("common.labels.notAvailable")}
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <FileJson className="h-4 w-4 text-muted-foreground mt-0.5" />
                <div>
                  <p className="text-sm font-medium">{translate("common.table.columns.customerNumber")}</p>
                  <p className="text-sm text-muted-foreground font-mono">
                    {registration.customerNumber}
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <Phone className="h-4 w-4 text-muted-foreground mt-0.5" />
                <div>
                  <p className="text-sm font-medium">{translate("common.table.columns.phone")}</p>
                  <p className="text-sm text-muted-foreground font-mono">
                    {registration.phoneNumber}
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <Mail className="h-4 w-4 text-muted-foreground mt-0.5" />
                <div>
                  <p className="text-sm font-medium">{translate("common.table.columns.email")}</p>
                  <p className="text-sm text-muted-foreground">
                    {registration.emailAddress || translate("common.labels.notAvailable")}
                  </p>
                </div>
              </div>
              {registration.company && (
                <div className="flex items-start gap-2">
                  <Building className="h-4 w-4 text-muted-foreground mt-0.5" />
                  <div>
                    <p className="text-sm font-medium">{translate("registrations.dialogs.add.company")}</p>
                    <p className="text-sm text-muted-foreground">
                      {registration.company}
                    </p>
                  </div>
                </div>
              )}
              {registration.profileType && (
                <div className="flex items-start gap-2">
                  <User className="h-4 w-4 text-muted-foreground mt-0.5" />
                  <div>
                    <p className="text-sm font-medium">{translate("registrations.dialogs.add.profileType")}</p>
                    <Badge variant="outline" className="text-xs">
                      {registration.profileType}
                    </Badge>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Request Metadata */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">{translate("registrations.details.requestMetadata")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-start gap-2">
                <MapPin className="h-4 w-4 text-muted-foreground mt-0.5" />
                <div>
                  <p className="text-sm font-medium">{translate("common.table.columns.sourceIp")}</p>
                  <p className="text-sm text-muted-foreground font-mono">
                    {registration.sourceIp}
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <FileJson className="h-4 w-4 text-muted-foreground mt-0.5" />
                <div>
                  <p className="text-sm font-medium">{translate("common.table.columns.source")}</p>
                  <Badge variant="outline" className="text-xs">
                    {registration.source}
                  </Badge>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <Calendar className="h-4 w-4 text-muted-foreground mt-0.5" />
                <div>
                  <p className="text-sm font-medium">{translate("common.table.columns.created")}</p>
                  <p className="text-sm text-muted-foreground">
                    {new Date(registration.createdAt).toLocaleString()}
                  </p>
                </div>
              </div>
              {registration.processedAt && (
                <div className="flex items-start gap-2">
                  <Calendar className="h-4 w-4 text-muted-foreground mt-0.5" />
                  <div>
                    <p className="text-sm font-medium">{translate("common.table.columns.lastUsed")}</p>
                    <p className="text-sm text-muted-foreground">
                      {new Date(registration.processedAt).toLocaleString()}
                    </p>
                  </div>
                </div>
              )}
              {registration.retryCount > 0 && (
                <div className="flex items-start gap-2">
                  <AlertCircle className="h-4 w-4 text-muted-foreground mt-0.5" />
                  <div>
                    <p className="text-sm font-medium">{translate("common.table.columns.retries")}</p>
                    <Badge variant="secondary" className="text-xs">
                      {translate("common.labels.records").replace("{count}", registration.retryCount.toString())}
                    </Badge>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Validation Data - Show if APPROVED */}
        {(() => {
          const validationData = (registration as any).validationData as
            | { accounts?: any[] }
            | undefined;

          if (registration.status !== RegistrationStatus.APPROVED || !validationData) {
            return null;
          }

          return (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">{translate("registrations.details.validationResults")}</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                <div>
                  <p className="text-sm font-medium mb-2">{translate("registrations.details.customerAccountsFound")}</p>
                  <div className="space-y-2">
                    {validationData.accounts?.map((account: any, index: number) => (
                      <div key={index} className="bg-muted p-3 rounded-md">
                        <div className="grid grid-cols-2 gap-2 text-sm">
                          <div>
                            <span className="font-medium">{translate("common.table.columns.account")}:</span> {account.accountId}
                          </div>
                          <div>
                            <span className="font-medium">{translate("common.table.columns.currency")}:</span> {account.currency || translate("common.labels.notAvailable")}
                          </div>
                          <div>
                            <span className="font-medium">{translate("common.table.columns.category")}:</span> {account.category || translate("common.labels.notAvailable")}
                          </div>
                          <div>
                            <span className="font-medium">{translate("common.table.columns.label")}:</span> {account.title || translate("common.labels.notAvailable")}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="bg-blue-50 dark:bg-blue-950 p-3 rounded-md border border-blue-200 dark:border-blue-800">
                  <p className="text-sm text-blue-900 dark:text-blue-100">
                    ✅ {translate("registrations.details.validatedSuccessMessage")}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
          );
        })()}

        {/* Processing Information */}
        {(registration.mobileUser || registration.processedByUser || registration.notes || registration.errorMessage) && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">{translate("registrations.details.processingInfo")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {registration.mobileUser && (
                <div>
                  <p className="text-sm font-medium mb-1">{translate("registrations.details.linkedUser")}</p>
                  <div className="bg-muted p-3 rounded-md">
                    <p className="text-sm">{translate("common.labels.id")}: {registration.mobileUser.id}</p>
                    <p className="text-sm">{translate("common.table.columns.username")}: {registration.mobileUser.username || translate("common.labels.notAvailable")}</p>
                    <p className="text-sm">{translate("common.table.columns.phone")}: {registration.mobileUser.phoneNumber || translate("common.labels.notAvailable")}</p>
                  </div>
                </div>
              )}
              {registration.processedByUser && (
                <div>
                  <p className="text-sm font-medium mb-1">{translate("registrations.details.processedBy")}</p>
                  <div className="bg-muted p-3 rounded-md">
                    <p className="text-sm">{registration.processedByUser.name || registration.processedByUser.email}</p>
                  </div>
                </div>
              )}
              {registration.notes && (
                <div>
                  <p className="text-sm font-medium mb-1">{translate("registrations.details.notes")}</p>
                  <div className="bg-muted p-3 rounded-md">
                    <p className="text-sm">{registration.notes}</p>
                  </div>
                </div>
              )}
              {registration.errorMessage && (
                <div>
                  <p className="text-sm font-medium mb-1 text-destructive">{translate("registrations.details.errorMessage")}</p>
                  <div className="bg-destructive/10 p-3 rounded-md border border-destructive/20">
                    <p className="text-sm text-destructive">{registration.errorMessage}</p>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}

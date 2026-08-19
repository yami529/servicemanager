"use client";

import { useState, useEffect, useCallback } from "react";
import { useQuery, useMutation, gql } from "@apollo/client";
import { useParams, useRouter } from "next/navigation";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/ui/status-badge";
import { FdhActionButton } from "@/components/ui/fdh-action-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { ExportButtons } from "@/components/ui/export-buttons";
import { DataTable, COMMON_TABLE_HEADERS, type DataTableColumn } from "@/components/data-table";
import { useI18n } from "@/components/providers/i18n-provider";
import { translateStatusOneWord, getCurrentMonthRange } from "@/lib/utils";
import { toast } from "sonner";
import { Settings, Bell, Save, RefreshCw, User } from "lucide-react";
import type { StatementTransaction } from "@/lib/services/core-banking";

const GET_ACCOUNT_DETAILS = gql`
  query GetAccountDetails($accountNumber: String!) {
    mobileUserAccount(accountNumber: $accountNumber) {
      id
      accountNumber
      accountName
      accountType
      currency
      categoryId
      categoryName
      accountStatus
      holderName
      balance
      workingBalance
      isPrimary
      isActive
      mobileUserId
      createdAt
      updatedAt
    }
    accountAlertSettings(accountNumber: $accountNumber) {
      id
      lowBalanceEnabled
      lowBalanceThreshold
      largeTransactionEnabled
      largeTransactionThreshold
      largeTransactionDebitOnly
      alertUnusualLocation
      alertMultipleFailedAttempts
      alertNewDeviceTransaction
      paymentDueEnabled
      paymentReminderInterval
      loginAlertMode
    }
  }
`;

const UPDATE_ALERT_SETTINGS = gql`
  mutation UpdateAlertSettings($settings: AccountAlertSettingsInput!) {
    updateAccountAlertSettings(settings: $settings) {
      id
      accountNumber
    }
  }
`;

interface Account {
  id: string;
  accountNumber: string;
  accountName?: string | null;
  accountType?: string | null;
  currency: string;
  categoryId?: string | null;
  categoryName?: string | null;
  accountStatus?: string | null;
  holderName?: string | null;
  balance?: string | null;
  workingBalance?: string | null;
  isPrimary: boolean;
  isActive: boolean;
  mobileUserId: string;
  createdAt: string;
  updatedAt: string;
}

export default function AccountDetailsPage() {
  const params = useParams();
  const router = useRouter();
  const { translate } = useI18n();
  const accountNumber = params.accountNumber as string;

  const { data, loading, error, refetch } = useQuery(GET_ACCOUNT_DETAILS, {
    variables: { accountNumber },
    skip: !accountNumber,
  });

  const [updateSettings, { loading: updating }] = useMutation(UPDATE_ALERT_SETTINGS);

  const account: Account | undefined = data?.mobileUserAccount;
  const alertSettings = data?.accountAlertSettings;

  // ── Alert settings form ──────────────────────────────────────────────────
  const [alertForm, setAlertForm] = useState<any>({
    lowBalanceEnabled: true,
    lowBalanceThreshold: "",
    largeTransactionEnabled: true,
    largeTransactionThreshold: "",
    largeTransactionDebitOnly: true,
    alertUnusualLocation: true,
    alertMultipleFailedAttempts: true,
    alertNewDeviceTransaction: true,
    paymentDueEnabled: true,
    paymentReminderInterval: "ONE_DAY",
    loginAlertMode: "NEW_DEVICE",
  });
  const [alertErrors, setAlertErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (alertSettings) {
      setAlertForm({
        lowBalanceEnabled: alertSettings.lowBalanceEnabled ?? true,
        lowBalanceThreshold: alertSettings.lowBalanceThreshold || "",
        largeTransactionEnabled: alertSettings.largeTransactionEnabled ?? true,
        largeTransactionThreshold: alertSettings.largeTransactionThreshold || "",
        largeTransactionDebitOnly: alertSettings.largeTransactionDebitOnly ?? true,
        alertUnusualLocation: alertSettings.alertUnusualLocation ?? true,
        alertMultipleFailedAttempts: alertSettings.alertMultipleFailedAttempts ?? true,
        alertNewDeviceTransaction: alertSettings.alertNewDeviceTransaction ?? true,
        paymentDueEnabled: alertSettings.paymentDueEnabled ?? true,
        paymentReminderInterval: alertSettings.paymentReminderInterval || "ONE_DAY",
        loginAlertMode: alertSettings.loginAlertMode || "NEW_DEVICE",
      });
    }
  }, [alertSettings]);

  const handleSaveAlerts = async () => {
    setAlertErrors({});
    const errs: Record<string, string> = {};

    if (alertForm.lowBalanceEnabled) {
      if (!alertForm.lowBalanceThreshold) errs.lowBalanceThreshold = "Required when enabled";
      else if (parseFloat(alertForm.lowBalanceThreshold) <= 0) errs.lowBalanceThreshold = "Must be greater than 0";
    }
    if (alertForm.largeTransactionEnabled) {
      if (!alertForm.largeTransactionThreshold) errs.largeTransactionThreshold = "Required when enabled";
      else if (parseFloat(alertForm.largeTransactionThreshold) <= 0) errs.largeTransactionThreshold = "Must be greater than 0";
    }
    if (alertForm.paymentDueEnabled && !alertForm.paymentReminderInterval) {
      errs.paymentReminderInterval = "Select a reminder interval";
    }
    if (!alertForm.loginAlertMode) errs.loginAlertMode = "Select a login alert mode";

    if (Object.keys(errs).length > 0) {
      setAlertErrors(errs);
      toast.error(translate("common.state.validationError") || "Please fix the form errors");
      return;
    }

    try {
      await updateSettings({ variables: { settings: { accountNumber, ...alertForm } } });
      await refetch();
      toast.success(translate("accounts.alerts.saveSuccess") || "Alert settings saved");
    } catch (err: any) {
      toast.error(err.message || translate("accounts.alerts.saveFailed") || "Failed to save alert settings");
    }
  };

  // ── Transactions ─────────────────────────────────────────────────────────
  const defaultRange = getCurrentMonthRange();
  const [txDateFrom, setTxDateFrom] = useState(defaultRange.from);
  const [txDateTo, setTxDateTo] = useState(defaultRange.to);
  const [transactions, setTransactions] = useState<StatementTransaction[]>([]);
  const [txCurrency, setTxCurrency] = useState(account?.currency || "");
  const [txLoading, setTxLoading] = useState(false);
  const [txFetched, setTxFetched] = useState(false);
  const [txError, setTxError] = useState<string | null>(null);

  useEffect(() => {
    if (account?.currency) {
      setTxCurrency(account.currency);
    }
  }, [account?.currency]);

  const fetchTransactions = useCallback(async () => {
    if (!accountNumber) return;
    setTxLoading(true);
    setTxError(null);
    try {
      const res = await fetch("/api/services/t24-transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountNumber,
          dateFrom: txDateFrom ? new Date(txDateFrom + "T00:00:00.000Z").toISOString() : undefined,
          dateTo: txDateTo ? new Date(txDateTo + "T23:59:59.999Z").toISOString() : undefined,
        }),
      });
      const payload = await res.json();
      if (!res.ok || !payload.success) throw new Error(payload.error || "Failed to fetch transactions");
      setTransactions(Array.isArray(payload.data) ? payload.data : []);
      setTxCurrency(payload.currency ?? account?.currency ?? "");
      setTxFetched(true);
    } catch (e: any) {
      setTxError(e.message);
      setTransactions([]);
      setTxFetched(true);
    } finally {
      setTxLoading(false);
    }
  }, [accountNumber, txDateFrom, txDateTo]);

  const txColumns: DataTableColumn<StatementTransaction>[] = [
    {
      id: "date",
      header: translate("common.table.columns.date"),
      accessor: (row) => (
        <span className="font-mono text-sm whitespace-nowrap">{row.date}</span>
      ),
      sortKey: "date",
    },
    {
      id: "valueDate",
      header: translate("common.table.columns.effectiveDate"),
      accessor: (row) => (
        <span className="font-mono text-sm whitespace-nowrap text-muted-foreground">{row.valueDate}</span>
      ),
    },
    {
      id: "description",
      header: translate("common.table.columns.description"),
      accessor: (row) => (
        <div className="text-sm min-w-[200px]">{row.description || row.narration || "-"}</div>
      ),
    },
    {
      id: "reference",
      header: translate("common.table.columns.reference"),
      accessor: (row) => (
        <span className="font-mono text-xs text-muted-foreground">{row.reference || "-"}</span>
      ),
    },
    {
      id: "debit",
      header: translate("common.table.columns.debit"),
      accessor: (row) => {
        if (row.debit == null) return <span className="text-muted-foreground">-</span>;
        return (
          <span className="font-mono text-sm text-destructive font-medium">
            {txCurrency} {row.debit.toLocaleString(undefined, { minimumFractionDigits: 2 })}
          </span>
        );
      },
      alignRight: true,
    },
    {
      id: "credit",
      header: translate("common.table.columns.credit"),
      accessor: (row) => {
        if (row.credit == null) return <span className="text-muted-foreground">-</span>;
        return (
          <span className="font-mono text-sm text-emerald-600 font-medium">
            {txCurrency} {row.credit.toLocaleString(undefined, { minimumFractionDigits: 2 })}
          </span>
        );
      },
      alignRight: true,
    },
    {
      id: "balance",
      header: translate("common.table.columns.balance"),
      accessor: (row) => (
        <span className="font-mono text-sm font-medium">
          {txCurrency} {row.balance.toLocaleString(undefined, { minimumFractionDigits: 2 })}
        </span>
      ),
      alignRight: true,
    },
  ];

  const exportColumns = [
    { header: translate("common.table.columns.date"), accessor: (r: StatementTransaction) => r.date },
    { header: translate("common.table.columns.effectiveDate"), accessor: (r: StatementTransaction) => r.valueDate },
    { header: translate("common.table.columns.description"), accessor: (r: StatementTransaction) => r.description || r.narration || "" },
    { header: translate("common.table.columns.reference"), accessor: (r: StatementTransaction) => r.reference || "" },
    { header: translate("common.table.columns.debit"), accessor: (r: StatementTransaction) => r.debit?.toString() ?? "" },
    { header: translate("common.table.columns.credit"), accessor: (r: StatementTransaction) => r.credit?.toString() ?? "" },
    { header: translate("common.table.columns.balance"), accessor: (r: StatementTransaction) => r.balance.toString() },
    { header: translate("common.table.columns.currency"), accessor: () => txCurrency },
  ];

  if (loading) {
    return (
      <div className="min-h-screen bg-background px-4 py-6 flex items-center justify-center">
        <RefreshCw className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (error || !account) {
    return (
      <div className="min-h-screen bg-background px-4 py-6">
        <p className="text-sm text-destructive mb-4">
          {error ? error.message : translate("common.state.error")}
        </p>
        <FdhActionButton variant="back" size="sm" onClick={() => router.push("/mobile-banking/accounts")}>
          {translate("common.actions.back")}
        </FdhActionButton>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background px-4 py-6">
      <div className="max-w-full mx-auto space-y-6">

        {/* Page header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold font-mono">{account.accountNumber}</h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              {account.holderName || account.accountName || translate("common.labels.notAvailable")}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <FdhActionButton
              variant="back"
              size="sm"
              onClick={() => router.push("/mobile-banking/accounts")}
            >
              {translate("common.actions.back")}
            </FdhActionButton>
          </div>
        </div>

        {/* Row 1: Overview + Settings side by side */}
        <div className="grid gap-6 lg:grid-cols-2">

          {/* Account Overview */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle>{translate("accounts.overview.title")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Balance — most prominent field */}
              <div className="rounded-md bg-muted/50 px-4 py-3">
                <p className="text-xs text-muted-foreground mb-0.5">{translate("common.table.columns.balance")}</p>
                {account.balance != null ? (
                  <div>
                    <p className="text-2xl font-bold font-mono">
                      {account.currency} {parseFloat(account.balance).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </p>
                    {account.workingBalance != null && account.workingBalance !== account.balance && (
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {translate("accounts.overview.working")}: {account.currency} {parseFloat(account.workingBalance).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </p>
                    )}
                  </div>
                ) : (
                  <p className="text-2xl font-bold text-muted-foreground">—</p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <p className="text-xs text-muted-foreground">{translate("common.table.columns.type")}</p>
                  <Badge variant="outline" className="mt-0.5 text-xs">
                    {account.accountType || translate("common.labels.notAvailable")}
                  </Badge>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">{translate("common.table.columns.status")}</p>
                  <div className="flex flex-col gap-1 mt-0.5">
                    {account.isPrimary && (
                      <StatusBadge status="PRIMARY" label={translateStatusOneWord("PRIMARY", translate, "PRIMARY")} tone="info" size="sm" />
                    )}
                    {account.accountStatus && (
                      <StatusBadge status={account.accountStatus} label={translateStatusOneWord(account.accountStatus, translate, account.accountStatus)} size="sm" />
                    )}
                    {!account.isActive && (
                      <StatusBadge status="INACTIVE" label={translateStatusOneWord("INACTIVE", translate, "INACTIVE")} size="sm" />
                    )}
                  </div>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">{translate("common.table.columns.category")}</p>
                  <p className="font-medium mt-0.5">{account.categoryName || translate("common.labels.notAvailable")}</p>
                  {account.categoryId && (
                    <p className="text-xs text-muted-foreground">{translate("common.labels.id")}: {account.categoryId}</p>
                  )}
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">{translate("common.table.columns.currency")}</p>
                  <p className="font-medium mt-0.5">{account.currency}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">{translate("common.table.columns.account")}</p>
                  <p className="font-medium mt-0.5">{account.accountName || translate("common.labels.notAvailable")}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">{translate("mobileUsers.userDetails.profile.memberSince")}</p>
                  <p className="font-medium mt-0.5 text-sm">
                    {new Date(account.createdAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}
                  </p>
                </div>
              </div>

              {/* Link to owner's user detail page */}
              <div className="pt-2 border-t">
                <FdhActionButton
                  variant="view"
                  size="sm"
                  icon={<User className="h-4 w-4" />}
                  onClick={() => router.push(`/mobile-banking/users/${account.mobileUserId}`)}
                >
                  {translate("accounts.overview.viewUser")}
                </FdhActionButton>
              </div>
            </CardContent>
          </Card>

          {/* Account Settings */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center gap-2">
                <Settings className="h-4 w-4 text-muted-foreground" />
                <CardTitle>{translate("accounts.settings.title")}</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-start justify-between rounded-md border px-4 py-3">
                <div>
                  <p className="text-sm font-medium">{translate("accounts.settings.primary.title")}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {translate("accounts.settings.primary.desc")}
                  </p>
                </div>
                <FdhActionButton
                  variant="approve"
                  size="sm"
                  disabled={account.isPrimary}
                >
                  {account.isPrimary
                    ? translate("accounts.settings.primary.alreadyPrimary")
                    : translate("accounts.settings.primary.setAsPrimary")}
                </FdhActionButton>
              </div>

              <div className="flex items-start justify-between rounded-md border px-4 py-3">
                <div>
                  <p className="text-sm font-medium">{translate("common.table.columns.status")}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {account.isActive
                      ? translate("accounts.settings.status.deactivateDesc")
                      : translate("accounts.settings.status.activateDesc")}
                  </p>
                </div>
                <FdhActionButton
                  variant={account.isActive ? "delete" : "approve"}
                  size="sm"
                >
                  {account.isActive
                    ? translate("common.actions.deactivate")
                    : translate("common.actions.activate")}
                </FdhActionButton>
              </div>

              <div className="flex items-start justify-between rounded-md border px-4 py-3">
                <div>
                  <p className="text-sm font-medium">{translate("accounts.settings.sync.title")}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {translate("accounts.settings.sync.desc")}
                  </p>
                </div>
                <FdhActionButton variant="view" size="sm" onClick={() => void refetch()}>
                  {translate("accounts.settings.sync.action")}
                </FdhActionButton>
              </div>

              <div className="flex items-start justify-between rounded-md border border-destructive/30 bg-destructive/5 px-4 py-3">
                <div>
                  <p className="text-sm font-medium text-destructive">
                    {translate("accounts.settings.remove.title")}
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {translate("accounts.settings.remove.desc")}
                  </p>
                </div>
                <FdhActionButton variant="delete" size="sm">
                  {translate("common.actions.remove")}
                </FdhActionButton>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Row 2: Transactions — full width */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <CardTitle>{translate("mobileUsers.userDetails.transactions.title")}</CardTitle>
              <div className="flex flex-wrap items-center gap-3">
                {/* Date range filter */}
                <div className="flex items-center gap-2">
                  <label className="text-sm text-muted-foreground">{translate("common.date.from")}</label>
                  <Input
                    type="date"
                    value={txDateFrom}
                    onChange={(e) => setTxDateFrom(e.target.value)}
                    className="h-8 w-auto text-sm"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <label className="text-sm text-muted-foreground">{translate("common.date.to")}</label>
                  <Input
                    type="date"
                    value={txDateTo}
                    onChange={(e) => setTxDateTo(e.target.value)}
                    className="h-8 w-auto text-sm"
                  />
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8"
                  onClick={() => {
                    const range = getCurrentMonthRange();
                    setTxDateFrom(range.from);
                    setTxDateTo(range.to);
                  }}
                >
                  {translate("common.date.thisMonth")}
                </Button>
                <Button
                  variant={txFetched ? "outline" : "default"}
                  size="sm"
                  className={`h-8 ${txFetched ? "text-muted-foreground" : ""}`}
                  onClick={fetchTransactions}
                  disabled={txLoading}
                >
                  <RefreshCw className={`h-4 w-4 mr-2 ${txLoading ? "animate-spin" : ""}`} />
                  {txFetched
                    ? translate("common.actions.refresh")
                    : translate("accounts.transactions.load")}
                </Button>
                {transactions.length > 0 && (
                  <ExportButtons
                    data={transactions}
                    columns={exportColumns}
                    filename={`transactions-${account.accountNumber}-${txDateFrom}-${txDateTo}`}
                    pdfTitle={`${account.accountNumber} — Transactions`}
                  />
                )}
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {!txFetched && !txLoading ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                {translate("accounts.transactions.prompt")}
              </p>
            ) : (
              <>
                {txError && (
                  <p className="text-sm text-destructive mb-4">{txError}</p>
                )}
                <DataTable
                  data={transactions}
                  columns={txColumns}
                  pageSize={20}
                  showRowNumbers
                  rowNumberHeader={COMMON_TABLE_HEADERS.index}
                  serverLoading={txLoading && transactions.length === 0}
                  searchableKeys={["date", "description", "reference", "narration"]}
                  searchPlaceholder={translate("common.actions.searchPlaceholder")}
                  initialSortKey="date"
                />
              </>
            )}
          </CardContent>
        </Card>

        {/* Row 3: Account Alerts */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Bell className="h-4 w-4 text-muted-foreground" />
                <CardTitle>{translate("accounts.alerts.title")}</CardTitle>
              </div>
              <FdhActionButton
                variant="approve"
                size="sm"
                onClick={handleSaveAlerts}
                disabled={updating}
                icon={<Save className="size-4" />}
              >
                {updating ? translate("common.state.saving") : translate("common.actions.save")}
              </FdhActionButton>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4 md:grid-cols-2 items-stretch">

              {/* Left col: Suspicious Activity + Payment Reminders + Login Notifications */}
              <div className="flex flex-col gap-4">

                <div className="rounded-md border p-4 space-y-3 flex-1">
                  <p className="text-sm font-medium">{translate("accounts.alerts.suspicious.title")}</p>
                  <div className="space-y-2">
                    {[
                      { key: "alertUnusualLocation", label: translate("accounts.alerts.suspicious.location") },
                      { key: "alertMultipleFailedAttempts", label: translate("accounts.alerts.suspicious.failedLogins") },
                      { key: "alertNewDeviceTransaction", label: translate("accounts.alerts.suspicious.newDevice") },
                    ].map(({ key, label }) => (
                      <div key={key} className="flex items-center gap-2">
                        <Switch
                          id={key}
                          checked={alertForm[key]}
                          onCheckedChange={(v) => setAlertForm({ ...alertForm, [key]: v })}
                        />
                        <Label htmlFor={key} className="text-xs font-normal">{label}</Label>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-md border p-4 space-y-3 flex-1">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-medium">{translate("accounts.alerts.paymentReminders.title")}</p>
                    </div>
                    <Switch
                      checked={alertForm.paymentDueEnabled}
                      onCheckedChange={(v) => setAlertForm({ ...alertForm, paymentDueEnabled: v })}
                    />
                  </div>
                  <RadioGroup
                    value={alertForm.paymentReminderInterval}
                    onValueChange={(v) => setAlertForm({ ...alertForm, paymentReminderInterval: v })}
                    disabled={!alertForm.paymentDueEnabled}
                    className="space-y-1"
                  >
                    {[
                      { value: "ONE_WEEK", label: translate("accounts.alerts.paymentReminders.oneWeek") },
                      { value: "THREE_DAYS", label: translate("accounts.alerts.paymentReminders.threeDays") },
                      { value: "ONE_DAY", label: translate("accounts.alerts.paymentReminders.oneDay") },
                    ].map(({ value, label }) => (
                      <div key={value} className="flex items-center gap-2">
                        <RadioGroupItem value={value} id={value} />
                        <Label htmlFor={value} className="text-xs font-normal">{label}</Label>
                      </div>
                    ))}
                  </RadioGroup>
                  {alertErrors.paymentReminderInterval && (
                    <p className="text-xs text-destructive">{alertErrors.paymentReminderInterval}</p>
                  )}
                </div>

                <div className="rounded-md border p-4 space-y-3 flex-1">
                  <p className="text-sm font-medium">{translate("accounts.alerts.loginNotifications.title")}</p>
                  <RadioGroup
                    value={alertForm.loginAlertMode}
                    onValueChange={(v) => setAlertForm({ ...alertForm, loginAlertMode: v })}
                    className="space-y-1"
                  >
                    {[
                      { value: "EVERY_LOGIN", label: translate("accounts.alerts.loginNotifications.every") },
                      { value: "NEW_DEVICE", label: translate("accounts.alerts.loginNotifications.newDevice") },
                      { value: "NEW_LOCATION", label: translate("accounts.alerts.loginNotifications.newLocation") },
                    ].map(({ value, label }) => (
                      <div key={value} className="flex items-center gap-2">
                        <RadioGroupItem value={value} id={`login-${value}`} />
                        <Label htmlFor={`login-${value}`} className="text-xs font-normal">{label}</Label>
                      </div>
                    ))}
                  </RadioGroup>
                  {alertErrors.loginAlertMode && (
                    <p className="text-xs text-destructive">{alertErrors.loginAlertMode}</p>
                  )}
                </div>

              </div>

              {/* Right col: Large Transaction + Low Balance */}
              <div className="flex flex-col gap-4">

                <div className="rounded-md border p-4 space-y-3 flex-1">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-medium">{translate("accounts.alerts.largeTransaction.title")}</p>
                      <p className="text-xs text-muted-foreground">{translate("accounts.alerts.largeTransaction.desc")}</p>
                    </div>
                    <Switch
                      checked={alertForm.largeTransactionEnabled}
                      onCheckedChange={(v) => setAlertForm({ ...alertForm, largeTransactionEnabled: v })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="largeTransactionThreshold" className="text-xs">
                      {translate("accounts.alerts.threshold")} ({account.currency})
                    </Label>
                    <Input
                      id="largeTransactionThreshold"
                      type="number"
                      value={alertForm.largeTransactionThreshold}
                      onChange={(e) => {
                        setAlertForm({ ...alertForm, largeTransactionThreshold: e.target.value });
                        if (alertErrors.largeTransactionThreshold) setAlertErrors({ ...alertErrors, largeTransactionThreshold: "" });
                      }}
                      disabled={!alertForm.largeTransactionEnabled}
                      className={alertErrors.largeTransactionThreshold ? "border-destructive" : ""}
                    />
                    {alertErrors.largeTransactionThreshold && (
                      <p className="text-xs text-destructive">{alertErrors.largeTransactionThreshold}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <Switch
                      id="debitOnly"
                      checked={alertForm.largeTransactionDebitOnly}
                      onCheckedChange={(v) => setAlertForm({ ...alertForm, largeTransactionDebitOnly: v })}
                      disabled={!alertForm.largeTransactionEnabled}
                    />
                    <Label htmlFor="debitOnly" className="text-xs">{translate("accounts.alerts.largeTransaction.debitOnly")}</Label>
                  </div>
                </div>

                <div className="rounded-md border p-4 space-y-3 flex-1">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-medium">{translate("accounts.alerts.lowBalance.title")}</p>
                      <p className="text-xs text-muted-foreground">{translate("accounts.alerts.lowBalance.desc")}</p>
                    </div>
                    <Switch
                      checked={alertForm.lowBalanceEnabled}
                      onCheckedChange={(v) => setAlertForm({ ...alertForm, lowBalanceEnabled: v })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="lowBalanceThreshold" className="text-xs">
                      {translate("accounts.alerts.threshold")} ({account.currency})
                    </Label>
                    <Input
                      id="lowBalanceThreshold"
                      type="number"
                      value={alertForm.lowBalanceThreshold}
                      onChange={(e) => {
                        setAlertForm({ ...alertForm, lowBalanceThreshold: e.target.value });
                        if (alertErrors.lowBalanceThreshold) setAlertErrors({ ...alertErrors, lowBalanceThreshold: "" });
                      }}
                      disabled={!alertForm.lowBalanceEnabled}
                      className={alertErrors.lowBalanceThreshold ? "border-destructive" : ""}
                    />
                    {alertErrors.lowBalanceThreshold && (
                      <p className="text-xs text-destructive">{alertErrors.lowBalanceThreshold}</p>
                    )}
                  </div>
                </div>

              </div>

            </div>
          </CardContent>
        </Card>

      </div>
    </div>
  );
}

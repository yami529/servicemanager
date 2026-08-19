"use client";

import {
    updateWalletSuspenseAccount,
    updateOutboundSuspenseAccount,
    updateDefaultCurrency,
    updateRegion,
    updateSecurityPolicy,
    updateRegistrationRequestsEnabled,
    updateOtpPolicy,
    updateCardlessWithdrawalSettings,
    updateMiniStatementSettings,
    updateEmailSettings,
    updateSmsSettings,
    testEmailSettings,
} from "./actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from "@/components/ui/card";
import { useI18n } from "@/components/providers/i18n-provider";
import { useActionState, useEffect, useState } from "react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { REGIONS } from "@/lib/config/region-config";

interface SettingsFormProps {
    walletSuspenseAccount: string;
    outboundSuspenseAccount: string;
    defaultCurrency: string;
    region: string;
    passwordExpiryDays: number;
    registrationRequestsEnabled: boolean;
    otpTtlSeconds: number;
    otpMaxAttempts: number;
    otpVerifiedTokenTtlSeconds: number;
    cardlessWithdrawalExpiryMinutes: number;
    miniStatementLimit: number;
    smtpHost: string;
    smtpPort: number;
    smtpSecure: boolean;
    smtpUser: string;
    smtpPassword: string;
    smtpFrom: string;
    emailProvider: string;
    emailConfig: Record<string, string>;
    smsProvider: string;
    smsConfig: Record<string, string>;
}

const EMAIL_PROVIDERS: Record<
    string,
    { label: string; fields: { key: string; label: string; type?: string; placeholder?: string }[] }
> = {
    smtp: {
        label: "SMTP",
        fields: [
            { key: "host", label: "SMTP Host" },
            { key: "port", label: "SMTP Port" },
            { key: "secure", label: "Use SSL/TLS (true/false)" },
            { key: "user", label: "SMTP User" },
            { key: "password", label: "SMTP Password", type: "password" },
        ],
    },
    resend: {
        label: "Resend",
        fields: [
            { key: "api_key", label: "Resend API Key", type: "password" },
        ],
    },
};

const SMS_PROVIDERS: Record<
    string,
    { label: string; fields: { key: string; label: string; type?: string; placeholder?: string }[] }
> = {
    esb: {
        label: "ESB Gateway",
        fields: [
            { key: "url", label: "ESB SMS URL" },
            { key: "username", label: "Username" },
            { key: "password", label: "Password", type: "password" },
            { key: "client_id", label: "Client ID" },
        ],
    },
    twilio: {
        label: "Twilio",
        fields: [
            { key: "account_sid", label: "Account SID" },
            { key: "auth_token", label: "Auth Token", type: "password" },
            { key: "from_number", label: "From Phone Number", placeholder: "+1234567890" },
        ],
    },
    africastalking: {
        label: "Africa's Talking",
        fields: [
            { key: "username", label: "Username" },
            { key: "api_key", label: "API Key", type: "password" },
            { key: "sender_id", label: "Sender ID", placeholder: "FDHBank" },
        ],
    },
    clickatell: {
        label: "Clickatell",
        fields: [{ key: "api_key", label: "API Key", type: "password" }],
    },
    messagebird: {
        label: "MessageBird",
        fields: [
            { key: "access_key", label: "Access Key", type: "password" },
            { key: "originator", label: "Originator", placeholder: "FDHBank" },
        ],
    },
};

function useActionToast(state: any, router: ReturnType<typeof useRouter>) {
    useEffect(() => {
        if (!state?.message) return;
        if (state.approvalRequired) {
            toast.success("Submitted for approval", { description: state.message });
            router.push("/administration/approvals");
        } else if (state.success) {
            toast.success("Success", { description: state.message });
        } else {
            toast.error("Error", { description: state.message });
        }
    }, [state, router]);
}

export function SettingsForm({
    walletSuspenseAccount,
    outboundSuspenseAccount,
    defaultCurrency,
    region,
    passwordExpiryDays,
    registrationRequestsEnabled,
    otpTtlSeconds,
    otpMaxAttempts,
    otpVerifiedTokenTtlSeconds,
    cardlessWithdrawalExpiryMinutes,
    miniStatementLimit,
    smtpHost,
    smtpPort,
    smtpSecure,
    smtpUser,
    smtpPassword,
    smtpFrom,
    emailProvider,
    emailConfig,
    smsProvider,
    smsConfig,
}: SettingsFormProps) {
    const { translate } = useI18n();
    const router = useRouter();

    const [walletState, walletAction, isWalletPending] = useActionState(updateWalletSuspenseAccount, { message: "", success: false });
    const [outboundState, outboundAction, isOutboundPending] = useActionState(updateOutboundSuspenseAccount, { message: "", success: false });
    const [currencyState, currencyAction, isCurrencyPending] = useActionState(updateDefaultCurrency, { message: "", success: false });
    const [regionState, regionAction, isRegionPending] = useActionState(updateRegion, { message: "", success: false });
    const [securityState, securityAction, isSecurityPending] = useActionState(updateSecurityPolicy, { message: "", success: false });
    const [registrationState, registrationAction, isRegistrationPending] = useActionState(updateRegistrationRequestsEnabled, { message: "", success: false });
    const [otpState, otpAction, isOtpPending] = useActionState(updateOtpPolicy, { message: "", success: false });
    const [cardlessState, cardlessAction, isCardlessPending] = useActionState(updateCardlessWithdrawalSettings, { message: "", success: false });
    const [miniStatementState, miniStatementAction, isMiniStatementPending] = useActionState(updateMiniStatementSettings, { message: "", success: false });
    const [emailState, emailAction, isEmailPending] = useActionState(updateEmailSettings, { message: "", success: false });
    const [smsState, smsAction, isSmsPending] = useActionState(updateSmsSettings, { message: "", success: false });
    const [testEmailState, testEmailAction, isTestEmailPending] = useActionState(testEmailSettings, { message: "", success: false });

    useActionToast(walletState, router);
    useActionToast(outboundState, router);
    useActionToast(currencyState, router);
    useActionToast(regionState, router);
    useActionToast(securityState, router);
    useActionToast(registrationState, router);
    useActionToast(otpState, router);
    useActionToast(cardlessState, router);
    useActionToast(miniStatementState, router);
    useActionToast(emailState, router);
    useActionToast(smsState, router);
    useActionToast(testEmailState, router);

    const [registrationEnabled, setRegistrationEnabled] = useState(registrationRequestsEnabled);
    const [selectedRegion, setSelectedRegion] = useState(region || "malawi");
    const [selectedEmailProvider, setSelectedEmailProvider] = useState(emailProvider || "smtp");
    const [emailConfigValues, setEmailConfigValues] = useState<Record<string, string>>(emailConfig || {});
    const [selectedSmsProvider, setSelectedSmsProvider] = useState(smsProvider || "esb");
    const [smsConfigValues, setSmsConfigValues] = useState<Record<string, string>>(smsConfig || {});

    const emailProviderDef = EMAIL_PROVIDERS[selectedEmailProvider] || EMAIL_PROVIDERS.smtp;
    const smsProviderDef = SMS_PROVIDERS[selectedSmsProvider] || SMS_PROVIDERS.esb;

    function handleEmailConfigChange(key: string, value: string) {
        setEmailConfigValues((prev) => ({ ...prev, [key]: value }));
    }

    function handleEmailProviderChange(value: string) {
        setSelectedEmailProvider(value);
        setEmailConfigValues({});
    }

    function handleSmsConfigChange(key: string, value: string) {
        setSmsConfigValues((prev) => ({ ...prev, [key]: value }));
    }

    function handleSmsProviderChange(value: string) {
        setSelectedSmsProvider(value);
        setSmsConfigValues({});
    }

    return (
        <div className="container mx-auto py-10">
            <h1 className="text-3xl font-bold mb-8">{translate("systemSettings.title")}</h1>

            <div className="grid gap-6">
                <Card>
                    <CardHeader>
                        <CardTitle>Wallet Suspense Account</CardTitle>
                        <CardDescription>
                            Account used to hold funds during wallet transfers, external transfers, and fund reservations.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <form action={walletAction} className="space-y-4">
                            <div className="grid w-full max-w-sm items-center gap-1.5">
                                <Label htmlFor="wallet_suspense_account">Wallet Suspense Account</Label>
                                <Input
                                    type="text"
                                    id="wallet_suspense_account"
                                    name="wallet_suspense_account"
                                    defaultValue={walletSuspenseAccount}
                                    placeholder="e.g. 1520000114607"
                                />
                            </div>
                            <Button type="submit" disabled={isWalletPending}>
                                {isWalletPending ? "Saving..." : "Save Wallet Suspense Account"}
                            </Button>
                        </form>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader>
                        <CardTitle>Outbound Suspense Account</CardTitle>
                        <CardDescription>
                            Suspense account used for outbound bank transfers and external payments.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <form action={outboundAction} className="space-y-4">
                            <div className="grid w-full max-w-sm items-center gap-1.5">
                                <Label htmlFor="outbound_suspense_account">Outbound Suspense Account</Label>
                                <Input
                                    type="text"
                                    id="outbound_suspense_account"
                                    name="outbound_suspense_account"
                                    defaultValue={outboundSuspenseAccount}
                                    placeholder="e.g. 1520000114608"
                                />
                            </div>
                            <Button type="submit" disabled={isOutboundPending}>
                                {isOutboundPending ? "Saving..." : "Save Outbound Suspense Account"}
                            </Button>
                        </form>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader>
                        <CardTitle>Local Currency</CardTitle>
                        <CardDescription>
                            Default ISO 4217 currency code used across fund reservations and transaction processing.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <form action={currencyAction} className="space-y-4">
                            <div className="grid w-full max-w-sm items-center gap-1.5">
                                <Label htmlFor="default_currency">Currency Code</Label>
                                <Input
                                    type="text"
                                    id="default_currency"
                                    name="default_currency"
                                    defaultValue={defaultCurrency}
                                    placeholder="e.g. MWK"
                                    maxLength={3}
                                    className="uppercase"
                                />
                                <p className="text-xs text-muted-foreground">3-letter ISO code (e.g. MWK, MZN, USD)</p>
                            </div>
                            <Button type="submit" disabled={isCurrencyPending}>
                                {isCurrencyPending ? "Saving..." : "Save Currency"}
                            </Button>
                        </form>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader>
                        <CardTitle>Region</CardTitle>
                        <CardDescription>
                            Active core-banking region. Selecting a region switches which core-banking
                            host the system targets for account, balance, and transaction operations.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <form action={regionAction} className="space-y-4">
                            <input type="hidden" name="region" value={selectedRegion} />
                            <div className="grid w-full max-w-sm items-center gap-1.5">
                                <Label htmlFor="region_select">Region</Label>
                                <Select value={selectedRegion} onValueChange={setSelectedRegion}>
                                    <SelectTrigger id="region_select">
                                        <SelectValue placeholder="Select region" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {Object.entries(REGIONS).map(([key, { label }]) => (
                                            <SelectItem key={key} value={key}>
                                                {label}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                                <p className="text-xs text-muted-foreground">
                                    Currency for this region: {REGIONS[selectedRegion as keyof typeof REGIONS]?.currency ?? "—"}.
                                    Changing the region does not automatically update the default currency.
                                </p>
                            </div>
                            <Button type="submit" disabled={isRegionPending}>
                                {isRegionPending ? "Saving..." : "Save Region"}
                            </Button>
                        </form>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader>
                        <CardTitle>Security Policy</CardTitle>
                        <CardDescription>
                            Configure password rotation requirements for all admin users.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <form action={securityAction} className="space-y-4">
                            <div className="grid w-full max-w-sm items-center gap-1.5">
                                <Label htmlFor="password_expiry_days">Password Expiry (days)</Label>
                                <Input
                                    type="number"
                                    id="password_expiry_days"
                                    name="password_expiry_days"
                                    min={0}
                                    defaultValue={passwordExpiryDays}
                                />
                                <p className="text-xs text-muted-foreground">Set to 0 to disable password expiry.</p>
                            </div>
                            <Button type="submit" disabled={isSecurityPending}>
                                {isSecurityPending ? "Saving..." : "Save Security Policy"}
                            </Button>
                        </form>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader>
                        <CardTitle>Admin Registration Requests</CardTitle>
                        <CardDescription>
                            Allow or block the creation of new mobile-banking registration requests from the admin portal.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <form action={registrationAction} className="space-y-4">
                            <input type="hidden" name="enabled" value={registrationEnabled ? "true" : "false"} />
                            <div className="flex items-center justify-between w-full max-w-sm">
                                <Label htmlFor="registration_requests_enabled" className="cursor-pointer">
                                    Accept registration requests
                                </Label>
                                <Switch
                                    id="registration_requests_enabled"
                                    name="registration_requests_enabled"
                                    checked={registrationEnabled}
                                    onCheckedChange={(checked) => setRegistrationEnabled(checked)}
                                    disabled={isRegistrationPending}
                                />
                            </div>
                            <p className="text-xs text-muted-foreground">
                                When disabled, admins cannot create new registration requests and the API will reject them.
                            </p>
                            <Button type="submit" disabled={isRegistrationPending}>
                                {isRegistrationPending ? "Saving..." : "Save Registration Setting"}
                            </Button>
                        </form>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader>
                        <CardTitle>OTP Policy</CardTitle>
                        <CardDescription>
                            Configure OTP lifetime and verification attempt limits.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <form action={otpAction} className="space-y-4">
                            <div className="grid w-full max-w-sm items-center gap-1.5">
                                <Label htmlFor="otp_ttl_seconds">OTP TTL (seconds)</Label>
                                <Input
                                    type="number"
                                    id="otp_ttl_seconds"
                                    name="otp_ttl_seconds"
                                    min={1}
                                    defaultValue={otpTtlSeconds}
                                />
                            </div>
                            <div className="grid w-full max-w-sm items-center gap-1.5">
                                <Label htmlFor="otp_max_attempts">Max Attempts</Label>
                                <Input
                                    type="number"
                                    id="otp_max_attempts"
                                    name="otp_max_attempts"
                                    min={1}
                                    defaultValue={otpMaxAttempts}
                                />
                            </div>
                            <div className="grid w-full max-w-sm items-center gap-1.5">
                                <Label htmlFor="otp_verified_token_ttl_seconds">Verified Token TTL (seconds)</Label>
                                <Input
                                    type="number"
                                    id="otp_verified_token_ttl_seconds"
                                    name="otp_verified_token_ttl_seconds"
                                    min={1}
                                    defaultValue={otpVerifiedTokenTtlSeconds}
                                />
                            </div>
                            <Button type="submit" disabled={isOtpPending}>
                                {isOtpPending ? "Saving..." : "Save OTP Policy"}
                            </Button>
                        </form>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader>
                        <CardTitle>Cardless Withdrawal</CardTitle>
                        <CardDescription>
                            Configure how long generated cardless withdrawal PINs remain valid.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <form action={cardlessAction} className="space-y-4">
                            <div className="grid w-full max-w-sm items-center gap-1.5">
                                <Label htmlFor="cardless_withdrawal_expiry_minutes">PIN Expiry (minutes)</Label>
                                <Input
                                    type="number"
                                    id="cardless_withdrawal_expiry_minutes"
                                    name="cardless_withdrawal_expiry_minutes"
                                    min={1}
                                    defaultValue={cardlessWithdrawalExpiryMinutes}
                                />
                            </div>
                            <Button type="submit" disabled={isCardlessPending}>
                                {isCardlessPending ? "Saving..." : "Save Cardless Settings"}
                            </Button>
                        </form>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader>
                        <CardTitle>Mini Statement</CardTitle>
                        <CardDescription>
                            Maximum number of transactions returned in mini-statements.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <form action={miniStatementAction} className="space-y-4">
                            <div className="grid w-full max-w-sm items-center gap-1.5">
                                <Label htmlFor="mini_statement_limit">Transaction Limit</Label>
                                <Input
                                    type="number"
                                    id="mini_statement_limit"
                                    name="mini_statement_limit"
                                    min={1}
                                    defaultValue={miniStatementLimit}
                                />
                            </div>
                            <Button type="submit" disabled={isMiniStatementPending}>
                                {isMiniStatementPending ? "Saving..." : "Save Mini Statement Limit"}
                            </Button>
                        </form>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader>
                        <CardTitle>Email Provider</CardTitle>
                        <CardDescription>
                            Choose the email delivery provider and enter provider-specific credentials.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <form action={emailAction} className="space-y-4">
                            <input type="hidden" name="email_provider" value={selectedEmailProvider} />
                            <div className="grid w-full max-w-sm items-center gap-1.5">
                                <Label htmlFor="email_provider_select">Provider</Label>
                                <Select value={selectedEmailProvider} onValueChange={handleEmailProviderChange}>
                                    <SelectTrigger id="email_provider_select">
                                        <SelectValue placeholder="Select email provider" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {Object.entries(EMAIL_PROVIDERS).map(([key, { label }]) => (
                                            <SelectItem key={key} value={key}>
                                                {label}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>

                            {emailProviderDef.fields.map((field) => (
                                <div key={field.key} className="grid w-full max-w-sm items-center gap-1.5">
                                    <Label htmlFor={`email_config_${field.key}`}>{field.label}</Label>
                                    <Input
                                        type={field.type || "text"}
                                        id={`email_config_${field.key}`}
                                        name={`email_config_${field.key}`}
                                        value={emailConfigValues[field.key] || ""}
                                        onChange={(e) => handleEmailConfigChange(field.key, e.target.value)}
                                        placeholder={field.placeholder || ""}
                                    />
                                </div>
                            ))}

                            <div className="grid w-full max-w-sm items-center gap-1.5">
                                <Label htmlFor="smtp_from">From Address</Label>
                                <Input type="email" id="smtp_from" name="smtp_from" defaultValue={smtpFrom} placeholder="noreply@example.com" />
                            </div>
                            <Button type="submit" disabled={isEmailPending}>
                                {isEmailPending ? "Saving..." : "Save Email Settings"}
                            </Button>
                        </form>

                        <hr className="my-6" />

                        <form action={testEmailAction} className="space-y-4">
                            <div className="grid w-full max-w-sm items-center gap-1.5">
                                <Label htmlFor="test_email_address">Test Email Address</Label>
                                <Input
                                    type="email"
                                    id="test_email_address"
                                    name="test_email_address"
                                    placeholder="jimmykamanga@gmail.com"
                                />
                            </div>
                            <Button type="submit" variant="outline" disabled={isTestEmailPending}>
                                {isTestEmailPending ? "Sending..." : "Send Test Email"}
                            </Button>
                        </form>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader>
                        <CardTitle>SMS Provider</CardTitle>
                        <CardDescription>
                            Choose the SMS gateway provider and enter provider-specific credentials.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <form action={smsAction} className="space-y-4">
                            <input type="hidden" name="sms_provider" value={selectedSmsProvider} />
                            <div className="grid w-full max-w-sm items-center gap-1.5">
                                <Label htmlFor="sms_provider_select">Provider</Label>
                                <Select value={selectedSmsProvider} onValueChange={handleSmsProviderChange}>
                                    <SelectTrigger id="sms_provider_select">
                                        <SelectValue placeholder="Select SMS provider" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {Object.entries(SMS_PROVIDERS).map(([key, { label }]) => (
                                            <SelectItem key={key} value={key}>
                                                {label}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>

                            {smsProviderDef.fields.map((field) => (
                                <div key={field.key} className="grid w-full max-w-sm items-center gap-1.5">
                                    <Label htmlFor={`sms_config_${field.key}`}>{field.label}</Label>
                                    <Input
                                        type={field.type || "text"}
                                        id={`sms_config_${field.key}`}
                                        name={`sms_config_${field.key}`}
                                        value={smsConfigValues[field.key] || ""}
                                        onChange={(e) => handleSmsConfigChange(field.key, e.target.value)}
                                        placeholder={field.placeholder || ""}
                                    />
                                </div>
                            ))}

                            <Button type="submit" disabled={isSmsPending}>
                                {isSmsPending ? "Saving..." : "Save SMS Settings"}
                            </Button>
                        </form>
                    </CardContent>
                </Card>
            </div>
        </div>
    );
}

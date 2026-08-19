
import { ConfigurationService } from "@/lib/services/configuration-service";
import { SettingsForm } from "./settings-form";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
    try {
        const [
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
        ] = await Promise.all([
            ConfigurationService.getWalletSuspenseAccount(),
            ConfigurationService.getOutboundSuspenseAccount(),
            ConfigurationService.getDefaultCurrency(),
            ConfigurationService.getRegion(),
            ConfigurationService.getPasswordExpiryDays(),
            ConfigurationService.getRegistrationRequestsEnabled(),
            ConfigurationService.getOtpTtlSeconds(),
            ConfigurationService.getOtpMaxAttempts(),
            ConfigurationService.getOtpVerifiedTokenTtlSeconds(),
            ConfigurationService.getCardlessWithdrawalExpiryMinutes(),
            ConfigurationService.getMiniStatementLimit(),
            ConfigurationService.getSmtpHost(),
            ConfigurationService.getSmtpPort(),
            ConfigurationService.getSmtpSecure(),
            ConfigurationService.getSmtpUser(),
            ConfigurationService.getSmtpPassword(),
            ConfigurationService.getSmtpFrom(),
            ConfigurationService.getEmailProvider(),
            ConfigurationService.getEmailConfig(),
            ConfigurationService.getSmsProvider(),
            ConfigurationService.getSmsConfig(),
        ]);

        return <SettingsForm
            walletSuspenseAccount={walletSuspenseAccount}
            outboundSuspenseAccount={outboundSuspenseAccount}
            defaultCurrency={defaultCurrency}
            region={region}
            passwordExpiryDays={passwordExpiryDays}
            registrationRequestsEnabled={registrationRequestsEnabled}
            otpTtlSeconds={otpTtlSeconds}
            otpMaxAttempts={otpMaxAttempts}
            otpVerifiedTokenTtlSeconds={otpVerifiedTokenTtlSeconds}
            cardlessWithdrawalExpiryMinutes={cardlessWithdrawalExpiryMinutes}
            miniStatementLimit={miniStatementLimit}
            smtpHost={smtpHost}
            smtpPort={smtpPort}
            smtpSecure={smtpSecure}
            smtpUser={smtpUser ?? ""}
            smtpPassword={smtpPassword ?? ""}
            smtpFrom={smtpFrom}
            emailProvider={emailProvider}
            emailConfig={emailConfig}
            smsProvider={smsProvider}
            smsConfig={smsConfig}
        />;
    } catch (error) {
        console.error("Error in SettingsPage:", error);
        return <div>Error loading settings. Please check logs.</div>;
    }
}

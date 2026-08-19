"use client";

import { LoginAttemptsTable } from "@/components/users/login-attempts-table";
import { useI18n } from "@/components/providers/i18n-provider";

export default function MobileBankingLoginAttemptsPage() {
  const { translate } = useI18n();

  return (
    <LoginAttemptsTable
      context="MOBILE_BANKING"
      title={translate("sidebar.loginAttempts")}
      searchPlaceholder={translate("loginAttempts.searchPlaceholder")}
    />
  );
}

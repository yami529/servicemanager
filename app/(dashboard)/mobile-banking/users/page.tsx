"use client";

import { UsersTable } from "@/components/users/users-table";
import { useI18n } from "@/components/providers/i18n-provider";

export default function MobileBankingUsersPage() {
  const { translate } = useI18n();
  
  return (
    <UsersTable
      context="MOBILE_BANKING"
      title={translate("sidebar.mobileBanking")}
      searchPlaceholder={translate("mobileUsers.searchPlaceholder")}
    />
  );
}

"use client";

import { UserDetails } from "@/components/users/user-details";
import { useI18n } from "@/components/providers/i18n-provider";

export default function WalletUserDetailsPage() {
  const { translate } = useI18n();

  return (
    <UserDetails
      context="WALLET"
      backHref="/wallet/users"
      title={translate("mobileUsers.userDetails.title")}
    />
  );
}

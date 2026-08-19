"use client";

import { UserDetails } from "@/components/users/user-details";
import { useI18n } from "@/components/providers/i18n-provider";

export default function MobileBankingUserDetailsPage() {
  const { translate } = useI18n();

  return (
    <UserDetails
      context="MOBILE_BANKING"
      backHref="/mobile-banking/users"
      title={translate("mobileUsers.userDetails.title")}
    />
  );
}

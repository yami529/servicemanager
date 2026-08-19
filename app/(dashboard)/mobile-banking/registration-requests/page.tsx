import { ConfigurationService } from "@/lib/services/configuration-service";
import { RegistrationRequestsTable } from "./registration-requests-client";

export const dynamic = "force-dynamic";

export default async function RegistrationRequestsPage() {
    const registrationRequestsEnabled = await ConfigurationService.getRegistrationRequestsEnabled();
    return <RegistrationRequestsTable registrationRequestsEnabled={registrationRequestsEnabled} />;
}

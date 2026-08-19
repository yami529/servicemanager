import { getExternalBanks } from "./actions";
import { ExternalBanksClientView } from "./client-view";

export const dynamic = "force-dynamic";

export default async function ExternalBanksPage() {
    const banks = await getExternalBanks();
    return <ExternalBanksClientView banks={banks} />;
}

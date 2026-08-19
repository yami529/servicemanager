import { getProviders, getBillersWithPaymentEndpoints } from "./actions";
import { ProvidersClientView } from "./client-view";

export const dynamic = "force-dynamic";

export default async function ProvidersPage() {
  const [providers, billers] = await Promise.all([
    getProviders(),
    getBillersWithPaymentEndpoints(),
  ]);
  return <ProvidersClientView providers={providers} billers={billers} />;
}

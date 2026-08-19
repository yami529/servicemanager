import { getExchangeRates } from "./actions";
import { ExchangeRatesClientView } from "./client-view";

export const dynamic = "force-dynamic";

export const metadata = {
    title: "Exchange Rates | Service Manager",
};

export default async function ExchangeRatesPage() {
    const result = await getExchangeRates();
    const rates = result.success ? result.data : [];

    // Serialize Decimals for Client Component compatibility
    const serializedRates = (rates || []).map((rate: any) => ({
        ...rate,
        buying: Number(rate.buying),
        selling: Number(rate.selling),
        smallNoteBuying: Number(rate.smallNoteBuying),
        smallNoteSelling: Number(rate.smallNoteSelling),
        effectiveDate: rate.effectiveDate.toISOString(),
        createdAt: rate.createdAt.toISOString(),
        updatedAt: rate.updatedAt.toISOString(),
    }));

    return <ExchangeRatesClientView initialRates={serializedRates} />;
}

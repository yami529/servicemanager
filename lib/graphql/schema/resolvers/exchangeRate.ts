import type { GraphQLContext } from "@/lib/graphql/context";
import { exchangeRateService } from "@/lib/services/exchange-rate-service";

const mapExchangeRate = (rate: any) => {
    if (!rate) return null;
    return {
        ...rate,
        buying: Number(rate.buying) || 0,
        selling: Number(rate.selling) || 0,
        smallNoteBuying: Number(rate.smallNoteBuying) || 0,
        smallNoteSelling: Number(rate.smallNoteSelling) || 0,
    };
};

export const exchangeRateResolvers = {
    Query: {
        exchangeRates: async (_: any, __: any, context: any) => {
            const rates = await exchangeRateService.getAllRates();
            return rates.map(mapExchangeRate);
        },
        exchangeRate: async (_: any, { currency }: { currency: string }, context: any) => {
            const rate = await exchangeRateService.getRateByCurrency(currency);
            return mapExchangeRate(rate);
        },
    },
    Mutation: {
        createExchangeRate: async (_: any, { input }: { input: any }, context: any) => {
            const rate = await exchangeRateService.upsertExchangeRate(input);
            return mapExchangeRate(rate);
        },
        updateExchangeRate: async (_: any, { id, input }: { id: string, input: any }, context: any) => {
            const rate = await exchangeRateService.updateExchangeRate(id, input);
            return mapExchangeRate(rate);
        },
        deleteExchangeRate: async (_: any, { id }: { id: string }, context: any) => {
            await exchangeRateService.deleteExchangeRate(id);
            return true;
        },
    },

    ExchangeRate: {
        async approvalLock(parent: { id: string | number }, _: unknown, context: GraphQLContext) {
            const { getApprovalLockLoader } = await import("@/lib/graphql/dataloaders");
            return getApprovalLockLoader(context.loaders, "ExchangeRate").load(String(parent.id));
        },
    },
};

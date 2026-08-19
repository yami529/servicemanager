import { prisma } from "@/lib/db/prisma";
import { Prisma } from "@prisma/client";

const { Decimal } = Prisma;
type Decimal = Prisma.Decimal;

export interface CreateExchangeRateInput {
    currency: string;
    name: string;
    buying: number;
    selling: number;
    smallNoteBuying: number;
    smallNoteSelling: number;
    isActive?: boolean;
}

export interface UpdateExchangeRateInput {
    name?: string;
    buying?: number;
    selling?: number;
    smallNoteBuying?: number;
    smallNoteSelling?: number;
    isActive?: boolean;
}

export class ExchangeRateService {
    /**
     * Get all exchange rates
     */
    async getAllRates() {
        return prisma.exchangeRate.findMany({
            orderBy: { currency: "asc" },
        });
    }

    /**
     * Get latest exchange rates (active ones)
     */
    async getLatestRates() {
        return prisma.exchangeRate.findMany({
            where: { isActive: true },
            orderBy: { currency: "asc" },
        });
    }

    /**
     * Get exchange rate by currency
     */
    async getRateByCurrency(currency: string) {
        return prisma.exchangeRate.findUnique({
            where: { currency: currency.toUpperCase() },
        });
    }

    /**
     * Create or update an exchange rate
     */
    async upsertExchangeRate(input: CreateExchangeRateInput) {
        const currency = input.currency.toUpperCase();
        return prisma.exchangeRate.upsert({
            where: { currency },
            update: {
                name: input.name,
                buying: input.buying,
                selling: input.selling,
                smallNoteBuying: input.smallNoteBuying,
                smallNoteSelling: input.smallNoteSelling,
                isActive: input.isActive ?? true,
                effectiveDate: new Date(),
            },
            create: {
                currency,
                name: input.name,
                buying: input.buying,
                selling: input.selling,
                smallNoteBuying: input.smallNoteBuying,
                smallNoteSelling: input.smallNoteSelling,
                isActive: input.isActive ?? true,
                effectiveDate: new Date(),
            },
        });
    }

    /**
     * Update an existing exchange rate
     */
    async updateExchangeRate(id: string, input: UpdateExchangeRateInput) {
        const data: any = { ...input };
        if (Object.keys(input).some(key => ["buying", "selling", "smallNoteBuying", "smallNoteSelling"].includes(key))) {
            data.effectiveDate = new Date();
        }

        return prisma.exchangeRate.update({
            where: { id },
            data,
        });
    }

    /**
     * Delete an exchange rate
     */
    async deleteExchangeRate(id: string) {
        await prisma.exchangeRate.delete({
            where: { id },
        });
        return true;
    }
}

export const exchangeRateService = new ExchangeRateService();

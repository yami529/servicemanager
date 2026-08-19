import { GraphQLContext } from "../../context";
import { ExecutionContext } from "@/lib/services/workflow/workflow-executor";
import { purchaseAirtime } from "@/lib/services/airtime/purchase-airtime";
import crypto from "crypto";

export const airtimeResolvers = {
    Mutation: {
        purchaseAirtime: async (
            _: unknown,
            { input }: { input: any },
            context: GraphQLContext
        ) => {
            const executionContext: ExecutionContext = {
                userId: String(context.userId!),
                sessionId: context.sessionId || "DIRECT_PURCHASE",
                executionId: `DIRECT_${crypto.randomUUID()}`,
                transferContext: context.auth?.context,
                source: context.auth?.context === 'WALLET' ? 'WALLET' : 'MOBILE_BANKING',
                variables: {},
            };

            return purchaseAirtime(
                {
                    providerId: input.providerId,
                    msisdn: input.msisdn,
                    amount: input.amount,
                    sourceAccountNumber: input.sourceAccountNumber,
                    bundleId: input.bundleId,
                },
                executionContext
            );
        },
    },
};

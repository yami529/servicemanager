import { CardlessWithdrawalChannel, CardlessWithdrawalStatus } from "@prisma/client";
import type { GraphQLContext } from "@/lib/graphql/context";
import { AuditStatus, AuditUserType, auditLogger, AuditEventType } from "@/lib/audit";
import { CardlessWithdrawalService } from "@/lib/services/cardless-withdrawal-service";
import { badInput, internal } from "@/lib/graphql/errors";
import { validateAmount } from "@/lib/utils/validators";
import { serializeDecimal, serializeDate } from "@/lib/utils/serializers";
import { OtpService, OtpPurpose, OtpError } from "@/lib/services/otp-service";
import { ConfigurationService } from "@/lib/services/configuration-service";
import { getRegionCurrency } from "@/lib/config/region-config";

export const cardlessWithdrawalResolvers = {
    Query: {
        async cardlessWithdrawals(
            _parent: unknown,
            args: {
                status?: CardlessWithdrawalStatus;
                mobileUserId?: number;
                page?: number;
                pageSize?: number;
                search?: string;
            },
            ctx: GraphQLContext
        ) {
            const result = await CardlessWithdrawalService.getAll({
                status: args.status,
                mobileUserId: args.mobileUserId,
                page: args.page,
                pageSize: args.pageSize,
                search: args.search,
            });
            return {
                items: result.items.map(serializeWithdrawal),
                pagination: result.pagination,
            };
        },

        async cardlessWithdrawal(_parent: unknown, args: { id: string }, ctx: GraphQLContext) {
            const w = await CardlessWithdrawalService.getById(args.id);
            if (!w) return null;
            return serializeWithdrawal(w);
        },
    },

    Mutation: {
        async generateCardlessWithdrawal(
            _parent: unknown,
            args: {
                input: {
                    accountNumber: string;
                    amount: string;
                    currency?: string;
                    channel?: CardlessWithdrawalChannel;
                    verifiedToken: string;
                };
            },
            ctx: GraphQLContext
        ) {
            const userId = ctx.auth!.userId!;

            if (!args.input.accountNumber || !args.input.amount) {
                badInput("accountNumber and amount are required");
            }

            // Consume the single-use verifiedToken issued after verifyOtp(purpose: TRANSFER)
            try {
                await OtpService.consumeVerifiedToken(args.input.verifiedToken, OtpPurpose.TRANSFER);
            } catch (e: any) {
                badInput(e instanceof OtpError ? e.message : "Invalid or expired OTP verification. Please try again.");
            }

            const amount = validateAmount(args.input.amount);
            const regionCurrency = getRegionCurrency(await ConfigurationService.getRegion());

            try {
                const result = await CardlessWithdrawalService.generate(
                    userId,
                    args.input.accountNumber,
                    amount,
                    args.input.currency ?? regionCurrency,
                    args.input.channel ?? CardlessWithdrawalChannel.ATM
                );

                auditLogger.log({
                    eventType: AuditEventType.CARDLESS_WITHDRAWAL_GENERATED,
                    userId,
                    userType: AuditUserType.MOBILE_USER,
                    entityType: "CardlessWithdrawal",
                    entityId: result.withdrawal.id,
                    action: `Cardless withdrawal generated - ${result.withdrawal.reference}`,
                    status: AuditStatus.SUCCESS,
                    details: {
                        reference: result.withdrawal.reference,
                        amount,
                        currency: args.input.currency ?? regionCurrency,
                        channel: args.input.channel ?? CardlessWithdrawalChannel.ATM,
                        accountNumber: args.input.accountNumber,
                    },
                });

                return {
                    withdrawal: result.withdrawal,
                    pin: result.pin,
                };
            } catch (err: any) {
                auditLogger.log({
                    eventType: AuditEventType.CARDLESS_WITHDRAWAL_GENERATED,
                    userId,
                    userType: AuditUserType.MOBILE_USER,
                    action: "Cardless withdrawal generation failed",
                    status: AuditStatus.FAILURE,
                    errorMessage: err.message,
                    details: { accountNumber: args.input.accountNumber, amount },
                });
                internal(err.message || "Failed to generate cardless withdrawal");
            }
        },

        async cancelCardlessWithdrawal(
            _parent: unknown,
            args: { id: string; notes?: string },
            ctx: GraphQLContext
        ) {
            const cancelledBy = ctx.adminUserId
                ? `ADMIN:${ctx.adminUserId}`
                : `ADMIN`;

            const result = await CardlessWithdrawalService.cancel(args.id, cancelledBy, args.notes);

            if (!result.success) {
                badInput(result.error ?? "Failed to cancel withdrawal");
            }

            auditLogger.log({
                eventType: AuditEventType.CARDLESS_WITHDRAWAL_CANCELLED,
                userId: ctx.adminUserId,
                userType: AuditUserType.ADMIN,
                entityType: "CardlessWithdrawal",
                entityId: args.id,
                action: "Cardless withdrawal cancelled by admin",
                status: AuditStatus.SUCCESS,
                details: { notes: args.notes },
            });

            return true;
        },
    },
};

// Strip pinHash and serialize dates/decimals for GraphQL
function serializeWithdrawal(w: any) {
    return {
        ...w,
        amount: serializeDecimal(w.amount),
        expiresAt: serializeDate(w.expiresAt),
        claimedAt: serializeDate(w.claimedAt),
        cancelledAt: serializeDate(w.cancelledAt),
        createdAt: serializeDate(w.createdAt),
        updatedAt: serializeDate(w.updatedAt),
        pinHash: undefined, // never expose
    };
}

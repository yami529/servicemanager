import { AuditStatus, AuditUserType } from '@/types/enums';
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db/prisma";
import { paginationArgs } from "@/lib/utils/pagination";
import { generatePrefixedReference } from "@/lib/utils/reference-generator";
import { CardlessWithdrawalStatus, CardlessWithdrawalChannel } from "@prisma/client";
import { ConfigurationService } from "@/lib/services/configuration-service";
import { getRegionCurrency } from "@/lib/config/region-config";
import type { Prisma } from "@prisma/client";

function generatePin(): string {
    return String(Math.floor(100000 + Math.random() * 900000));
}

export interface GenerateWithdrawalResult {
    withdrawal: {
        id: string;
        reference: string;
        amount: string;
        currency: string;
        channel: CardlessWithdrawalChannel;
        status: CardlessWithdrawalStatus;
        expiresAt: Date;
        createdAt: Date;
    };
    pin: string; // Returned once, never stored in plaintext
}

export interface ValidateAndClaimResult {
    success: boolean;
    withdrawal?: {
        id: string;
        reference: string;
        amount: string;
        currency: string;
    };
    error?: string;
}

export class CardlessWithdrawalService {
    /**
     * Generate a cardless withdrawal.
     * Creates a pending withdrawal record with a hashed PIN and returns the plain PIN once.
     * No funds are reserved; the actual debit happens when the ATM/agent switch processes the claim.
     */
    static async generate(
        mobileUserId: number,
        accountNumber: string,
        amount: number,
        currency: string = getRegionCurrency("malawi"),
        channel: CardlessWithdrawalChannel = CardlessWithdrawalChannel.ATM
    ): Promise<GenerateWithdrawalResult> {
        const reference = generatePrefixedReference("CW");
        const pin = generatePin();
        const pinHash = await bcrypt.hash(pin, 10);
        const pinExpiryMinutes = await ConfigurationService.getCardlessWithdrawalExpiryMinutes();
        const expiresAt = new Date(Date.now() + pinExpiryMinutes * 60 * 1000);

        const withdrawal = await prisma.cardlessWithdrawal.create({
            data: {
                reference,
                mobileUserId,
                accountNumber,
                amount: amount.toString(),
                currency,
                pinHash,
                status: CardlessWithdrawalStatus.PENDING,
                channel,
                expiresAt,
                holdReference: null,
            },
            select: {
                id: true,
                reference: true,
                amount: true,
                currency: true,
                channel: true,
                status: true,
                expiresAt: true,
                createdAt: true,
            },
        });

        return {
            withdrawal: {
                ...withdrawal,
                amount: withdrawal.amount.toString(),
            },
            pin,
        };
    }

    /**
     * Validate PIN and mark as CLAIMED.
     * Called by ATM/Agent/Branch to claim a pending withdrawal.
     * The actual cash dispense and account debit are handled by the external switch.
     */
    static async validateAndClaim(
        reference: string,
        pin: string,
        claimedBy: string
    ): Promise<ValidateAndClaimResult> {
        const withdrawal = await prisma.cardlessWithdrawal.findUnique({
            where: { reference },
        });

        if (!withdrawal) {
            return { success: false, error: "Withdrawal reference not found" };
        }

        if (withdrawal.status !== CardlessWithdrawalStatus.PENDING) {
            return { success: false, error: `Withdrawal is ${withdrawal.status.toLowerCase()}` };
        }

        if (new Date() > withdrawal.expiresAt) {
            // Mark as expired on the way out
            await prisma.cardlessWithdrawal.update({
                where: { id: withdrawal.id },
                data: { status: CardlessWithdrawalStatus.EXPIRED },
            });
            return { success: false, error: "Withdrawal has expired" };
        }

        const pinValid = await bcrypt.compare(pin, withdrawal.pinHash);
        if (!pinValid) {
            return { success: false, error: "Invalid PIN" };
        }

        // Mark claimed — the ATM switch is responsible for the actual cash movement
        const updated = await prisma.cardlessWithdrawal.update({
            where: { id: withdrawal.id },
            data: {
                status: CardlessWithdrawalStatus.CLAIMED,
                claimedAt: new Date(),
                claimedBy,
            },
            select: {
                id: true,
                reference: true,
                amount: true,
                currency: true,
            },
        });

        return {
            success: true,
            withdrawal: {
                ...updated,
                amount: updated.amount.toString(),
            },
        };
    }

    /**
     * Cancel a pending withdrawal.
     * No fund release is needed because funds are never reserved upfront.
     */
    static async cancel(
        id: string,
        cancelledBy: string,
        notes?: string
    ): Promise<{ success: boolean; error?: string }> {
        const withdrawal = await prisma.cardlessWithdrawal.findUnique({ where: { id } });

        if (!withdrawal) return { success: false, error: "Withdrawal not found" };
        if (withdrawal.status !== CardlessWithdrawalStatus.PENDING) {
            return { success: false, error: `Cannot cancel a ${withdrawal.status.toLowerCase()} withdrawal` };
        }

        await prisma.cardlessWithdrawal.update({
            where: { id },
            data: {
                status: CardlessWithdrawalStatus.CANCELLED,
                cancelledAt: new Date(),
                cancelledBy,
                notes: notes ?? null,
            },
        });

        return { success: true };
    }

    /**
     * Expire all PENDING withdrawals past their expiry time.
     * Called by the cron job.
     */
    static async expireOverdue(): Promise<number> {
        const result = await prisma.cardlessWithdrawal.updateMany({
            where: {
                status: CardlessWithdrawalStatus.PENDING,
                expiresAt: { lt: new Date() },
            },
            data: {
                status: CardlessWithdrawalStatus.EXPIRED,
                cancelledAt: new Date(),
                cancelledBy: AuditUserType.SYSTEM,
                notes: "Auto-expired by system",
            },
        });
        return result.count;
    }

    /**
     * Get a single withdrawal by ID (admin use).
     */
    static async getById(id: string) {
        return prisma.cardlessWithdrawal.findUnique({
            where: { id },
            include: {
                mobileUser: {
                    select: {
                        id: true,
                        username: true,
                        phoneNumber: true,
                        profile: { select: { firstName: true, lastName: true } },
                    },
                },
            },
        });
    }

    /**
     * List withdrawals (admin use).
     */
    static async getAll(filters: {
        status?: CardlessWithdrawalStatus;
        mobileUserId?: number;
        page?: number;
        pageSize?: number;
        search?: string;
    }) {
        const { status, mobileUserId, page = 1, pageSize = 20, search } = filters;
        const where: Prisma.CardlessWithdrawalWhereInput = {};
        if (status) where.status = status;
        if (mobileUserId) where.mobileUserId = mobileUserId;
        if (search) {
            where.OR = [
                { reference: { contains: search, mode: "insensitive" } },
                { accountNumber: { contains: search, mode: "insensitive" } },
                { mobileUser: { username: { contains: search, mode: "insensitive" } } },
                { mobileUser: { phoneNumber: { contains: search, mode: "insensitive" } } },
            ];
        }

        const [total, items] = await Promise.all([
            prisma.cardlessWithdrawal.count({ where }),
            prisma.cardlessWithdrawal.findMany({
                where,
                include: {
                    mobileUser: {
                        select: {
                            id: true,
                            username: true,
                            phoneNumber: true,
                            profile: { select: { firstName: true, lastName: true } },
                        },
                    },
                },
                orderBy: { createdAt: "desc" },
                ...paginationArgs(page, pageSize),
            }),
        ]);

        return {
            items,
            pagination: {
                page,
                pageSize,
                total,
                totalPages: Math.ceil(total / pageSize),
            },
        };
    }
}

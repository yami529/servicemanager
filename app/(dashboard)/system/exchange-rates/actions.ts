"use server";

import { prisma } from "@/lib/db/prisma";
import { revalidatePath } from "next/cache";
import { AuditStatus, AuditUserType, auditLogger, AuditEventType } from "@/lib/audit";
import { cookies } from "next/headers";
import { verifyToken } from "@/lib/auth/jwt";
import { ApprovalRequestType } from "@/lib/approval/types";
import { checkApprovalRequired } from "@/lib/approval/server-guard";

async function getAdminUser() {
    const cookieStore = await cookies();
    const token = cookieStore.get("admin_token")?.value;
    if (!token) return null;
    return verifyToken(token);
}

export async function getExchangeRates() {
    try {
        const rates = await prisma.exchangeRate.findMany({
            orderBy: {
                currency: "asc"
            }
        });
        return { success: true, data: rates };
    } catch (error) {
        console.error("Error fetching exchange rates:", error);
        return { success: false, message: "Failed to fetch exchange rates" };
    }
}

export async function createExchangeRate(data: {
    currency: string;
    name: string;
    buying: number;
    selling: number;
    smallNoteBuying: number;
    smallNoteSelling: number;
    isActive?: boolean;
}) {
    try {
        const admin = await getAdminUser();
        if (!admin) return { success: false, message: "Unauthorized" };

        const approvalCheck = await checkApprovalRequired(
            ApprovalRequestType.EXCHANGE_RATE_CREATE,
            { input: data },
            String(admin.userId),
            (admin as any).name || null,
            (admin as any).email || admin.username || "",
            undefined,
            undefined
        );

        if (approvalCheck.approvalRequired) {
            return { success: false, approvalRequired: true, message: approvalCheck.message };
        }

        const rate = await prisma.exchangeRate.create({
            data: {
                ...data,
                isActive: data.isActive ?? true,
                effectiveDate: new Date()
            }
        });

        await auditLogger.log({
            eventType: AuditEventType.ADMIN_CONFIG_CHANGED,
            userId: admin.userId,
            username: admin.username,
            userType: AuditUserType.ADMIN,
            action: `Created exchange rate: ${rate.currency}`,
            entityType: "ExchangeRate",
            entityId: rate.id,
            entityName: rate.currency,
            status: AuditStatus.SUCCESS
        });

        revalidatePath("/system/exchange-rates");
        return { success: true, data: rate };
    } catch (error) {
        console.error("Error creating exchange rate:", error);
        return { success: false, message: "Failed to create exchange rate" };
    }
}

export async function updateExchangeRate(id: string, data: {
    name?: string;
    buying?: number;
    selling?: number;
    smallNoteBuying?: number;
    smallNoteSelling?: number;
    isActive?: boolean;
}) {
    try {
        const admin = await getAdminUser();
        if (!admin) return { success: false, message: "Unauthorized" };

        const approvalCheck = await checkApprovalRequired(
            ApprovalRequestType.EXCHANGE_RATE_UPDATE,
            { id, input: data },
            String(admin.userId),
            (admin as any).name || null,
            (admin as any).email || admin.username || "",
            "ExchangeRate",
            id
        );

        if (approvalCheck.approvalRequired) {
            return { success: false, approvalRequired: true, message: approvalCheck.message };
        }

        const rate = await prisma.exchangeRate.update({
            where: { id },
            data: {
                ...data,
                effectiveDate: new Date()
            }
        });

        await auditLogger.log({
            eventType: AuditEventType.ADMIN_CONFIG_CHANGED,
            userId: admin.userId,
            username: admin.username,
            userType: AuditUserType.ADMIN,
            action: `Updated exchange rate: ${rate.currency}`,
            entityType: "ExchangeRate",
            entityId: rate.id,
            entityName: rate.currency,
            status: AuditStatus.SUCCESS
        });

        revalidatePath("/system/exchange-rates");
        return { success: true, data: rate };
    } catch (error) {
        console.error("Error updating exchange rate:", error);
        return { success: false, message: "Failed to update exchange rate" };
    }
}

export async function deleteExchangeRate(id: string) {
    try {
        const admin = await getAdminUser();
        if (!admin) return { success: false, message: "Unauthorized" };

        const approvalCheck = await checkApprovalRequired(
            ApprovalRequestType.EXCHANGE_RATE_DELETE,
            { id },
            String(admin.userId),
            (admin as any).name || null,
            (admin as any).email || admin.username || "",
            "ExchangeRate",
            id
        );

        if (approvalCheck.approvalRequired) {
            return { success: false, approvalRequired: true, message: approvalCheck.message };
        }

        const rate = await prisma.exchangeRate.findUnique({
            where: { id }
        });

        if (rate) {
            await prisma.exchangeRate.delete({
                where: { id }
            });

            await auditLogger.log({
                eventType: AuditEventType.ADMIN_CONFIG_CHANGED,
                userId: admin.userId,
                username: admin.username,
                userType: AuditUserType.ADMIN,
                action: `Deleted exchange rate: ${rate.currency}`,
                entityType: "ExchangeRate",
                entityId: id,
                entityName: rate.currency,
                status: AuditStatus.SUCCESS
            });
        }

        revalidatePath("/system/exchange-rates");
        return { success: true, message: "Exchange rate deleted successfully" };
    } catch (error) {
        console.error("Error deleting exchange rate:", error);
        return { success: false, message: "Failed to delete exchange rate" };
    }
}

export async function upsertExchangeRate(prevState: any, formData: FormData) {
    const id = formData.get("id") as string;
    const currency = formData.get("currency") as string;
    const name = formData.get("name") as string;
    const buying = parseFloat(formData.get("buying") as string);
    const selling = parseFloat(formData.get("selling") as string);
    const smallNoteBuying = parseFloat(formData.get("smallNoteBuying") as string);
    const smallNoteSelling = parseFloat(formData.get("smallNoteSelling") as string);
    const isActive = formData.get("isActive") === "on";

    const data = {
        currency,
        name,
        buying,
        selling,
        smallNoteBuying,
        smallNoteSelling,
        isActive
    };

    if (id) {
        const result = await updateExchangeRate(id, data);
        return { 
            success: result.success,
            approvalRequired: result.approvalRequired,
            message: result.message || (result.success ? "Exchange rate updated successfully" : "Failed to update exchange rate")
        };
    } else {
        const result = await createExchangeRate(data);
        return { 
            success: result.success,
            approvalRequired: result.approvalRequired,
            message: result.message || (result.success ? "Exchange rate created successfully" : "Failed to create exchange rate")
        };
    }
}

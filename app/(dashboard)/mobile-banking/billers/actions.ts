"use server";

import { prisma } from "@/lib/db/prisma";
import { Biller } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { AuditStatus, AuditUserType, auditLogger, AuditEventType } from "@/lib/audit";
import { cookies } from "next/headers";
import { verifyToken } from "@/lib/auth/jwt";
import { ApprovalRequestType } from "@/lib/approval/types";
import { checkApprovalRequired } from "@/lib/approval/server-guard";
import { BillerCacheService } from "@/lib/services/billers/biller-cache-service";
import { ConfigurationService } from "@/lib/services/configuration-service";
import { getRegionCurrency } from "@/lib/config/region-config";

async function getAdminUser() {
    const cookieStore = await cookies();
    const token = cookieStore.get("admin_token")?.value;
    if (!token) return null;
    return verifyToken(token);
}

export async function getBillers() {
    const billers = await prisma.biller.findMany({ orderBy: { name: "asc" } });
    return billers;
}

export async function upsertBiller(prevState: any, formData: FormData) {
    const id = formData.get("id") as string;
    const name = formData.get("name") as string;
    const slug = formData.get("slug") as string;
    const suspenseAccount = formData.get("suspenseAccount") as string;
    const baseUrl = formData.get("baseUrl") as string;
    const regionCurrency = getRegionCurrency(await ConfigurationService.getRegion());
    const currency = (formData.get("currency") as string) || regionCurrency;
    const username = (formData.get("username") as string) || null;
    const password = (formData.get("password") as string) || null;
    const internalKey = (formData.get("internalKey") as string) || null;
    const description = (formData.get("description") as string) || null;
    const displayName = (formData.get("displayName") as string) || null;
    const reserveTransactionType = (formData.get("reserveTransactionType") as string) || null;
    const reserveCommissionType = (formData.get("reserveCommissionType") as string) || null;
    const reserveCommissionCode = (formData.get("reserveCommissionCode") as string) || null;

    if (!name || !slug || !suspenseAccount || !baseUrl) {
        return { success: false, message: "billers.endpoints.messages.namePathRequired" };
    }

    const admin = await getAdminUser();
    if (!admin) return { success: false, message: "billers.messages.unauthorized" };

    try {
        // Preserve existing biller.config and overlay internalKey if provided
        let config: Record<string, any> = {};
        if (id && id !== "new") {
            const existing = await prisma.biller.findUnique({ where: { id }, select: { config: true } });
            config = (existing?.config as Record<string, any>) || {};
        }
        if (internalKey) {
            config.internalKey = internalKey;
        } else {
            delete config.internalKey;
        }

        const data: Record<string, any> = { 
            name, 
            slug, 
            suspenseAccount, 
            baseUrl, 
            currency, 
            username, 
            password,
            description,
            displayName,
            config: (Object.keys(config).length > 0 ? config : null) as any,
        };
        if (reserveTransactionType) data.reserveTransactionType = reserveTransactionType;
        if (reserveCommissionType) data.reserveCommissionType = reserveCommissionType;
        if (reserveCommissionCode) data.reserveCommissionCode = reserveCommissionCode;

        if (id && id !== "new") {
            const approvalCheck = await checkApprovalRequired(
                ApprovalRequestType.BILLER_UPDATE,
                { id, input: data },
                String(admin.userId),
                (admin as any).name || null,
                (admin as any).email || admin.username || "",
                "Biller",
                id
            );

            if (approvalCheck.approvalRequired) {
                return { success: false, approvalRequired: true, message: approvalCheck.message };
            }

            const old = await prisma.biller.findUnique({ where: { id } });

            // If slug changed, cascade update all related records that store billerType as string
            if (old && old.slug !== slug) {
                await prisma.$transaction([
                    prisma.biller.update({
                        where: { id },
                        data: data as any,
                    }),
                    prisma.billerTransaction.updateMany({
                        where: { billerId: id },
                        data: { billerType: slug },
                    }),
                    prisma.scheduledPayment.updateMany({
                        where: { billerType: old.slug },
                        data: { billerType: slug },
                    }),
                    prisma.subscription.updateMany({
                        where: { billerType: old.slug },
                        data: { billerType: slug },
                    }),
                    prisma.beneficiary.updateMany({
                        where: { beneficiaryType: old.slug },
                        data: { beneficiaryType: slug },
                    }),
                ]);
                // Invalidate old slug too since it changed
                await BillerCacheService.invalidate(old.slug, id);
            } else {
                await prisma.biller.update({
                    where: { id },
                    data: data as any,
                });
            }
            await BillerCacheService.invalidate(slug, id);

            auditLogger.log({
                eventType: AuditEventType.ADMIN_CONFIG_CHANGED,
                userId: admin?.userId,
                username: admin?.username,
                userType: admin ? AuditUserType.ADMIN : AuditUserType.SYSTEM,
                action: `Updated biller: ${name}`,
                entityType: "Biller",
                entityId: id,
                entityName: name,
                status: AuditStatus.SUCCESS,
                details: {
                    oldValues: { name: old?.name, slug: old?.slug, suspenseAccount: old?.suspenseAccount, baseUrl: old?.baseUrl, currency: old?.currency },
                    newValues: data,
                    slugChanged: old?.slug !== slug,
                },
            });
        } else {
            const approvalCheck = await checkApprovalRequired(
                ApprovalRequestType.BILLER_CREATE,
                { input: data },
                String(admin.userId),
                (admin as any).name || null,
                (admin as any).email || admin.username || "",
                "Biller",
                slug
            );

            if (approvalCheck.approvalRequired) {
                return { success: false, approvalRequired: true, message: approvalCheck.message };
            }

            const created = await prisma.biller.create({
                data: data as any,
            });

            await BillerCacheService.invalidate(created.slug, created.id);

            auditLogger.log({
                eventType: AuditEventType.ADMIN_CONFIG_CHANGED,
                userId: admin?.userId,
                username: admin?.username,
                userType: admin ? AuditUserType.ADMIN : AuditUserType.SYSTEM,
                action: `Created biller: ${name}`,
                entityType: "Biller",
                entityId: created.id,
                entityName: name,
                status: AuditStatus.SUCCESS,
                details: data,
            });
        }

        revalidatePath("/mobile-banking/billers");
        return { success: true, message: id && id !== "new" ? "billers.messages.updateSuccess" : "billers.messages.createSuccess" };
    } catch (error: any) {
        if (error.code === "P2002") {
            const field = error.meta?.target?.[0] ?? "field";
            return { success: false, message: "billers.messages.uniqueConstraint", params: { field } };
        }
        console.error("Error saving biller:", error);
        return { success: false, message: "billers.messages.saveFailed" };
    }
}

export async function deleteBiller(id: string) {
    if (!id) return { success: false, message: "billers.messages.idRequired" };

    const admin = await getAdminUser();
    if (!admin) return { success: false, message: "billers.messages.unauthorized" };

    const approvalCheck = await checkApprovalRequired(
        ApprovalRequestType.BILLER_DELETE,
        { id },
        String(admin.userId),
        (admin as any).name || null,
        (admin as any).email || admin.username || "",
        "Biller",
        id
    );

    if (approvalCheck.approvalRequired) {
        return { success: false, approvalRequired: true, message: approvalCheck.message };
    }

    try {
        const biller = await prisma.biller.findUnique({ where: { id } });
        await prisma.biller.delete({ where: { id } });

        if (biller) {
            await BillerCacheService.invalidate(biller.slug, id);
            auditLogger.log({
                eventType: AuditEventType.ADMIN_CONFIG_CHANGED,
                userId: admin?.userId,
                username: admin?.username,
                userType: admin ? AuditUserType.ADMIN : AuditUserType.SYSTEM,
                action: `Deleted biller: ${biller.name}`,
                entityType: "Biller",
                entityId: id,
                entityName: biller.name,
                status: AuditStatus.SUCCESS,
            });
        }

        revalidatePath("/mobile-banking/billers");
        return { success: true, message: "billers.messages.deleteSuccess" };
    } catch (error: any) {
        if (error.code === "P2003") {
            return { success: false, message: "billers.messages.deleteTxConstraint" };
        }
        console.error("Error deleting biller:", error);
        return { success: false, message: "billers.messages.deleteFailed" };
    }
}

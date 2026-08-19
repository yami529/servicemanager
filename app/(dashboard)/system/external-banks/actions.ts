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

// ==========================================
// Bank Actions
// ==========================================

export async function getExternalBanks() {
    const result = await prisma.externalBank.findMany({
        orderBy: { name: "asc" },
    });
    return result;
}

export async function getExternalBank(id: string) {
    if (id === "new") return null;
    const result = await prisma.externalBank.findUnique({
        where: { id },
    });
    return result;
}

export async function upsertExternalBank(
    prevState: any,
    formData: FormData
) {
    const id = formData.get("id") as string;
    const name = formData.get("name") as string;
    const code = formData.get("code") as string; // Sort Code
    const institutionCode = formData.get("institutionCode") as string;
    const type = formData.get("type") as string;

    if (!name || !code || !type) {
        return { success: false, message: "Name, Sort Code, and Type are required" };
    }

    const admin = await getAdminUser();

    try {
        if (id && id !== "new") {
            const approvalCheck = await checkApprovalRequired(
                ApprovalRequestType.EXTERNAL_BANK_UPDATE,
                { id, name, code, institutionCode, type },
                String(admin?.userId),
                (admin as any)?.name || null,
                (admin as any)?.email || admin?.username || "",
                "ExternalBank",
                id
            );
            if (approvalCheck.approvalRequired) {
                return { success: true, requiresApproval: true, message: approvalCheck.message };
            }

            const oldBank = await prisma.externalBank.findUnique({ where: { id } });

            await prisma.externalBank.update({
                where: { id },
                data: { name, code, institutionCode, type: type as any },
            });

            auditLogger.log({
                eventType: AuditEventType.ADMIN_CONFIG_CHANGED,
                userId: admin?.userId,
                username: admin?.username,
                userType: admin ? AuditUserType.ADMIN : AuditUserType.SYSTEM,
                action: `Updated external bank: ${name}`,
                entityType: "ExternalBank",
                entityId: id,
                entityName: name,
                status: AuditStatus.SUCCESS,
                details: {
                    oldValues: { name: oldBank?.name, code: oldBank?.code, type: oldBank?.type },
                    newValues: { name, code, type }
                }
            });
        } else {
            const approvalCheck = await checkApprovalRequired(
                ApprovalRequestType.EXTERNAL_BANK_CREATE,
                { name, code, institutionCode, type },
                String(admin?.userId),
                (admin as any)?.name || null,
                (admin as any)?.email || admin?.username || ""
            );
            if (approvalCheck.approvalRequired) {
                return { success: true, requiresApproval: true, message: approvalCheck.message };
            }

            const newBank = await prisma.externalBank.create({
                data: { name, code, institutionCode, type: type as any },
            });

            auditLogger.log({
                eventType: AuditEventType.ADMIN_CONFIG_CHANGED,
                userId: admin?.userId,
                username: admin?.username,
                userType: admin ? AuditUserType.ADMIN : AuditUserType.SYSTEM,
                action: `Created external bank: ${name}`,
                entityType: "ExternalBank",
                entityId: newBank.id,
                entityName: name,
                status: AuditStatus.SUCCESS,
                details: { name, code, type }
            });
        }

        revalidatePath("/system/external-banks");
        if (id && id !== "new") {
            revalidatePath(`/system/external-banks/${id}`);
        }

        return { success: true, message: "Bank saved successfully" };
    } catch (error: any) {
        console.error("Error saving external bank:", error);
        if (error.code === 'P2002') {
            return { success: false, message: "Sort Code must be unique." };
        }
        return { success: false, message: "Failed to save external bank" };
    }
}

export async function deleteExternalBank(id: string | undefined) {
    if (!id) return { success: false, message: "ID is required" };
    
    const admin = await getAdminUser();

    try {
        const approvalCheck = await checkApprovalRequired(
            ApprovalRequestType.EXTERNAL_BANK_DELETE,
            { id },
            String(admin?.userId),
            (admin as any)?.name || null,
            (admin as any)?.email || admin?.username || "",
            "ExternalBank",
            id
        );
        if (approvalCheck.approvalRequired) {
            return { success: true, requiresApproval: true, message: approvalCheck.message };
        }

        const bank = await prisma.externalBank.findUnique({ where: { id } });

        const beneficiaryCount = await prisma.beneficiary.count({ where: { externalBankId: id } });
        if (beneficiaryCount > 0) {
            await prisma.externalBank.update({ where: { id }, data: { isActive: false } });
        } else {
            await prisma.externalBank.delete({ where: { id } });
        }

        if (bank) {
            auditLogger.log({
                eventType: AuditEventType.ADMIN_CONFIG_CHANGED,
                userId: admin?.userId,
                username: admin?.username,
                userType: admin ? AuditUserType.ADMIN : AuditUserType.SYSTEM,
                action: `Deleted external bank: ${bank.name}`,
                entityType: "ExternalBank",
                entityId: id,
                entityName: bank.name,
                status: AuditStatus.SUCCESS
            });
        }

        revalidatePath("/system/external-banks");
        return { success: true, message: "Bank deleted successfully" };
    } catch (error) {
        console.error("Error deleting external bank:", error);
        return { success: false, message: "Failed to delete external bank" };
    }
}

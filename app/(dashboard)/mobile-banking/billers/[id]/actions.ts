"use server";

import { prisma } from "@/lib/db/prisma";
import { revalidatePath } from "next/cache";
import { AuditStatus, AuditUserType, auditLogger, AuditEventType } from "@/lib/audit";
import { cookies } from "next/headers";
import { verifyToken } from "@/lib/auth/jwt";
import { BillerEndpointType } from "@prisma/client";
import {
    SUCCESS_PATH_KEY,
    SUCCESS_VALUES_KEY,
    ERROR_MESSAGE_PATH_KEY,
} from "@/lib/services/response-normalization";

async function getAdminUser() {
    const cookieStore = await cookies();
    const token = cookieStore.get("admin_token")?.value;
    if (!token) return null;
    return verifyToken(token);
}

export async function getBillerWithEndpoints(id: string) {
    const biller = await prisma.biller.findUnique({
        where: { id },
        include: { endpoints: { orderBy: { name: "asc" } } },
    });
    return biller;
}

export async function upsertEndpoint(prevState: any, formData: FormData) {
    const id = formData.get("id") as string;
    const billerId = formData.get("billerId") as string;
    const name = formData.get("name") as string;
    const method = (formData.get("method") as string) || "POST";
    const path = formData.get("path") as string;
    const description = (formData.get("description") as string) || null;
    const contentTypeRaw = formData.get("contentType") as string;
    const contentType = (!contentTypeRaw || contentTypeRaw === "none") ? null : contentTypeRaw;
    const bodyTemplate = (formData.get("bodyTemplate") as string) || null;
    const responseParserType = (formData.get("responseParserType") as string) || "JSON";
    const endpointTypeRaw = formData.get("endpointType") as string;
    const endpointType = (endpointTypeRaw &&
        Object.values(BillerEndpointType).includes(endpointTypeRaw as BillerEndpointType))
        ? (endpointTypeRaw as BillerEndpointType)
        : null;
    const reserveAmount = formData.get("reserveAmount") === "true";
    const isActive = formData.get("isActive") === "true";
    const encodePath = formData.get("encodePath") === "true";

    const queryParamsRaw = (formData.get("queryParams") as string)?.trim();
    let queryParams: Record<string, string> | null = null;
    if (queryParamsRaw) {
        try {
            queryParams = JSON.parse(queryParamsRaw);
        } catch {
            return { success: false, message: "billers.endpoints.messages.queryParamsInvalidJson" };
        }
    }

    const responseMappingRaw = (formData.get("responseMapping") as string)?.trim();
    let responseMapping: Record<string, any> | null = null;
    if (responseMappingRaw) {
        try {
            responseMapping = JSON.parse(responseMappingRaw);
        } catch {
            return { success: false, message: "billers.endpoints.messages.responseMappingInvalidJson" };
        }
    }

    // Business-level success/failure config lives inside responseMapping under
    // reserved keys (see getSuccessCheckConfig in response-normalization.ts) so
    // configuring it never needs a schema migration - merge the dedicated form
    // fields in here rather than persisting them as separate columns.
    const successPath = (formData.get("successPath") as string)?.trim();
    const errorMessagePath = (formData.get("errorMessagePath") as string)?.trim();
    const successValuesRaw = (formData.get("successValues") as string)?.trim();
    const successValues = successValuesRaw
        ? successValuesRaw.split(",").map((v) => v.trim()).filter(Boolean)
        : [];

    if (successPath || successValues.length > 0 || errorMessagePath) {
        responseMapping = {
            ...(responseMapping ?? {}),
            [SUCCESS_PATH_KEY]: successPath || undefined,
            [SUCCESS_VALUES_KEY]: successValues.length > 0 ? successValues : undefined,
            [ERROR_MESSAGE_PATH_KEY]: errorMessagePath || undefined,
        };
    }

    if (!billerId || !name || !path || !endpointType) {
        return { success: false, message: "billers.endpoints.messages.namePathRequired" };
    }

    const admin = await getAdminUser();

    try {
        const data = {
            name,
            endpointType,
            method,
            path,
            description,
            contentType,
            bodyTemplate,
            queryParams: queryParams as any,
            responseParserType,
            reserveAmount,
            isActive,
            encodePath,
            responseMapping: responseMapping as any,
        };

        if (id && id !== "new") {
            await prisma.billerEndpoint.update({
                where: { id },
                data,
            });

            auditLogger.log({
                eventType: AuditEventType.ADMIN_CONFIG_CHANGED,
                userId: admin?.userId,
                username: admin?.username,
                userType: admin ? AuditUserType.ADMIN : AuditUserType.SYSTEM,
                action: `Updated biller endpoint: ${name}`,
                entityType: "BillerEndpoint",
                entityId: id,
                entityName: name,
                status: AuditStatus.SUCCESS,
                details: { billerId, name, endpointType, method, path, isActive, reserveAmount },
            });
        } else {
            await prisma.billerEndpoint.create({
                data: { ...data, billerId },
            });

            auditLogger.log({
                eventType: AuditEventType.ADMIN_CONFIG_CHANGED,
                userId: admin?.userId,
                username: admin?.username,
                userType: admin ? AuditUserType.ADMIN : AuditUserType.SYSTEM,
                action: `Created biller endpoint: ${name}`,
                entityType: "BillerEndpoint",
                entityId: "new",
                entityName: name,
                status: AuditStatus.SUCCESS,
                details: { billerId, name, endpointType, method, path, isActive, reserveAmount },
            });
        }

        revalidatePath(`/mobile-banking/billers/${billerId}`);
        return { success: true, message: id && id !== "new" ? "billers.endpoints.messages.updateSuccess" : "billers.endpoints.messages.createSuccess" };
    } catch (error: any) {
        console.error("Error saving endpoint:", error);
        return { success: false, message: "billers.endpoints.messages.saveFailed" };
    }
}

export async function deleteEndpoint(id: string, billerId: string) {
    if (!id) return { success: false, message: "billers.endpoints.messages.idRequired" };

    const admin = await getAdminUser();

    try {
        const endpoint = await prisma.billerEndpoint.findUnique({ where: { id } });
        await prisma.billerEndpoint.delete({ where: { id } });

        if (endpoint) {
            auditLogger.log({
                eventType: AuditEventType.ADMIN_CONFIG_CHANGED,
                userId: admin?.userId,
                username: admin?.username,
                userType: admin ? AuditUserType.ADMIN : AuditUserType.SYSTEM,
                action: `Deleted biller endpoint: ${endpoint.name}`,
                entityType: "BillerEndpoint",
                entityId: id,
                entityName: endpoint.name,
                status: AuditStatus.SUCCESS,
            });
        }

        revalidatePath(`/mobile-banking/billers/${billerId}`);
        return { success: true, message: "billers.endpoints.messages.deleteSuccess" };
    } catch (error: any) {
        console.error("Error deleting endpoint:", error);
        return { success: false, message: "billers.endpoints.messages.deleteFailed" };
    }
}

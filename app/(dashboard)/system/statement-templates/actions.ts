"use server";

import crypto from "crypto";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { z } from "zod";
import { verifyToken } from "@/lib/auth/jwt";
import { checkApprovalRequired } from "@/lib/approval/server-guard";
import { ApprovalRequestType } from "@/lib/approval/types";
import { AuditEventType, AuditStatus, AuditUserType, auditLogger } from "@/lib/audit";
import { ConfigurationService } from "@/lib/services/configuration-service";
import {
    STATEMENT_PDF_TEMPLATES,
    STATEMENT_PDF_TEMPLATE_IDS,
    type StatementPdfTemplateId,
} from "@/lib/services/pdf/statement-templates";
import type { StatementTransaction } from "@/lib/services/core-banking";
import { BUCKETS, getFileMetadata, uploadFile } from "@/lib/storage/minio";

async function getAdminUser() {
    const cookieStore = await cookies();
    const token = cookieStore.get("admin_token")?.value;
    if (!token) return null;
    return verifyToken(token);
}

function isValidTemplateId(value: unknown): value is StatementPdfTemplateId {
    return typeof value === "string" && STATEMENT_PDF_TEMPLATE_IDS.includes(value as StatementPdfTemplateId);
}

const UpdateTemplateSchema = z.object({
    templateId: z.enum(["mal", "moz"]),
});

export async function updateStatementPdfTemplate(prevState: unknown, formData: FormData) {
    try {
        const raw = {
            templateId: formData.get("templateId"),
        };

        const validated = UpdateTemplateSchema.parse(raw);
        const admin = await getAdminUser();
        if (!admin) return { message: "Unauthorized", success: false };

        const approvalCheck = await checkApprovalRequired(
            ApprovalRequestType.SYSTEM_SETTINGS_UPDATE,
            { settings: [{ key: "statement_pdf_template", value: validated.templateId }] },
            String(admin.userId),
            (admin as any).name || null,
            (admin as any).email || admin.username || "",
            "SystemSetting",
            "statement_pdf_template"
        );

        if (approvalCheck.approvalRequired) {
            return { success: false, approvalRequired: true, message: approvalCheck.message };
        }

        const oldValue = await ConfigurationService.get("statement_pdf_template");

        await ConfigurationService.set(
            "statement_pdf_template",
            validated.templateId,
            "Default PDF template used for customer account statements"
        );

        auditLogger.log({
            eventType: AuditEventType.ADMIN_CONFIG_CHANGED,
            userId: admin?.userId,
            username: admin?.username,
            userType: admin ? AuditUserType.ADMIN : AuditUserType.SYSTEM,
            action: "Updated statement PDF template",
            entityType: "SystemConfiguration",
            entityId: "statement_pdf_template",
            status: AuditStatus.SUCCESS,
            details: { oldValue, newValue: validated.templateId },
        });

        revalidatePath("/system/statement-templates");

        return { message: "Statement PDF template updated successfully", success: true };
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : "Failed to update statement PDF template";
        return { message, success: false };
    }
}

const SAMPLE_ACCOUNT_NAME = "John Sample Customer";
const SAMPLE_ACCOUNT_NUMBER = "1520000123456";
const SAMPLE_CURRENCY = "MWK";

const SAMPLE_TRANSACTIONS: StatementTransaction[] = [
    {
        date: "2026-06-01",
        valueDate: "2026-06-01",
        description: "Opening balance",
        credit: 10000.0,
        balance: 10000.0,
        reference: "OPENING",
    },
    {
        date: "2026-06-05",
        valueDate: "2026-06-05",
        description: "Salary deposit",
        credit: 250000.0,
        balance: 260000.0,
        reference: "SALARY",
    },
    {
        date: "2026-06-10",
        valueDate: "2026-06-10",
        description: "Utility payment",
        debit: 45000.0,
        balance: 215000.0,
        reference: "UTIL",
    },
    {
        date: "2026-06-15",
        valueDate: "2026-06-15",
        description: "Mobile transfer",
        debit: 25000.0,
        balance: 190000.0,
        reference: "TXFR",
    },
    {
        date: "2026-06-20",
        valueDate: "2026-06-20",
        description: "Cash deposit",
        credit: 50000.0,
        balance: 240000.0,
        reference: "CASH",
    },
];

function computePreviewCacheKey(templateId: StatementPdfTemplateId): string {
    const generator = STATEMENT_PDF_TEMPLATES[templateId].generate;
    const codeHash = crypto
        .createHash("sha256")
        .update(generator.toString())
        .digest("hex")
        .slice(0, 16);
    return `${templateId}-${codeHash}.pdf`;
}

export async function previewStatementTemplate(templateId: unknown) {
    try {
        if (!isValidTemplateId(templateId)) {
            return { message: "Invalid template", success: false };
        }

        const admin = await getAdminUser();
        if (!admin) return { message: "Unauthorized", success: false };

        const cacheKey = computePreviewCacheKey(templateId);

        try {
            await getFileMetadata(BUCKETS.TEMPLATE_PREVIEWS, cacheKey);
        } catch {
            const buffer = await STATEMENT_PDF_TEMPLATES[templateId].generate({
                accountNumber: SAMPLE_ACCOUNT_NUMBER,
                accountName: SAMPLE_ACCOUNT_NAME,
                startDate: "2026-06-01",
                endDate: "2026-06-30",
                transactions: SAMPLE_TRANSACTIONS,
                openingBalance: 10000.0,
                closingBalance: 240000.0,
                currency: SAMPLE_CURRENCY,
            });

            await uploadFile(BUCKETS.TEMPLATE_PREVIEWS, cacheKey, buffer, {
                "content-type": "application/pdf",
            });
        }

        return {
            success: true,
            url: `/api/files/${BUCKETS.TEMPLATE_PREVIEWS}/${cacheKey}`,
        };
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : "Failed to generate preview";
        return { message, success: false };
    }
}

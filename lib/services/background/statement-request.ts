import os from "os";
import type { Prisma } from "@prisma/client";

// Hide fs/path from Turbopack static analysis to prevent permission errors on local data dirs
const fs = typeof window === 'undefined' ? eval('require("fs/promises")') as typeof import("fs/promises") : null;
const path = typeof window === 'undefined' ? eval('require("path")') as typeof import("path") : null;
import { prisma } from "@/lib/db/prisma";
import { getActiveCoreService } from "@/lib/services/core-banking";
import { ConfigurationService } from "@/lib/services/configuration-service";
import { STATEMENT_PDF_TEMPLATES } from "@/lib/services/pdf/statement-templates";
import { generateStatementCSV } from "@/lib/services/csv/statement-generator";
import { generateStatementExcel } from "@/lib/services/excel/statement-generator";
import { emailService } from "@/lib/services/email";

export interface StatementRequestPayload {
    mobileUserId: number;
    accountNumber: string;
    startDate: string;
    endDate: string;
    format: "PDF" | "EXCEL" | "CSV";
}

export async function enqueueStatementRequest(
    payload: StatementRequestPayload,
    options: { priority?: number; runAt?: Date; maxAttempts?: number } = {}
): Promise<string> {
    const job = await prisma.backgroundJob.create({
        data: {
            type: "STATEMENT_REQUEST",
            payload: payload as unknown as Prisma.InputJsonValue,
            priority: options.priority || 0,
            runAt: options.runAt || new Date(),
            maxAttempts: options.maxAttempts || 3,
        },
    });
    return job.id;
}

export async function handleStatementRequest(job: { id: string; payload: unknown }): Promise<void> {
    if (!fs || !path) throw new Error("FS/Path not available");

    const payload = job.payload as StatementRequestPayload;
    const { mobileUserId, accountNumber, startDate, endDate, format } = payload;

    // 1. Load user with profile
    const user = await prisma.mobileUser.findUnique({
        where: { id: mobileUserId },
        include: { profile: true },
    });

    if (!user || !user.profile) {
        throw new Error("User profile not found");
    }

    // 2. Verify ownership and fetch account metadata
    const accounts = await prisma.mobileUserAccount.findMany({
        where: {
            mobileUserId: user.id,
            accountNumber,
        },
        select: {
            id: true,
            nib: true,
            nuit: true,
            nuib: true,
            swiftCode: true,
        },
    });

    if (accounts.length === 0) {
        throw new Error("You do not own this account");
    }

    const accountMeta = accounts[0];

    // 3. Fetch statement from core banking
    const statementResult = await (await getActiveCoreService()).getStatement(
        accountNumber,
        startDate,
        endDate,
    );

    if (!statementResult.ok || !statementResult.data) {
        const msg = statementResult.error || "Unable to fetch your statement at this time. Please try again later.";
        throw new Error(msg);
    }

    const statementData = statementResult.data;

    // 4. Generate file buffer
    let fileBuffer: Buffer;
    const ext = format === "EXCEL" ? "xlsx" : format.toLowerCase();
    switch (format) {
        case "CSV":
            fileBuffer = await generateStatementCSV({
                accountNumber,
                accountName: `${user.profile.firstName} ${user.profile.lastName}`,
                startDate,
                endDate,
                transactions: statementData.transactions,
                openingBalance: statementData.openingBalance,
                closingBalance: statementData.closingBalance,
                currency: statementData.currency,
            });
            break;
        case "EXCEL":
            fileBuffer = await generateStatementExcel({
                accountNumber,
                accountName: `${user.profile.firstName} ${user.profile.lastName}`,
                startDate,
                endDate,
                transactions: statementData.transactions,
                openingBalance: statementData.openingBalance,
                closingBalance: statementData.closingBalance,
                currency: statementData.currency,
            });
            break;
        default:
            // PDF
            const templateId = await ConfigurationService.getStatementPdfTemplate();
            fileBuffer = await STATEMENT_PDF_TEMPLATES[templateId].generate({
                accountNumber,
                accountName: `${user.profile.firstName} ${user.profile.lastName}`,
                startDate,
                endDate,
                transactions: statementData.transactions,
                openingBalance: statementData.openingBalance,
                closingBalance: statementData.closingBalance,
                currency: statementData.currency,
                nib: accountMeta.nib ?? undefined,
                nuit: accountMeta.nuit ?? undefined,
                nuib: accountMeta.nuib ?? undefined,
                swiftCode: accountMeta.swiftCode ?? undefined,
            });
            break;
    }

    const filename = `statement_${accountNumber}_${startDate}_${endDate}.${ext}`;

    // 5. Write to temp storage and email, then clean up
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "statement-"));
    const tmpPath = path.join(tmpDir, filename);

    try {
        await fs.writeFile(tmpPath, fileBuffer);

        await emailService.sendStatementEmail(
            user.profile.email!,
            `${user.profile.firstName} ${user.profile.lastName}`,
            accountNumber,
            startDate,
            endDate,
            format,
            tmpPath,
            filename
        );
    } finally {
        // Always release temp disk space, even if email fails
        await fs.rm(tmpDir, { recursive: true, force: true }).catch((err) => {
            console.error(`[StatementRequest] Failed to clean up temp dir ${tmpDir}:`, err);
        });
    }
}

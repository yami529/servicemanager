import { accountEnrichmentService } from "./lib/services/background/account-enrichment";
import { prisma } from "./lib/db/prisma";

async function main() {
    const accountNumber = "1040100753017";
    console.log(`🚀 Manually triggering enrichment for account: ${accountNumber}`);

    try {
        const result = await accountEnrichmentService.enrichAccountManual(accountNumber);
        console.log("✅ Enrichment result:", result);

        const updatedAccount = await prisma.mobileUserAccount.findFirst({
            where: { accountNumber },
            select: {
                accountNumber: true,
                categoryId: true,
                categoryName: true,
                holderName: true,
            }
        });

        console.log("📊 Updated account in DB:", updatedAccount);
    } catch (error) {
        console.error("❌ Enrichment failed:", error);
    } finally {
        await prisma.$disconnect();
    }
}

main();

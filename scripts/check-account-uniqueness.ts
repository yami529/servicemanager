
import { prisma } from "../lib/db/prisma";

async function main() {
    console.log('Checking for duplicate Account Numbers...');
    try {
        // Group by accountNumber
        const accounts = await prisma.mobileUserAccount.findMany({
            select: {
                accountNumber: true,
                context: true,
                id: true,
                mobileUserId: true
            }
        });

        const map = new Map<string, typeof accounts>();

        accounts.forEach((acc: any) => {
            // Normalize account number? usually strict string match
            const key = acc.accountNumber;
            if (!map.has(key)) {
                map.set(key, []);
            }
            map.get(key)!.push(acc);
        });

        let duplicatesFound = false;
        map.forEach((group: any, key: any) => {
            if (group.length > 1) {
                duplicatesFound = true;
                console.log(`Duplicate found for AccountNumber '${key}':`);
                group.forEach((acc: any) => {
                    console.log(`  - ID: ${acc.id} | UserID: ${acc.mobileUserId} | Context: ${acc.context}`);
                });
            }
        });

        if (!duplicatesFound) {
            console.log('✅ All account numbers are unique. Safe to add @unique constraint and use as FK.');
        } else {
            console.log('❌ Duplicates exist! Cannot use accountNumber as unique FK without cleanup.');
        }

    } catch (error) {
        console.error('Error:', error);
    } finally {
        await prisma.$disconnect();
    }
}

main();

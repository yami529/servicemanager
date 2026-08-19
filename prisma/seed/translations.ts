import { prisma } from "./client";
import { en } from "../../lib/i18n/dictionaries/en";
import { pt } from "../../lib/i18n/dictionaries/pt";
import { flattenObject } from "../../lib/i18n/utils";

const SYSTEM_LANGUAGES = [
    { code: "en", name: "English", isSystem: true, isDefault: true, isActive: true },
    { code: "pt", name: "Portuguese", isSystem: true, isDefault: false, isActive: true },
];

const DICTIONARIES: Record<string, Record<string, string>> = {
    en: flattenObject(en),
    pt: flattenObject(pt),
};

export async function seedTranslations() {
    console.log("🌱 Seeding languages and system translations...");

    // Seed system languages
    for (const lang of SYSTEM_LANGUAGES) {
        await prisma.language.upsert({
            where: { code: lang.code },
            update: { name: lang.name, isSystem: lang.isSystem, isDefault: lang.isDefault },
            create: lang,
        });
    }
    console.log(`   ✅ ${SYSTEM_LANGUAGES.length} system languages seeded (en, pt)`);

    // Seed all keys from static dictionaries as system overrides
    let created = 0;
    let updated = 0;

    for (const [locale, flat] of Object.entries(DICTIONARIES)) {
        for (const [key, value] of Object.entries(flat)) {
            const existing = await prisma.translationOverride.findUnique({
                where: { key_locale: { key, locale } },
            });

            if (existing) {
                if (!existing.isSystem) {
                    await prisma.translationOverride.update({
                        where: { key_locale: { key, locale } },
                        data: { isSystem: true },
                    });
                    updated++;
                }
            } else {
                await prisma.translationOverride.create({
                    data: { key, locale, value, isSystem: true },
                });
                created++;
            }
        }
    }

    console.log(`   ✅ ${created} system translation keys created`);
    if (updated > 0) console.log(`   🔄 ${updated} existing keys marked as system`);
}

if (require.main === module) {
    seedTranslations()
        .catch((e) => {
            console.error("❌ Translation seeder failed:", e);
            process.exit(1);
        })
        .finally(async () => {
            await prisma.$disconnect();
        });
}

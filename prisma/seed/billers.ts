import { prisma } from "./client";

/** Direct ESB backend (bypasses WSO2 for Malawi billers). */
const ESB_DIRECT_URL = process.env.ESB_DIRECT_URL || "http://172.25.131.190:7055";
const ESB_USERNAME = process.env.T24_USERNAME || "admin";
const ESB_PASSWORD = process.env.T24_PASSWORD || "admin";

const BILLERS = [
    {
        name: "Lilongwe Water Board",
        slug: "LWB_POSTPAID",
        displayName: "LWB Water Bill",
        description: "Lilongwe Water Board postpaid water bills",
        suspenseAccount: "1330000332902",
        baseUrl: ESB_DIRECT_URL,
        currency: "MWK",
        username: ESB_USERNAME,
        password: ESB_PASSWORD,
        reserveTransactionType: "AC40",
        reserveCommissionType: "EDTFTFDH",
        reserveCommissionCode: "DEBIT PLUS CHARGES",
    },
    {
        // Shares LWB_POSTPAID's suspense account per explicit instruction
        // (2026-07-19) - no separate prepaid suspense account from Sheriff yet.
        name: "LWB Prepaid",
        slug: "LWB_PREPAID",
        displayName: "LWB Prepaid Token",
        description: "Lilongwe Water Board prepaid token purchase",
        suspenseAccount: "1330000332902",
        baseUrl: ESB_DIRECT_URL,
        currency: "MWK",
        username: ESB_USERNAME,
        password: ESB_PASSWORD,
        reserveTransactionType: "AC40",
        reserveCommissionType: "EDTFTFDH",
        reserveCommissionCode: "DEBIT PLUS CHARGES",
    },
    {
        name: "Blantyre Water Board",
        slug: "BWB_POSTPAID",
        displayName: "BWB Water Bill",
        description: "Blantyre Water Board postpaid water bills",
        suspenseAccount: "1850000046539",
        baseUrl: ESB_DIRECT_URL,
        currency: "MWK",
        username: ESB_USERNAME,
        password: ESB_PASSWORD,
        reserveTransactionType: "AC40",
        reserveCommissionType: "EDTFTFDH",
        reserveCommissionCode: "DEBIT PLUS CHARGES",
    },
    {
        name: "Central Region Water Board",
        slug: "CRWB_POSTPAID",
        displayName: "CRWB Water Bill",
        description: "Central Region Water Board postpaid water bills",
        suspenseAccount: "1330000356569",
        baseUrl: ESB_DIRECT_URL,
        currency: "MWK",
        username: ESB_USERNAME,
        password: ESB_PASSWORD,
        reserveTransactionType: "AC40",
        reserveCommissionType: "EDTFTFDH",
        reserveCommissionCode: "DEBIT PLUS CHARGES",
    },
    {
        name: "Southern Region Water Board",
        slug: "SRWB_POSTPAID",
        displayName: "SRWB Water Bill",
        description: "Southern Region Water Board postpaid water bills",
        suspenseAccount: "1040000258941",
        baseUrl: ESB_DIRECT_URL,
        currency: "MWK",
        username: ESB_USERNAME,
        password: ESB_PASSWORD,
        reserveTransactionType: "AC40",
        reserveCommissionType: "EDTFTFDH",
        reserveCommissionCode: "DEBIT PLUS CHARGES",
    },
    {
        // Shares SRWB_POSTPAID's suspense account per explicit instruction
        // (2026-07-19) - no separate prepaid suspense account from Sheriff yet.
        name: "SRWB Prepaid",
        slug: "SRWB_PREPAID",
        displayName: "SRWB Prepaid Token",
        description: "Southern Region Water Board prepaid token purchase",
        suspenseAccount: "1040000258941",
        baseUrl: ESB_DIRECT_URL,
        currency: "MWK",
        username: ESB_USERNAME,
        password: ESB_PASSWORD,
        reserveTransactionType: "AC40",
        reserveCommissionType: "EDTFTFDH",
        reserveCommissionCode: "DEBIT PLUS CHARGES",
    },
    // TODO: enable once the API has been tested and verified
    // Suspense account, commission type/code, and transaction type per Sheriff (2026-07-17):
    //   commission type NRWBCOM, commission code CREDIT LESS CHARGES, transaction type ACN2
    // {
    //     name: "Northern Region Water Board Prepaid",
    //     slug: "NRWB_PREPAID",
    //     displayName: "NRWB Prepaid Token",
    //     description: "Northern Region Water Board prepaid token purchase",
    //     suspenseAccount: "MWK1472000420001",
    //     baseUrl: ESB_DIRECT_URL,
    //     currency: "MWK",
    //     username: ESB_USERNAME,
    //     password: ESB_PASSWORD,
    // },
    // TODO: enable once the API has been tested and verified
    // Suspense account, commission type/code, and transaction type per Sheriff (2026-07-17):
    //   commission type NRWBCOM, commission code CREDIT LESS CHARGES, transaction type ACN2
    // {
    //     name: "Northern Region Water Board",
    //     slug: "NRWB_POSTPAID",
    //     displayName: "NRWB Water Bill",
    //     description: "Northern Region Water Board postpaid water bills",
    //     suspenseAccount: "1530000030794",
    //     baseUrl: ESB_DIRECT_URL,
    //     currency: "MWK",
    //     username: ESB_USERNAME,
    //     password: ESB_PASSWORD,
    // },
    {
        name: "MASM",
        slug: "MASM",
        displayName: "MASM Medical Aid",
        description: "Medical Aid Society of Malawi (MASM) claims and payments",
        suspenseAccount: "1850000032589",
        baseUrl: ESB_DIRECT_URL,
        currency: "MWK",
        username: ESB_USERNAME,
        password: ESB_PASSWORD,
        reserveTransactionType: "AC40",
        reserveCommissionType: "EDTFTFDH",
        reserveCommissionCode: "DEBIT PLUS CHARGES",
    },
    {
        name: "ESCOM",
        slug: "ESCOM_PREPAID",
        displayName: "ESCOM Prepaid",
        description: "Electricity Supply Corporation of Malawi prepaid token purchase",
        suspenseAccount: "1040000157207",
        baseUrl: ESB_DIRECT_URL,
        currency: "MWK",
        username: ESB_USERNAME,
        password: ESB_PASSWORD,
        reserveTransactionType: "AC40",
        reserveCommissionType: "EDTFTFDH",
        reserveCommissionCode: "DEBIT PLUS CHARGES",
    },
    {
        name: "Register General",
        slug: "REGISTER_GENERAL",
        displayName: "Register General",
        description: "Government payments and invoice processing",
        suspenseAccount: "1040000152833",
        baseUrl: ESB_DIRECT_URL,
        currency: "MWK",
        username: ESB_USERNAME,
        password: ESB_PASSWORD,
        reserveTransactionType: "AC40",
        reserveCommissionType: "EDTFTFDH",
        reserveCommissionCode: "DEBIT PLUS CHARGES",
    },
    // TODO: suspense account transfer fails in T24 with a generic "Runtime Error"
    // (confirmed via live biller-endpoint-test on 2026-07-18) - needs T24-side investigation
    // {
    //     name: "TNM Airtime",
    //     slug: "TNM_AIRTIME",
    //     displayName: "TNM Airtime",
    //     description: "TNM airtime and bundle topup",
    //     suspenseAccount: "1850000209567",
    //     baseUrl: ESB_DIRECT_URL,
    //     currency: "MWK",
    //     username: process.env.TNM_ESB_USERNAME || "sidlee",
    //     password: process.env.TNM_ESB_PASSWORD || "sidlee",
    //     config: {
    //         internalKey: "eyJraWQiOiJnYXRld2F5X2NlcnRpZmljYXRlX2FsaWFzIiwiYWxnIjoiUlMyNTYifQ.eyJzdWIiOiJhZG1pbkBjYXJib24uc3VwZXIiLCJpc3MiOiJodHRwczpcL1wvMTcyLjI1LjEzMC41Mjo5NDQzXC9vYXV0aDJcL3Rva2VuIiwia2V5dHlwZSI6IlBST0RVQ1RJT04iLCJzdWJzY3JpYmVkQVBJcyI6W3sic3Vic2NyaWJlclRlbmFudERvbWFpbiI6bnVsbCwibmFtZSI6IlRubVRvcHVwIiwiY29udGV4dCI6IlwvZXNiXC9hcGlcL3RubVwvdG9wdXBcL3YxIiwicHVibGlzaGVyIjoiYWRtaW4iLCJ2ZXJzaW9uIjoidjEiLCJzdWJzY3JpcHRpb25UaWVyIjpudWxsfV0sImV4cCI6MTc4NDIwNDk2MSwidG9rZW5fdHlwZSI6IkludGVybmFsS2V5IiwiaWF0IjoxNzg0MTQ0OTYxLCJqdGkiOiI2Y2I2YTM4ZC1mYTg0LTQyM2EtODNjYy00NTYxODVmMTFlMWYifQ.dBacj6TP4N4oR_LiTW3kLszui9Ds7tEA07J7MkxGg-iuYW3JSgEMl0X6PG0oB4hjKm6dZRcoH_mtpEi0qaIdm8b1mXGb48X2L2fZxCz3ebEriBE95qXlR2SIW0gqjRufrVwsKsSk7peTAMvY-gZurci-MVn0I0LIE233pfGHdhFzwd_yUoHp3P1gwFadSeIWoQVjeHaneTioLUkJKrGrf6ROtuIASoGpYpG4sKDOawiX3uioem50Y5w9y80-a_AjLIkkx33KXcQkoD01p_7l1sDfS7lxaOKIoUKEWS36m_uC-6dV1RMfSvQvSpAoY-lcEsgtbv2xMl6ZtOP-2YpQXQ",
    //     },
    // },
    // TODO: suspense account transfer fails in T24 with a generic "Runtime Error"
    // (confirmed via live biller-endpoint-test on 2026-07-18) - needs T24-side investigation
    // {
    //     name: "Airtel Airtime",
    //     slug: "AIRTEL_AIRTIME",
    //     displayName: "Airtel Airtime",
    //     description: "Airtel airtime topup",
    //     suspenseAccount: "1850000209551",
    //     baseUrl: ESB_DIRECT_URL,
    //     currency: "MWK",
    //     username: process.env.AIRTEL_ESB_USERNAME || "ups",
    //     password: process.env.AIRTEL_ESB_PASSWORD || "a0558c",
    //     config: {
    //         internalKey: "eyJraWQiOiJnYXRld2F5X2NlcnRpZmljYXRlX2FsaWFzIiwiYWxnIjoiUlMyNTYifQ.eyJzdWIiOiJhZG1pbkBjYXJib24uc3VwZXIiLCJpc3MiOiJodHRwczpcL1wvMTcyLjI1LjEzMC41Mjo5NDQzXC9vYXV0aDJcL3Rva2VuIiwia2V5dHlwZSI6IlBST0RVQ1RJT04iLCJzdWJzY3JpYmVkQVBJcyI6W3sic3Vic2NyaWJlclRlbmFudERvbWFpbiI6bnVsbCwibmFtZSI6IkFpcnRlbFRvcHVwIiwiY29udGV4dCI6IlwvZXNiXC9hcGlcL2FpcnRlbFwvdG9wdXBcL3YxIiwicHVibGlzaGVyIjoiYWRtaW4iLCJ2ZXJzaW9uIjoidjEiLCJzdWJzY3JpcHRpb25UaWVyIjpudWxsfV0sImV4cCI6MTc4NDIwNDcxNCwidG9rZW5fdHlwZSI6IkludGVybmFsS2V5IiwiaWF0IjoxNzg0MTQ0NzE0LCJqdGkiOiJiMjY0YTBjMC0yZDEyLTRhNWYtYjFkMy0yOTQyNWQ0NTBlMjAifQ.Vf5DwmlJK_koyHba-WeqE5rilKHK0iD6zFvKOLK2qzo9xV_3W0eTjUeqPQG8SK8BynZgkUP2pVdW9vuyk8NCMVH0HOcFn9pGeGCWfuf0aIJQxfu3L0TZoSfn4Tw-X2j0f_Xoc73qe9ec0n9rrySHLTxJr9wzyyeDYJQa9SChugTuxqgu30EGOpbjj27LMBHvObdiNqK3Jo49XMUoSFux4HkYnhX98ii5yje_hHtEfKF5R0Rwgbw2s6Ydf-Iqm-kFjRMrG9bHzV3z7jVvuXR9_ARSr1jRTyPO872zBcc9bjiAljGXYhlW8WbvzGVmspWAz92dRRU0OCXzZzb779yRTQ",
    //     },
    // },
];

export async function seedBillers() {
    console.log("🌱 Seeding billers...");

    let created = 0;
    let updated = 0;

    for (const billerData of BILLERS) {
        const existing = await prisma.biller.findUnique({ where: { slug: billerData.slug } });

        if (existing) {
            await prisma.biller.update({
                where: { slug: billerData.slug },
                data: billerData,
            });
            updated++;
        } else {
            await prisma.biller.create({ data: billerData });
            created++;
            console.log(`   ✅ ${billerData.name}`);
        }
    }

    if (updated > 0) console.log(`   🔄 ${updated} billers updated with new fields`);
    console.log(`   ✅ ${created} billers created`);
}

async function main() {
    try {
        await seedBillers();
    } finally {
        await prisma.$disconnect();
    }
}

if (require.main === module) {
  main().catch((e) => {
    console.error("❌ Biller seeder failed:", e);
    process.exit(1);
  });
}

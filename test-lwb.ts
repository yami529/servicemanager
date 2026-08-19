import { ESBClient } from "./lib/services/shared/esb-client";
import * as dotenv from "dotenv";

dotenv.config();

async function testLwb() {
    const client = new ESBClient();
    const endpoint = "/esb/api/lwb-postpaid-test/v1/transactions";
    const body = {
        "transactionType": "AC",
        "externalTransactionId": "TEST_" + Date.now(),
        "creditAccountNumber": "00127161",
        "debitAmount": "100",
        "debitCurrency": "MWK",
        "debitAccountNumber": "1520000114607",
        "debitAccountType": "SUSPENSE"
    };

    console.log("--- TEST 1: Wrapped Payload ---");
    const wrappedBody = { header: {}, body: body };
    const res1 = await (client as any).request(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(wrappedBody)
    });
    console.log(`Status: ${res1.status}`);
    console.log(`Raw: ${res1.raw}`);

    console.log("\n--- TEST 2: Flat Payload ---");
    const res2 = await (client as any).request(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
    });
    console.log(`Status: ${res2.status}`);
    console.log(`Raw: ${res2.raw}`);
}

testLwb().catch(console.error);

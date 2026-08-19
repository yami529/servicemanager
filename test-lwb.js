const https = require("https");

async function testLwb() {
    const baseUrl = process.env.T24_BASE_URL || process.env.T24_ESB_URL || "https://abakula.kamstar.tech";
    const url = `${baseUrl}/esb/api/lwb-postpaid-test/v1/transactions`;
    const auth = Buffer.from("admin:admin").toString("base64");
    const ct = "application/vnd.fdh.biller.v1+json";

    const bodyOriginal = {
        "our-transaction-id": "TEST_" + Date.now(),
        "account-number": "00127161",
        "amount": 200,
        "currency": "MWK",
        "debit-account": "1520000114607",
        "debit-account-type": "SUSPENSE"
    };

    console.log(`\n--- CONTENT-TYPE: ${ct} ---`);
    
    console.log("TEST: Flat Payload (Original Fields)");
    await makeRequest(url, {
        "Authorization": `Basic ${auth}`,
        "Content-Type": ct,
        "Accept": "application/json"
    }, bodyOriginal);

    console.log("\nTEST: Wrapped Payload (Original Fields)");
    await makeRequest(url, {
        "Authorization": `Basic ${auth}`,
        "Content-Type": ct,
        "Accept": "application/json"
    }, { header: {}, body: bodyOriginal });
}

async function makeRequest(url, headers, data) {
    return new Promise((resolve) => {
        const urlObj = new URL(url);
        const options = {
            hostname: urlObj.hostname,
            path: urlObj.pathname,
            method: "POST",
            headers: headers,
            family: 4
        };

        const req = https.request(options, (res) => {
            let respData = "";
            res.on("data", (chunk) => (respData += chunk));
            res.on("end", () => {
                console.log(`Status: ${res.statusCode} ${res.statusMessage}`);
                console.log(`Raw Response: ${respData}`);
                resolve();
            });
        });

        req.on("error", (e) => {
            console.error(`Error: ${e.message}`);
            resolve();
        });

        req.write(JSON.stringify(data));
        req.end();
    });
}

testLwb().catch(console.error);

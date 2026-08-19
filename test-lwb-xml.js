const https = require("https");

async function testLwb() {
    const baseUrl = process.env.T24_BASE_URL || process.env.T24_ESB_URL || "https://abakula.kamstar.tech";
    const url = `${baseUrl}/esb/api/lwb-postpaid-test/v1/transactions`;
    const auth = Buffer.from("admin:admin").toString("base64");
    
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<post-payment-request>
    <our-transaction-id>TEST_${Date.now()}</our-transaction-id>
    <account-number>00127161</account-number>
    <amount>100</amount>
    <currency>MWK</currency>
    <debit-account>1520000114607</debit-account>
    <debit-account-type>SUSPENSE</debit-account-type>
    <customer-account-number>00127161</customer-account-number>
    <customer-account-name>John Doe</customer-account-name>
</post-payment-request>`;

    const contentTypes = ["text/xml", "application/xml", "application/json"];

    for (const ct of contentTypes) {
        console.log(`\n--- CONTENT-TYPE: ${ct} (XML Body) ---`);
        await makeRequest(url, {
            "Authorization": `Basic ${auth}`,
            "Content-Type": ct,
            "Accept": "application/json"
        }, xml);
    }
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

        req.write(data);
        req.end();
    });
}

testLwb().catch(console.error);

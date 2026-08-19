import { prisma } from "./client";

// ─── Shared body templates ────────────────────────────────────────────────────
//
// Placeholders:
//   {fieldName}       — resolved from workflow/request params at runtime
//   {env:VAR_NAME}    — resolved from process.env at runtime
//   {timestamp_ddmmyyyy}  — DD/MM/YYYY HH:mm:ss computed at call time (Airtel)
//   {timestamp_iso}       — YYYY-MM-DDTHH:mm:ss computed at call time (TNM)
//
// Defaults applied by executor when param is absent:
//   currency              → MWK
//   creditAccount         → accountNumber
//   creditAccountType     → account
//   debitAccountType      → account
//   customerAccountNumber → debitAccount
//   customerAccountName   → WATER BILL PAYMENT (water) / AIRTIME PURCHASE (airtime)

const WATER_PAYMENT_BODY = `<?xml version="1.0" encoding="UTF-8"?>
<post-payment-request>
\t<our-transaction-id>{externalTxnId}</our-transaction-id>
\t<account-number>{accountNumber}</account-number>
\t<amount>{amount}</amount>
\t<currency>{currency}</currency>
\t<credit-account>{creditAccount}</credit-account>
\t<credit-account-type>{creditAccountType}</credit-account-type>
\t<debit-account>{debitAccount}</debit-account>
\t<debit-account-type>{debitAccountType}</debit-account-type>
\t<customer-account-number>{customerAccountNumber}</customer-account-number>
\t<customer-account-name>{customerAccountName}</customer-account-name>
</post-payment-request>`;

// MASM differs from water: adds <type>M</type>, omits credit-account defaults
const MASM_PAYMENT_BODY = `<?xml version="1.0" encoding="UTF-8"?>
<post-payment-request>
\t<our-transaction-id>{externalTxnId}</our-transaction-id>
\t<account-number>{accountNumber}</account-number>
\t<amount>{amount}</amount>
\t<type>M</type>
\t<currency>{currency}</currency>
\t<credit-account>{creditAccount}</credit-account>
\t<credit-account-type>{creditAccountType}</credit-account-type>
\t<debit-account>{debitAccount}</debit-account>
\t<debit-account-type>{debitAccountType}</debit-account-type>
\t<customer-account-number>{customerAccountNumber}</customer-account-number>
\t<customer-account-name>{customerAccountName}</customer-account-name>
</post-payment-request>`;

// Register General: adds <invoice-number>, no credit-account fields
const REGISTER_GENERAL_PAYMENT_BODY = `<?xml version="1.0"?>
<post-payment-request>
\t<our-transaction-id>{externalTxnId}</our-transaction-id>
\t<invoice-number>{invoiceNumber}</invoice-number>
\t<account-number>{accountNumber}</account-number>
\t<amount>{amount}</amount>
\t<currency>{currency}</currency>
\t<debit-account>{debitAccount}</debit-account>
\t<debit-account-type>{debitAccountType}</debit-account-type>
\t<customer-account-number>{customerAccountNumber}</customer-account-number>
\t<customer-account-name>{customerAccountName}</customer-account-name>
</post-payment-request>`;

// Airtel <COMMAND> envelope. Credentials go in query params (EMBEDDED_IN_QUERY).
// DATE token is a computed timestamp in DD/MM/YYYY HH:mm:ss format.
const AIRTEL_PAYMENT_BODY = `<?xml version="1.0"?>
<COMMAND>
\t<TYPE>EXRCTRFREQ</TYPE>
\t<DATE>{timestamp_ddmmyyyy}</DATE>
\t<EXTNWCODE>MW</EXTNWCODE>
\t<MSISDN>999512222</MSISDN>
\t<PIN>1234567890123456</PIN>
\t<LOGINID>string</LOGINID>
\t<PASSWORD>string</PASSWORD>
\t<EXTCODE>string</EXTCODE>
\t<EXTREFNUM>{externalTxnId}</EXTREFNUM>
\t<MSISDN2>{msisdn}</MSISDN2>
\t<AMOUNT>{amount}</AMOUNT>
\t<LANGUAGE1>0</LANGUAGE1>
\t<LANGUAGE2>0</LANGUAGE2>
\t<SELECTOR>1</SELECTOR>
</COMMAND>`;

// Airtel query params — LOGIN/PASSWORD resolved from env at runtime
const AIRTEL_QUERY_PARAMS = {
    REQUEST_GATEWAY_CODE: "TGW",
    REQUEST_GATEWAY_TYPE: "TGW",
    SOURCE_TYPE: "EXT",
    SERVICE_PORT: "190",
    LOGIN: "{env:AIRTEL_ESB_USERNAME}",
    PASSWORD: "{env:AIRTEL_ESB_PASSWORD}",
    MSISDN: "{msisdn}",
    AMOUNT: "{amount}",
};

// TNM SOAP envelope. Credentials embedded in body (EMBEDDED_IN_BODY).
// RequestTime token is ISO format without milliseconds: YYYY-MM-DDTHH:mm:ss.
// TNM SOAP envelope. Credentials and sender details match the working sandbox request.
// RequestTime token is ISO format without milliseconds: YYYY-MM-DDTHH:mm:ss.
const TNM_PAYMENT_BODY = `\u003csoapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/"\u003e
\t\u003csoapenv:Header\u003e
\t\u003c/soapenv:Header\u003e
\t\u003csoapenv:Body\u003e
\t\t\u003cerec:recharge xmlns:erec="http://erecharge.sixdee.com"\u003e
\t\t\t\u003cRechargeRequest\u003e
\t\t\t\t\u003cWSUsername\u003esidlee\u003c/WSUsername\u003e
\t\t\t\t\u003cWSPassword\u003esidlee\u003c/WSPassword\u003e
\t\t\t\t\u003cExternalTxnId\u003e{externalTxnId}\u003c/ExternalTxnId\u003e
\t\t\t\t\u003cRequestTime\u003e{timestamp_iso}\u003c/RequestTime\u003e
\t\t\t\t\u003cChannel\u003eAPI\u003c/Channel\u003e
\t\t\t\t\u003cSenderMsisdn\u003e265888800900\u003c/SenderMsisdn\u003e
\t\t\t\t\u003cSenderUserId\u003e5761974728\u003c/SenderUserId\u003e
\t\t\t\t\u003cPin\u003e3026\u003c/Pin\u003e
\t\t\t\t\u003cSubscriberMsisdn\u003e{msisdn}\u003c/SubscriberMsisdn\u003e
\t\t\t\t\u003cAmount\u003e{amount}\u003c/Amount\u003e
\t\t\t\t\u003cExternalSystem\u003ep1\u003c/ExternalSystem\u003e
\t\t\t\t\u003cParameters\u003e
\t\t\t\t\t\u003cParameter\u003e
\t\t\t\t\t\t\u003ckey\u003ePREPAID\u003c/key\u003e
\t\t\t\t\t\t\u003cvalue\u003etrue\u003c/value\u003e
\t\t\t\t\t\u003c/Parameter\u003e
\t\t\t\t\u003c/Parameters\u003e
\t\t\t\t\u003cPrefix\u003eLMN\u003c/Prefix\u003e
\t\t\t\t\u003cAdditionalnfo\u003eLMN Outlaw\u003c/Additionalnfo\u003e
\t\t\t\u003c/RechargeRequest\u003e
\t\t\u003c/erec:recharge\u003e
\t\u003c/soapenv:Body\u003e
\u003c/soapenv:Envelope\u003e`;

// ─── Business-level success/failure check ────────────────────────────────────
//
// Every biller endpoint returns HTTP 200 even on a business failure, with the
// real pass/fail signal encoded in the response body. This is checked
// unconditionally by BillerService.executeEndpoint() - a missing __successPath
// is treated as a configuration error, not a silent fallback to HTTP-status
// checking, so every endpoint below must set one. Carried inside
// responseMapping under reserved keys (see getSuccessCheckConfig in
// response-normalization.ts) rather than dedicated columns, so this never
// needs a schema migration to configure for a new endpoint.
//
// Confirmed from real ESB test responses (.information/FDH Integrations -
// Test.postman_collection.json) for every water biller (LWB/BWB/SRWB
// postpaid+prepaid), MASM, Registrar General, and Airtel's customer-lookup
// endpoint: the shared ESB gateway wraps ALL of these in the same envelope -
// {"response":{"status":"success"|"request failed"|"not found", "message":
// "...", "account": {...}}} - regardless of which downstream biller it's
// proxying to. Only the failure message varies; "success" is the one
// consistent success token across every one of them.
const GATEWAY_SUCCESS_CHECK = {
    responseMapping: {
        __successPath: "response.status",
        __successValues: ["success"],
        __errorMessagePath: "response.message",
    },
};

// ─── Endpoint definitions per biller ─────────────────────────────────────────

const ENDPOINT_DEFINITIONS: {
    billerSlug: string;
    endpoints: {
        name: string;
        endpointType: string;
        method: string;
        path: string;
        description: string;
        contentType: string | null;
        bodyTemplate: string | null;
        queryParams: Record<string, string> | null;
        responseParserType: string;
        isActive: boolean;
        reserveAmount?: boolean;
        responseMapping?: Record<string, any> | null;
    }[];
}[] = [
    // ─── LWB_POSTPAID ──────────────────────────────────────────────────────
    {
        billerSlug: "LWB_POSTPAID",
        endpoints: [
            {
                name: "Account Lookup",
                endpointType: "LOOKUP",
                method: "GET",
                path: "/api/lwb-postpaid-test/accounts/{accountNumber}",
                description: "Fetch outstanding balance for a Lilongwe Water Board postpaid account",
                contentType: null,
                bodyTemplate: null,
                queryParams: null,
                responseParserType: "XML_GENERIC",
                isActive: true,
                // Confirmed via a real live success response (account 0012716,
                // 2026-07-18): {"response":{"status":"success","account":{"id":23,
                // "integration_id":1,"number":"0012716","name":"LILONGWE WATER
                // BOARD","description":"AREA 03 PLOT WWRK PTN 2","attribute_1":null,
                // "attribute_2":"03//WWRK/2","attribute_3":" 0.0000","attribute_4":
                // "2023-03-31T00:00:00","attribute_5":null,"attribute_6":null,
                // "created_at":"2023-07-05T09:44:20","updated_at":"2023-07-05T09:44:20"}}}
                // "name" is the BILLER's own name (the water board), not the
                // customer's — flattened to billerName so it isn't mistaken for/
                // mapped into customerName. attribute_1-6 are unlabeled by the
                // partner API; meanings (e.g. which one is balance) are unconfirmed.
                // Only this endpoint has a directly confirmed success example —
                // the other water-board/Registrar General LOOKUP endpoints are
                // assumed (not independently confirmed) to share the same envelope.
                responseMapping: {
                    ...GATEWAY_SUCCESS_CHECK.responseMapping,
                    accountId: "response.account.id",
                    integrationId: "response.account.integration_id",
                    accountNumber: "response.account.number",
                    billerName: "response.account.name",
                    description: "response.account.description",
                    attribute1: "response.account.attribute_1",
                    attribute2: "response.account.attribute_2",
                    attribute3: "response.account.attribute_3",
                    attribute4: "response.account.attribute_4",
                    attribute5: "response.account.attribute_5",
                    attribute6: "response.account.attribute_6",
                    createdAt: "response.account.created_at",
                    updatedAt: "response.account.updated_at",
                },
            },
            {
                name: "Post Payment",
                endpointType: "PAYMENT",
                reserveAmount: true,
                method: "POST",
                path: "/api/lwb-postpaid-test/transactions",
                description: "Post an XML payment for LWB postpaid bill",
                contentType: "application/xml",
                bodyTemplate: WATER_PAYMENT_BODY,
                queryParams: null,
                responseParserType: "XML_GENERIC",
                isActive: true,
                // Confirmed via a REAL live successful payment (account 0012716,
                // 101 MWK, 2026-07-19): {"response":{"status":"success",
                // "transaction":{"our-transaction-id":"TEST-LWB-REAL-0002",
                // "their-transaction-id":"4c9cca2f4ccb451586d8e26033e680ea",
                // "account-number":"0012716","amount":101.00,"currency":"MWK",
                // "attribute_1":"Payment successful.","attribute_2":
                // "03//WWRK/2","attribute_3":" 0.0000","attribute_4":
                // "2023-03-31T00:00:00","attribute_5":null,"attribute_6":null,
                // "created_at":"2026-07-19T05:27:48...","updated_at":
                // "2026-07-19T05:27:48..."}}} - same hyphenated "transaction"
                // shape as Register General's confirmed PAYMENT response.
                responseMapping: {
                    ...GATEWAY_SUCCESS_CHECK.responseMapping,
                    ourTransactionId: "response.transaction.our-transaction-id",
                    theirTransactionId: "response.transaction.their-transaction-id",
                    accountNumber: "response.transaction.account-number",
                    amount: "response.transaction.amount",
                    currency: "response.transaction.currency",
                    attribute1: "response.transaction.attribute_1",
                    attribute2: "response.transaction.attribute_2",
                    attribute3: "response.transaction.attribute_3",
                    attribute4: "response.transaction.attribute_4",
                    attribute5: "response.transaction.attribute_5",
                    attribute6: "response.transaction.attribute_6",
                    createdAt: "response.transaction.created_at",
                    updatedAt: "response.transaction.updated_at",
                },
            },
        ],
    },

    // ─── LWB_PREPAID ───────────────────────────────────────────────────────
    // Uses a different base path (/api/v1/) — different system from postpaid
    {
        billerSlug: "LWB_PREPAID",
        endpoints: [
            {
                name: "Account Lookup",
                endpointType: "LOOKUP",
                method: "GET",
                path: "/api/lwb-prepaid-test/accounts/{accountNumber}",
                description: "Validate an LWB prepaid meter and fetch token details",
                contentType: null,
                bodyTemplate: null,
                queryParams: null,
                responseParserType: "XML_GENERIC",
                isActive: true,
                // Confirmed via a real live success response (account
                // 47500085205, 2026-07-19): {"response":{"status":"success",
                // "account":{"id":16,"integration_id":2,"number":47500085205,
                // "name":"ALID SOSOLA","description":"P O BOX 430 LILONGWE",
                // "attribute_1":99,"attribute_2":"MK0.00","attribute_3":
                // "01//FE/1157","attribute_4":"","attribute_5":"","attribute_6":
                // "","created_at":"2025-11-30T09:43:00","updated_at":
                // "2025-11-30T09:43:00"}}} - same shared envelope/schema as the
                // postpaid boards. attribute_2 looks like a balance ("MK0.00"),
                // but kept generic per the same reasoning as the other billers.
                responseMapping: {
                    ...GATEWAY_SUCCESS_CHECK.responseMapping,
                    accountId: "response.account.id",
                    integrationId: "response.account.integration_id",
                    accountNumber: "response.account.number",
                    billerName: "response.account.name",
                    description: "response.account.description",
                    attribute1: "response.account.attribute_1",
                    attribute2: "response.account.attribute_2",
                    attribute3: "response.account.attribute_3",
                    attribute4: "response.account.attribute_4",
                    attribute5: "response.account.attribute_5",
                    attribute6: "response.account.attribute_6",
                    createdAt: "response.account.created_at",
                    updatedAt: "response.account.updated_at",
                },
            },
            {
                name: "Post Payment",
                endpointType: "PAYMENT",
                reserveAmount: true,
                method: "POST",
                path: "/api/lwb-prepaid-test/transactions",
                description: "Post an XML payment for LWB prepaid token purchase",
                contentType: "application/xml",
                bodyTemplate: WATER_PAYMENT_BODY,
                queryParams: null,
                responseParserType: "XML_GENERIC",
                isActive: true,
                // Confirmed via a REAL live successful payment (account
                // 47500085205, 101 MWK, 2026-07-19) - this endpoint replies in
                // XML (not JSON like the other billers), but parses to the same
                // shape: <response><status>success</status><transaction>
                // <our-transaction-id>TEST-LWBP-REAL-0002</our-transaction-id>
                // <their-transaction-id>7589ee9242d6459886a8c39ecf41dae0</their-transaction-id>
                // <account-number>47500085205</account-number><amount>101.00</amount>
                // <currency>MWK</currency><attribute_1>49399462922875830278</attribute_1>
                // <attribute_2>MK0.00</attribute_2><attribute_3>0.26</attribute_3>
                // <attribute_4>101.00</attribute_4><attribute_5> </attribute_5>
                // <attribute_6> </attribute_6>...</transaction></response> -
                // attribute_1 is a long token/serial (likely the prepaid token
                // issued), attribute_2/3/4 look like balance/rate/amount.
                responseMapping: {
                    ...GATEWAY_SUCCESS_CHECK.responseMapping,
                    ourTransactionId: "response.transaction.our-transaction-id",
                    theirTransactionId: "response.transaction.their-transaction-id",
                    accountNumber: "response.transaction.account-number",
                    amount: "response.transaction.amount",
                    currency: "response.transaction.currency",
                    attribute1: "response.transaction.attribute_1",
                    attribute2: "response.transaction.attribute_2",
                    attribute3: "response.transaction.attribute_3",
                    attribute4: "response.transaction.attribute_4",
                    attribute5: "response.transaction.attribute_5",
                    attribute6: "response.transaction.attribute_6",
                    createdAt: "response.transaction.created_at",
                    updatedAt: "response.transaction.updated_at",
                },
            },
        ],
    },

    // ─── BWB_POSTPAID ──────────────────────────────────────────────────────
    {
        billerSlug: "BWB_POSTPAID",
        endpoints: [
            {
                name: "Account Lookup",
                endpointType: "LOOKUP",
                method: "GET",
                path: "/api/bwb-postpaid-test/accounts/{accountNumber}",
                description: "Fetch outstanding balance for a Blantyre Water Board postpaid account",
                contentType: null,
                bodyTemplate: null,
                queryParams: null,
                responseParserType: "XML_GENERIC",
                isActive: true,
                // Confirmed via a real live success response (account 016207721,
                // 2026-07-18): {"response":{"status":"success","account":{"id":11,
                // "integration_id":5,"number":"016207721","name":"Thermal Till
                // Containers","description":"Hannover Avenue","attribute_1":
                // "0111450292","attribute_2":null,"attribute_3":null,"attribute_4":
                // null,"attribute_5":null,"attribute_6":null,"created_at":
                // "2025-11-30T09:43:00","updated_at":"2025-11-30T09:43:00"}}} -
                // same shared envelope/schema as LWB_POSTPAID's confirmed example.
                // "name" is the account holder's name (a business here), flattened
                // to billerName for consistency with LWB_POSTPAID's mapping.
                responseMapping: {
                    ...GATEWAY_SUCCESS_CHECK.responseMapping,
                    accountId: "response.account.id",
                    integrationId: "response.account.integration_id",
                    accountNumber: "response.account.number",
                    billerName: "response.account.name",
                    description: "response.account.description",
                    attribute1: "response.account.attribute_1",
                    attribute2: "response.account.attribute_2",
                    attribute3: "response.account.attribute_3",
                    attribute4: "response.account.attribute_4",
                    attribute5: "response.account.attribute_5",
                    attribute6: "response.account.attribute_6",
                    createdAt: "response.account.created_at",
                    updatedAt: "response.account.updated_at",
                },
            },
            {
                name: "Post Payment",
                endpointType: "PAYMENT",
                reserveAmount: true,
                method: "POST",
                path: "/api/bwb-postpaid-test/transactions",
                description: "Post an XML payment for BWB postpaid bill",
                contentType: "application/xml",
                bodyTemplate: WATER_PAYMENT_BODY,
                queryParams: null,
                responseParserType: "XML_GENERIC",
                isActive: true,
                // Confirmed via a REAL live successful payment (account
                // 016207721, 101 MWK, 2026-07-19): {"response":{"status":
                // "success","transaction":{"our-transaction-id":
                // "TEST-BWB-REAL-0002","their-transaction-id":
                // "9614e59c2a414f92bb8dbe9dab656556","account-number":
                // "016207721","amount":101.00,"currency":"MWK","attribute_1":
                // "Payment successful.","attribute_2":null,"attribute_3":null,
                // "attribute_4":null,"attribute_5":null,"attribute_6":null,
                // "created_at":"2026-07-19T05:27:57...","updated_at":
                // "2026-07-19T05:27:57..."}}}
                responseMapping: {
                    ...GATEWAY_SUCCESS_CHECK.responseMapping,
                    ourTransactionId: "response.transaction.our-transaction-id",
                    theirTransactionId: "response.transaction.their-transaction-id",
                    accountNumber: "response.transaction.account-number",
                    amount: "response.transaction.amount",
                    currency: "response.transaction.currency",
                    attribute1: "response.transaction.attribute_1",
                    attribute2: "response.transaction.attribute_2",
                    attribute3: "response.transaction.attribute_3",
                    attribute4: "response.transaction.attribute_4",
                    attribute5: "response.transaction.attribute_5",
                    attribute6: "response.transaction.attribute_6",
                    createdAt: "response.transaction.created_at",
                    updatedAt: "response.transaction.updated_at",
                },
            },
        ],
    },

    // ─── SRWB_POSTPAID ─────────────────────────────────────────────────────
    // Note: source code had a missing leading slash (bug) — fixed here
    {
        billerSlug: "SRWB_POSTPAID",
        endpoints: [
            {
                name: "Account Lookup",
                endpointType: "LOOKUP",
                method: "GET",
                path: "/api/srwb-postpaid-test/accounts/{accountNumber}",
                description: "Fetch outstanding balance for an SRWB postpaid account",
                contentType: null,
                bodyTemplate: null,
                queryParams: null,
                responseParserType: "XML_GENERIC",
                isActive: true,
                // Confirmed via a real live success response (account MMB01132,
                // 2026-07-19): {"response":{"status":"success","account":{"id":10,
                // "integration_id":3,"number":"MMB01132","name":"Raphael Nthara",
                // "description":"P.O. BOX 1865 Limbe","attribute_1":265999800900,
                // "attribute_2":null,"attribute_3":null,"attribute_4":null,
                // "attribute_5":null,"attribute_6":null,"created_at":
                // "2025-11-30T09:43:00","updated_at":"2025-11-30T09:43:00"}}} -
                // same shared envelope/schema as the other water boards.
                responseMapping: {
                    ...GATEWAY_SUCCESS_CHECK.responseMapping,
                    accountId: "response.account.id",
                    integrationId: "response.account.integration_id",
                    accountNumber: "response.account.number",
                    billerName: "response.account.name",
                    description: "response.account.description",
                    attribute1: "response.account.attribute_1",
                    attribute2: "response.account.attribute_2",
                    attribute3: "response.account.attribute_3",
                    attribute4: "response.account.attribute_4",
                    attribute5: "response.account.attribute_5",
                    attribute6: "response.account.attribute_6",
                    createdAt: "response.account.created_at",
                    updatedAt: "response.account.updated_at",
                },
            },
            {
                name: "Post Payment",
                endpointType: "PAYMENT",
                reserveAmount: true,
                method: "POST",
                path: "/api/srwb-postpaid-test/transactions",
                description: "Post an XML payment for SRWB postpaid bill",
                contentType: "application/xml",
                bodyTemplate: WATER_PAYMENT_BODY,
                queryParams: null,
                responseParserType: "XML_GENERIC",
                isActive: true,
                // Confirmed via a REAL live successful payment (account
                // MMB01132, 101 MWK, 2026-07-19): {"response":{"status":
                // "success","transaction":{"our-transaction-id":
                // "TEST-SRWB-REAL-0002","their-transaction-id":
                // "813ef9b91aa043bc897ba5bf52c8f740","account-number":
                // "MMB01132","amount":101.00,"currency":"MWK","attribute_1":
                // "Payment successful.","attribute_2":null,"attribute_3":null,
                // "attribute_4":null,"attribute_5":null,"attribute_6":null,
                // "created_at":"2026-07-19T05:28:06...","updated_at":
                // "2026-07-19T05:28:06..."}}}
                responseMapping: {
                    ...GATEWAY_SUCCESS_CHECK.responseMapping,
                    ourTransactionId: "response.transaction.our-transaction-id",
                    theirTransactionId: "response.transaction.their-transaction-id",
                    accountNumber: "response.transaction.account-number",
                    amount: "response.transaction.amount",
                    currency: "response.transaction.currency",
                    attribute1: "response.transaction.attribute_1",
                    attribute2: "response.transaction.attribute_2",
                    attribute3: "response.transaction.attribute_3",
                    attribute4: "response.transaction.attribute_4",
                    attribute5: "response.transaction.attribute_5",
                    attribute6: "response.transaction.attribute_6",
                    createdAt: "response.transaction.created_at",
                    updatedAt: "response.transaction.updated_at",
                },
            },
        ],
    },

    // ─── SRWB_PREPAID ──────────────────────────────────────────────────────
    // Note: source code had a missing leading slash (bug) — fixed here
    {
        billerSlug: "SRWB_PREPAID",
        endpoints: [
            {
                name: "Account Lookup",
                endpointType: "LOOKUP",
                method: "GET",
                path: "/api/srwb-prepaid-test/accounts/{accountNumber}",
                description: "Validate an SRWB prepaid meter and fetch token details",
                contentType: null,
                bodyTemplate: null,
                queryParams: null,
                responseParserType: "XML_GENERIC",
                isActive: true,
                // Confirmed via a real live success response (account
                // 0120014000828, 2026-07-19): {"response":{"status":"success",
                // "account":{"id":9,"integration_id":4,"number":"0120014000828",
                // "name":"Jane Phiri","description":"P.O. BOX 64","attribute_1":
                // 265999800900,"attribute_2":null,"attribute_3":null,
                // "attribute_4":null,"attribute_5":null,"attribute_6":null,
                // "created_at":"2025-11-30T09:43:00","updated_at":
                // "2025-11-30T09:43:00"}}} - same shared envelope/schema as the
                // postpaid boards.
                responseMapping: {
                    ...GATEWAY_SUCCESS_CHECK.responseMapping,
                    accountId: "response.account.id",
                    integrationId: "response.account.integration_id",
                    accountNumber: "response.account.number",
                    billerName: "response.account.name",
                    description: "response.account.description",
                    attribute1: "response.account.attribute_1",
                    attribute2: "response.account.attribute_2",
                    attribute3: "response.account.attribute_3",
                    attribute4: "response.account.attribute_4",
                    attribute5: "response.account.attribute_5",
                    attribute6: "response.account.attribute_6",
                    createdAt: "response.account.created_at",
                    updatedAt: "response.account.updated_at",
                },
            },
            {
                name: "Post Payment",
                endpointType: "PAYMENT",
                reserveAmount: true,
                method: "POST",
                path: "/api/srwb-prepaid-test/transactions",
                description: "Post an XML payment for SRWB prepaid token purchase",
                contentType: "application/xml",
                bodyTemplate: WATER_PAYMENT_BODY,
                queryParams: null,
                responseParserType: "XML_GENERIC",
                isActive: true,
                // Confirmed via a REAL live successful payment (account
                // 0120014000828, 101 MWK, 2026-07-19): {"response":{"status":
                // "success","transaction":{"our-transaction-id":
                // "TEST-SRWBP-REAL-0002","their-transaction-id":
                // "518952424be043629bc88f75f86aa08a","account-number":
                // "0120014000828","amount":101.00,"currency":"MWK",
                // "attribute_1":89026507375304522402,"attribute_2":null,
                // "attribute_3":0.26,"attribute_4":101.00,"attribute_5":null,
                // "attribute_6":null,"created_at":"2026-07-19T05:28:32...",
                // "updated_at":"2026-07-19T05:28:32..."}}} - attribute_1 is a
                // large numeric token/reference (a prepaid meter token,
                // likely); attribute_3/4 look like tariff rate and amount.
                responseMapping: {
                    ...GATEWAY_SUCCESS_CHECK.responseMapping,
                    ourTransactionId: "response.transaction.our-transaction-id",
                    theirTransactionId: "response.transaction.their-transaction-id",
                    accountNumber: "response.transaction.account-number",
                    amount: "response.transaction.amount",
                    currency: "response.transaction.currency",
                    attribute1: "response.transaction.attribute_1",
                    attribute2: "response.transaction.attribute_2",
                    attribute3: "response.transaction.attribute_3",
                    attribute4: "response.transaction.attribute_4",
                    attribute5: "response.transaction.attribute_5",
                    attribute6: "response.transaction.attribute_6",
                    createdAt: "response.transaction.created_at",
                    updatedAt: "response.transaction.updated_at",
                },
            },
        ],
    },

    // ─── MASM ──────────────────────────────────────────────────────────────
    // queryParams stores the ?type=M param separately from the path
    {
        billerSlug: "MASM",
        endpoints: [
            {
                name: "Account Lookup",
                endpointType: "LOOKUP",
                method: "GET",
                path: "/api/masm-test/accounts/{accountNumber}",
                description: "Lookup MASM member account details by meter/member number",
                contentType: null,
                bodyTemplate: null,
                queryParams: { type: "M" },
                responseParserType: "XML_GENERIC",
                isActive: true,
                // Confirmed via a captured real success response (Postman
                // collection, account 150039717): {"response":{"status":"success",
                // "account":{"id":510244,"integration_id":27,"number":"150039717",
                // "name":"150039717MS CUCUMBER SPICE","description":"EXECUTIVE",
                // "attribute_1":"399700","attribute_2":"","attribute_3":"",
                // "attribute_4":"","attribute_5":"","attribute_6":"","created_at":
                // "2024-09-10T08:49:49.000000Z","updated_at":
                // "2024-09-10T08:49:49.000000Z"}}} - same shared envelope/schema
                // as the water boards. attribute_1 here looks like a reference
                // number, unrelated to what attribute_1 means for other billers -
                // kept generic rather than guessing a per-biller semantic name.
                responseMapping: {
                    ...GATEWAY_SUCCESS_CHECK.responseMapping,
                    accountId: "response.account.id",
                    integrationId: "response.account.integration_id",
                    accountNumber: "response.account.number",
                    billerName: "response.account.name",
                    description: "response.account.description",
                    attribute1: "response.account.attribute_1",
                    attribute2: "response.account.attribute_2",
                    attribute3: "response.account.attribute_3",
                    attribute4: "response.account.attribute_4",
                    attribute5: "response.account.attribute_5",
                    attribute6: "response.account.attribute_6",
                    createdAt: "response.account.created_at",
                    updatedAt: "response.account.updated_at",
                },
            },
            {
                name: "Post Payment",
                endpointType: "PAYMENT",
                reserveAmount: true,
                method: "POST",
                path: "/api/masm-test/transactions",
                description: "Post an XML payment for MASM — includes hardcoded <type>M</type>",
                contentType: "application/xml",
                bodyTemplate: MASM_PAYMENT_BODY,
                queryParams: null,
                responseParserType: "XML_GENERIC",
                isActive: true,
                // Confirmed via a REAL live successful payment (account
                // 150039717, 101 MWK, 2026-07-19): {"response":{"status":
                // "success","transaction":{"our-transaction-id":
                // "TEST-MASM-REAL-0002","their-transaction-id":
                // "83eec33b512e41fc81f063ace6ba7403","account-number":
                // 150039717,"amount":101.00,"currency":"MWK","attribute_1":
                // 399700,"attribute_2":null,"attribute_3":null,"attribute_4":
                // "FDH Test Service","attribute_5":null,"attribute_6":null,
                // "created_at":"2026-07-19T05:28:15...","updated_at":
                // "2026-07-19T05:28:15..."}}} - attribute_1 matches the same
                // reference-number value seen in this account's LOOKUP.
                responseMapping: {
                    ...GATEWAY_SUCCESS_CHECK.responseMapping,
                    ourTransactionId: "response.transaction.our-transaction-id",
                    theirTransactionId: "response.transaction.their-transaction-id",
                    accountNumber: "response.transaction.account-number",
                    amount: "response.transaction.amount",
                    currency: "response.transaction.currency",
                    attribute1: "response.transaction.attribute_1",
                    attribute2: "response.transaction.attribute_2",
                    attribute3: "response.transaction.attribute_3",
                    attribute4: "response.transaction.attribute_4",
                    attribute5: "response.transaction.attribute_5",
                    attribute6: "response.transaction.attribute_6",
                    createdAt: "response.transaction.created_at",
                    updatedAt: "response.transaction.updated_at",
                },
            },
        ],
    },

    // ─── REGISTER_GENERAL ──────────────────────────────────────────────────
    // Uses /api/billers/ prefix (not /esb/api/).
    // invoiceNumber is the lookup key, aliased from accountNumber if absent.
    {
        billerSlug: "REGISTER_GENERAL",
        endpoints: [
            {
                name: "Get Invoice",
                endpointType: "LOOKUP",
                method: "GET",
                path: "/api/registrar-general-test/accounts/{invoiceNumber}",
                description: "Retrieve government invoice details by invoice number",
                contentType: null,
                bodyTemplate: null,
                queryParams: null,
                responseParserType: "XML_GENERIC",
                isActive: true,
                // Confirmed via a captured real success response (Postman
                // collection, invoice BEDPVE): {"response":{"status":"success",
                // "account":{"id":410438,"integration_id":26,"number":"BEDPVE",
                // "name":"John Doe ","description":"","attribute_1":"800.00",
                // "attribute_2":"MWK","attribute_3":"pending","attribute_4":
                // "FDH Test Service","attribute_5":"","attribute_6":"",
                // "created_at":"2024-07-04T09:03:49.000000Z","updated_at":
                // "2024-07-04T09:03:49.000000Z"}}} - same shared envelope/schema
                // as the other billers. attribute_1-4 here plausibly look like
                // amount/currency/status/service-description, but kept generic
                // since attribute_1's meaning differs per biller elsewhere
                // (e.g. null for LWB, a phone-like value for BWB) - not
                // confirmed as a stable semantic across billers.
                responseMapping: {
                    ...GATEWAY_SUCCESS_CHECK.responseMapping,
                    accountId: "response.account.id",
                    integrationId: "response.account.integration_id",
                    accountNumber: "response.account.number",
                    billerName: "response.account.name",
                    description: "response.account.description",
                    attribute1: "response.account.attribute_1",
                    attribute2: "response.account.attribute_2",
                    attribute3: "response.account.attribute_3",
                    attribute4: "response.account.attribute_4",
                    attribute5: "response.account.attribute_5",
                    attribute6: "response.account.attribute_6",
                    createdAt: "response.account.created_at",
                    updatedAt: "response.account.updated_at",
                },
            },
            {
                name: "Confirm Payment",
                endpointType: "PAYMENT",
                reserveAmount: true,
                method: "POST",
                path: "/api/registrar-general-test/transactions",
                description: "Post an XML payment to confirm a government service invoice",
                contentType: "application/xml",
                bodyTemplate: REGISTER_GENERAL_PAYMENT_BODY,
                queryParams: null,
                responseParserType: "XML_GENERIC",
                isActive: true,
                // Confirmed via a REAL live successful payment (invoice BEDPVE,
                // 101 MWK, 2026-07-19 - a genuine payment, not a mock):
                // {"response":{"status":"success","transaction":{
                // "our-transaction-id":"TEST-RG-REAL-0002","their-transaction-id":
                // "1523f16f341949cebc343a0bf9ea3b14","account-number":"BEDPVE",
                // "amount":101.00,"currency":"MWK","attribute_1":null,
                // "attribute_2":null,"attribute_3":"pending","attribute_4":
                // "FDH Test Service","attribute_5":null,"attribute_6":null,
                // "created_at":"2026-07-19T05:16:37...","updated_at":
                // "2026-07-19T05:16:37..."}}} - note the "transaction" object
                // uses HYPHENATED field names (our-transaction-id, not
                // our_transaction_id), unlike LOOKUP's "account" object.
                // attribute_3 came back "pending" even on a successful call -
                // this government payment system likely reconciles
                // asynchronously, so "success" here means accepted, not
                // necessarily fully settled on their end.
                responseMapping: {
                    ...GATEWAY_SUCCESS_CHECK.responseMapping,
                    ourTransactionId: "response.transaction.our-transaction-id",
                    theirTransactionId: "response.transaction.their-transaction-id",
                    accountNumber: "response.transaction.account-number",
                    amount: "response.transaction.amount",
                    currency: "response.transaction.currency",
                    attribute1: "response.transaction.attribute_1",
                    attribute2: "response.transaction.attribute_2",
                    attribute3: "response.transaction.attribute_3",
                    attribute4: "response.transaction.attribute_4",
                    attribute5: "response.transaction.attribute_5",
                    attribute6: "response.transaction.attribute_6",
                    createdAt: "response.transaction.created_at",
                    updatedAt: "response.transaction.updated_at",
                },
            },
        ],
    },

    // ─── TNM_AIRTIME / AIRTEL_AIRTIME ──────────────────────────────────────
    // Disabled: the suspense-account transfer for both billers fails in T24
    // with a generic "Runtime Error" (confirmed via live biller-endpoint-test
    // on 2026-07-18) - needs T24-side investigation. Biller records are also
    // commented out in prisma/seed/billers.ts.
    /*
    {
        billerSlug: "TNM_AIRTIME",
        endpoints: [
            {
                name: "Validate Number",
                endpointType: "VALIDATION",
                method: "GET",
                path: "/api/tnm-bundles/validation/{phoneNumber}",
                description: "Validate a TNM phone number and check bundle availability",
                contentType: null,
                bodyTemplate: null,
                queryParams: null,
                responseParserType: "JSON",
                isActive: true,
                // UNCONFIRMED: no captured example response for this specific
                // endpoint (only "Get Available Bundles" below is confirmed via
                // Postman). responseMapping deliberately omitted -
                // executeEndpoint() treats a missing __successPath as a loud
                // config error, not a guess. Fill in from a real response
                // before relying on this endpoint.
                responseMapping: null,
            },
            {
                name: "Get Available Bundles",
                endpointType: "OTHER", // Or define a BUNDLES type if needed
                method: "GET",
                path: "/api/tnm-bundles/bundles/{phoneNumber}",
                description: "List available TNM bundles for a phone number",
                contentType: null,
                bodyTemplate: null,
                queryParams: null,
                responseParserType: "JSON",
                isActive: true,
                // Confirmed via Postman "TNM Bundles/Get Bundle Details":
                // <InternetBundleLookupResult><BundleExists>true|false</BundleExists>...
                responseMapping: {
                    __successPath: "InternetBundleLookupResult.BundleExists",
                    __successValues: ["true"],
                    __errorMessagePath: "InternetBundleLookupResult.ResponseDescription",
                },
            },
            {
                name: "Purchase Airtime",
                endpointType: "PAYMENT",
                reserveAmount: true,
                method: "POST",
                path: "/api/tnm/topup/ERechargeOoredoo/ERSTopup",
                description: "SOAP recharge request — credentials embedded in body, timestamp computed at call time",
                contentType: "text/xml",
                bodyTemplate: TNM_PAYMENT_BODY,
                queryParams: null,
                responseParserType: "SOAP_TNM",
                isActive: true,
                // Confirmed from sandbox response: ResultCode=0, CommandStatus=OK, ResponseMsg=success text
                responseMapping: {
                    __successPath: "Envelope.Body.rechargeResponse.RechargeResponse.CommandStatus",
                    __successValues: ["OK"],
                    __errorMessagePath: "Envelope.Body.rechargeResponse.RechargeResponse.ResponseMsg",
                },
            },
        ],
    },

    {
        billerSlug: "AIRTEL_AIRTIME",
        endpoints: [
            {
                name: "Validate Number",
                endpointType: "VALIDATION",
                method: "GET",
                path: "/api/airtel/validation/{phoneNumber}",
                description: "Validate an Airtel number for topup eligibility",
                contentType: null,
                bodyTemplate: null,
                queryParams: null,
                responseParserType: "JSON",
                isActive: true,
                // Confirmed via Postman "Airtel Money Validation": same gateway
                // envelope as the water billers ({"response":{"status":...}}).
                ...GATEWAY_SUCCESS_CHECK,
            },
            {
                name: "Get Customer Info",
                endpointType: "LOOKUP",
                method: "GET",
                path: "/api/airtel/customers/{phoneNumber}",
                description: "Fetch Airtel customer details by phone number",
                contentType: null,
                bodyTemplate: null,
                queryParams: null,
                responseParserType: "JSON",
                isActive: true,
                ...GATEWAY_SUCCESS_CHECK,
            },
            {
                name: "Purchase Airtime",
                endpointType: "PAYMENT",
                reserveAmount: true,
                method: "POST",
                path: "/api/airtel/topup/pretups/C2SReceiver",
                description: "Airtel <COMMAND> topup — credentials and MSISDN/AMOUNT in URL query params, DATE computed at call time, Internal-Key header required",
                contentType: "application/xml",
                bodyTemplate: AIRTEL_PAYMENT_BODY,
                queryParams: AIRTEL_QUERY_PARAMS,
                responseParserType: "XML_AIRTEL",
                isActive: true,
                // Migrated from the previous hardcoded XML_AIRTEL special case in
                // biller-service.ts: <COMMAND><TXNSTATUS> !== "200"/"SUCCESS" meant
                // failure, message from <COMMAND><MESSAGE>.
                responseMapping: {
                    __successPath: "COMMAND.TXNSTATUS",
                    __successValues: ["200", "SUCCESS"],
                    __errorMessagePath: "COMMAND.MESSAGE",
                },
            },
        ],
    },
    */
];

export async function seedBillerEndpoints() {
    console.log("🌱 Seeding biller endpoints...");

    let created = 0;
    let updated = 0;
    let billerMissing = 0;

    for (const def of ENDPOINT_DEFINITIONS) {
        const biller = await prisma.biller.findUnique({ where: { slug: def.billerSlug } });

        if (!biller) {
            console.warn(`   ⚠️  Biller not found: ${def.billerSlug} — run seed:billers first`);
            billerMissing++;
            continue;
        }

        for (const ep of def.endpoints) {
            const existing = await prisma.billerEndpoint.findUnique({
                where: { billerId_endpointType: { billerId: biller.id, endpointType: ep.endpointType as any } },
            });

            // Merge into any existing responseMapping rather than overwriting it
            // wholesale, so re-running this seeder never destroys real per-field
            // mappings an admin has already configured via the UI. When ep has
            // no responseMapping of its own (the two deliberately-unconfirmed
            // TNM endpoints), leave whatever is already there untouched instead
            // of clobbering it with null.
            const existingMapping = (existing?.responseMapping as Record<string, any> | null) ?? null;
            const mergedResponseMapping = ep.responseMapping
                ? { ...(existingMapping ?? {}), ...ep.responseMapping }
                : existingMapping;

            if (existing) {
                await prisma.billerEndpoint.update({
                    where: { billerId_endpointType: { billerId: biller.id, endpointType: ep.endpointType as any } },
                    data: { ...ep, responseMapping: mergedResponseMapping } as any,
                });
                updated++;
            } else {
                await prisma.billerEndpoint.create({
                    data: { billerId: biller.id, ...ep, responseMapping: mergedResponseMapping } as any,
                });
                created++;
                console.log(`   ✅ [${def.billerSlug}] ${ep.method} ${ep.name} (${ep.endpointType})`);
            }
        }
    }

    if (updated > 0) console.log(`   🔄 ${updated} endpoints updated`);
    if (billerMissing > 0) console.log(`   ❌ ${billerMissing} billers not found — run seed:billers first`);
    console.log(`   ✅ ${created} endpoints created`);
}

async function main() {
    try {
        await seedBillerEndpoints();
    } finally {
        await prisma.$disconnect();
    }
}

if (require.main === module) {
  main().catch((e) => {
    console.error("❌ Biller endpoint seeder failed:", e);
    process.exit(1);
  });
}

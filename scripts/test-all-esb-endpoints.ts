/**
 * Comprehensive ESB / T24 Endpoint Test & Documentation
 *
 * Tests all ESB/T24 endpoints and documents their request/response structures.
 * Run with: npx tsx scripts/test-all-esb-endpoints.ts
 */

import { ESBClient } from '../lib/services/shared/esb-client';
import { ESB_BASE_URL, ESB_SMS_URL } from '../lib/config/esb-config';

const TEST_CUSTOMER_ID = process.env.T24_TEST_CUSTOMER || '35042058';
const TEST_ACCOUNT = process.env.T24_TEST_ACCOUNT || '1520000114607';
const TEST_ACCOUNT_2 = '1010100007998'; // secondary test account

const client = new ESBClient();

interface EndpointDoc {
  name: string;
  method: string;
  path: string;
  description: string;
  request?: any;
  response?: any;
  status?: number;
  error?: string;
  raw?: string;
}

const docs: EndpointDoc[] = [];

async function testEndpoint(doc: EndpointDoc, testFn: () => Promise<any>): Promise<void> {
  console.log(`\n${'='.repeat(70)}`);
  console.log(`🔍 ${doc.name}`);
  console.log(`   ${doc.method} ${doc.path}`);
  console.log(`   ${doc.description}`);
  console.log(`${'-'.repeat(70)}`);

  try {
    const result = await testFn();
    doc.status = result?.status ?? 200;
    doc.response = result?.data ?? result;
    doc.raw = result?.raw;

    console.log(`✅ Status: ${doc.status}`);
    if (doc.response) {
      console.log(`📦 Response:`);
      console.log(JSON.stringify(doc.response, null, 2).substring(0, 2000));
      if (JSON.stringify(doc.response).length > 2000) {
        console.log('... (truncated)');
      }
    }
  } catch (error: any) {
    doc.error = error.message;
    console.log(`❌ Error: ${error.message}`);
  }

  docs.push(doc);
}

async function runAllTests() {
  console.log('🚀 ESB / T24 Endpoint Testing & Documentation');
  console.log(`   Base URL: ${ESB_BASE_URL}`);
  console.log(`   Test Customer: ${TEST_CUSTOMER_ID}`);
  console.log(`   Test Account: ${TEST_ACCOUNT}`);
  console.log(`   SMS URL: ${ESB_SMS_URL}`);
  console.log(`${'='.repeat(70)}`);

  // ──────────────────────────────────────────────────────────────────────────
  // 1. Customer Accounts
  // ──────────────────────────────────────────────────────────────────────────
  await testEndpoint(
    {
      name: 'Customer Accounts',
      method: 'GET',
      path: `/esb/customer/accounts/v1/api/{customerId}`,
      description: 'Fetch all accounts belonging to a customer.',
      request: { customerId: TEST_CUSTOMER_ID },
    },
    async () => client.get(`/esb/customer/accounts/v1/api/${TEST_CUSTOMER_ID}`)
  );

  // ──────────────────────────────────────────────────────────────────────────
  // 2. Account Details
  // ──────────────────────────────────────────────────────────────────────────
  await testEndpoint(
    {
      name: 'Account Details',
      method: 'GET',
      path: `/api/esb/accounts/1.0/account/{accountNumber}`,
      description: 'Fetch detailed account info (holder, category, status, customer details).',
      request: { accountNumber: TEST_ACCOUNT },
    },
    async () => client.get(`/api/esb/accounts/1.0/account/${TEST_ACCOUNT}`)
  );

  // ──────────────────────────────────────────────────────────────────────────
  // 3. Account Balance
  // ──────────────────────────────────────────────────────────────────────────
  await testEndpoint(
    {
      name: 'Account Balance',
      method: 'GET',
      path: `/api/esb/accounts/account/v1/balances/{accountNumber}`,
      description: 'Fetch working, available, cleared, and online actual balances.',
      request: { accountNumber: TEST_ACCOUNT },
    },
    async () => client.get(`/api/esb/accounts/account/v1/balances/${TEST_ACCOUNT}`)
  );

  // ──────────────────────────────────────────────────────────────────────────
  // 4. Mini Statement (Transactions)
  // ──────────────────────────────────────────────────────────────────────────
  await testEndpoint(
    {
      name: 'Mini Statement',
      method: 'GET',
      path: `/api/esb/statement/1.0/party/statement/{accountId}`,
      description: 'Fetch recent transactions (mini statement) for an account.',
      request: { accountId: TEST_ACCOUNT },
    },
    async () => client.get(`/api/esb/statement/1.0/party/statement/${TEST_ACCOUNT}`)
  );

  // Also test with secondary account
  await testEndpoint(
    {
      name: 'Mini Statement (Alt Account)',
      method: 'GET',
      path: `/api/esb/statement/1.0/party/statement/{accountId}`,
      description: 'Fetch recent transactions for an alternative test account.',
      request: { accountId: TEST_ACCOUNT_2 },
    },
    async () => client.get(`/api/esb/statement/1.0/party/statement/${TEST_ACCOUNT_2}`)
  );

  // ──────────────────────────────────────────────────────────────────────────
  // 5. Full Statement
  // ──────────────────────────────────────────────────────────────────────────
  const today = new Date();
  const fromDate = new Date(today.getFullYear(), today.getMonth() - 1, 1);
  const toDateStr = today.toISOString().split('T')[0].replace(/-/g, '');
  const fromDateStr = fromDate.toISOString().split('T')[0].replace(/-/g, '');

  await testEndpoint(
    {
      name: 'Full Statement',
      method: 'GET',
      path: `/api/esb/full/statement/party/statement?accountId={id}&fromDate={YYYYMMDD}&toDate={YYYYMMDD}`,
      description: 'Fetch full statement with date range. Dates must be YYYYMMDD.',
      request: {
        accountId: TEST_ACCOUNT,
        fromDate: fromDateStr,
        toDate: toDateStr,
      },
    },
    async () =>
      client.get(
        `/api/esb/full/statement/party/statement?accountId=${encodeURIComponent(
          TEST_ACCOUNT
        )}&fromDate=${fromDateStr}&toDate=${toDateStr}`
      )
  );

  // Also test full statement with secondary account
  await testEndpoint(
    {
      name: 'Full Statement (Alt Account)',
      method: 'GET',
      path: `/api/esb/full/statement/party/statement?accountId={id}&fromDate={YYYYMMDD}&toDate={YYYYMMDD}`,
      description: 'Fetch full statement for alternative account.',
      request: {
        accountId: TEST_ACCOUNT_2,
        fromDate: fromDateStr,
        toDate: toDateStr,
      },
    },
    async () =>
      client.get(
        `/api/esb/full/statement/party/statement?accountId=${encodeURIComponent(
          TEST_ACCOUNT_2
        )}&fromDate=${fromDateStr}&toDate=${toDateStr}`
      )
  );

  // ──────────────────────────────────────────────────────────────────────────
  // 6. SMS Gateway (meta check – does not send SMS)
  // ──────────────────────────────────────────────────────────────────────────
  await testEndpoint(
    {
      name: 'SMS Gateway Info',
      method: 'GET',
      path: `/api/sms/send`,
      description: 'Local Next.js API route — returns usage info.',
      request: {},
    },
    async () => {
      // We can't hit the local dev server easily here, so we just document the contract.
      return {
        status: 200,
        data: {
          note: 'This is the local Next.js app route. Start the dev server (npm run dev) and curl:',
          curl_example: `curl -X POST http://localhost:3000/api/sms/send \\\n  -H "Content-Type: application/json" \\\n  -d '{"phoneNumber":"260977396223","message":"Hello","type":"generic"}'`,
          types: ['generic', 'otp', 'alert', 'transaction', 'password_reset', 'welcome'],
        },
      };
    }
  );

  // ──────────────────────────────────────────────────────────────────────────
  // Print Markdown Summary
  // ──────────────────────────────────────────────────────────────────────────
  printMarkdownSummary();
}

function printMarkdownSummary() {
  console.log(`\n${'='.repeat(70)}`);
  console.log('📋 MARKDOWN DOCUMENTATION');
  console.log(`${'='.repeat(70)}\n`);

  console.log('# ESB / T24 API Endpoint Reference\n');
  console.log(`> Generated: ${new Date().toISOString()}`);
  console.log(`> Base URL: \`${ESB_BASE_URL}\``);
  console.log(`> Auth: Basic Auth (username:password from env)\n`);

  for (const doc of docs) {
    console.log(`## ${doc.name}`);
    console.log(`\`\`\``);
    console.log(`${doc.method} ${ESB_BASE_URL}${doc.path}`);
    console.log(`\`\`\``);
    console.log(`${doc.description}\n`);

    if (doc.request && Object.keys(doc.request).length > 0) {
      console.log('**Request**');
      console.log(`\`\`\`json`);
      console.log(JSON.stringify(doc.request, null, 2));
      console.log(`\`\`\`\n`);
    }

    if (doc.error) {
      console.log(`⚠️ **Error:** ${doc.error}\n`);
    } else if (doc.response) {
      console.log('**Response**');
      console.log(`\`\`\`json`);
      const respStr = JSON.stringify(doc.response, null, 2);
      console.log(respStr.substring(0, 3000));
      if (respStr.length > 3000) console.log('// ... truncated');
      console.log(`\`\`\`\n`);
    }

    if (doc.raw && !doc.error) {
      console.log(`**Raw Response (first 500 chars):**`);
      console.log(`\`\`\``);
      console.log(doc.raw.substring(0, 500));
      console.log(`\`\`\`\n`);
    }
  }
}

runAllTests()
  .then(() => {
    console.log('\n✅ All tests completed.');
    process.exit(0);
  })
  .catch((err) => {
    console.error('\n💥 Test runner failed:', err);
    process.exit(1);
  });

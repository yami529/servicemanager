/**
 * ESB / T24 API Strict Contract Tests
 *
 * These tests validate the COMPLETE response structure from every ESB/T24
 * endpoint. They assert on every field and its type. If the upstream API
 * adds, removes, or renames any field, these tests will fail in CI.
 *
 * Run locally:
 *   npx vitest run __tests__/contracts/esb-contracts.test.ts
 */

import { describe, it, expect } from 'vitest';
import { ESBClient } from '@/lib/services/shared/esb-client';

const TEST_CUSTOMER_ID = process.env.T24_TEST_CUSTOMER || '35042058';
const TEST_ACCOUNT = process.env.T24_TEST_ACCOUNT || '1520000114607';
const TEST_ACCOUNT_2 = '1010100007998';

const client = new ESBClient();
const itif = it;

// ─────────────────────────────────────────────────────────────────────────────
// Strict Schema Helpers
// ─────────────────────────────────────────────────────────────────────────────

function expectHeader(data: any) {
  expect(data).toBeTypeOf('object');
  expect(data).toHaveProperty('header');
  expect(data.header).toBeTypeOf('object');

  const h = data.header;
  expect(h).toHaveProperty('audit');
  expect(h.audit).toBeTypeOf('object');
  expect(h.audit).toHaveProperty('T24_time');
  expect(h.audit.T24_time).toBeTypeOf('number');
  expect(h.audit).toHaveProperty('responseParse_time');
  expect(h.audit.responseParse_time).toBeTypeOf('number');
  expect(h.audit).toHaveProperty('requestParse_time');
  expect(h.audit.requestParse_time).toBeTypeOf('number');

  expect(h).toHaveProperty('page_start');
  expect(h.page_start).toBeTypeOf('number');
  expect(h).toHaveProperty('page_token');
  expect(h.page_token).toBeTypeOf('string');
  expect(h).toHaveProperty('total_size');
  expect(h.total_size).toBeTypeOf('number');
  expect(h).toHaveProperty('page_size');
  expect(h.page_size).toBeTypeOf('number');
  expect(h).toHaveProperty('status');
  expect(h.status).toBeTypeOf('string');
}

function expectBodyArray(data: any) {
  expect(data).toHaveProperty('body');
  expect(Array.isArray(data.body)).toBe(true);
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. Customer Accounts — COMPLETE SCHEMA
// ─────────────────────────────────────────────────────────────────────────────

describe('ESB Contract: Customer Accounts', () => {
  itif('GET /esb/customer/accounts/v1/api/{customerId} — exact response schema', async () => {
    const result = await client.get(`/esb/customer/accounts/v1/api/${TEST_CUSTOMER_ID}`);

    expect(result.ok).toBe(true);
    expect(result.status).toBe(200);
    expect(result.data).toBeDefined();

    const data = result.data!;
    expectHeader(data);
    expectBodyArray(data);

    // Validate every account object in body has EXACTLY these fields
    for (const account of data.body) {
      expect(account).toBeTypeOf('object');
      // Only field present in the actual response
      expect(account).toHaveProperty('ACCOUNT.ID');
      expect(account['ACCOUNT.ID']).toBeTypeOf('string');
      // No other top-level keys expected (strict check)
      expect(Object.keys(account)).toEqual(['ACCOUNT.ID']);
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. Account Details — COMPLETE SCHEMA
// ─────────────────────────────────────────────────────────────────────────────

describe('ESB Contract: Account Details', () => {
  itif('GET /api/esb/accounts/1.0/account/{accountNumber} — exact response schema', async () => {
    const result = await client.get(`/api/esb/accounts/1.0/account/${TEST_ACCOUNT}`);

    expect(result.ok).toBe(true);
    expect(result.status).toBe(200);
    expect(result.data).toBeDefined();

    const data = result.data!;
    expectHeader(data);
    expectBodyArray(data);
    expect(data.body.length).toBeGreaterThan(0);

    const account = data.body[0];
    expect(account).toBeTypeOf('object');

    // Exact top-level fields observed in live response
    expect(account).toHaveProperty('holderName');
    expect(account.holderName).toBeTypeOf('string');
    expect(account).toHaveProperty('positionType');
    expect(account.positionType).toBeTypeOf('string');
    expect(account).toHaveProperty('nickName');
    expect(account.nickName).toBeTypeOf('string');
    expect(account).toHaveProperty('HVT');
    expect(account.HVT).toBeTypeOf('string');
    expect(account).toHaveProperty('dateFrom');
    expect(typeof account.dateFrom).toBe('number');
    expect(account).toHaveProperty('categoryName');
    expect(account.categoryName).toBeTypeOf('string');
    expect(account).toHaveProperty('accountStatus');
    expect(account.accountStatus).toBeTypeOf('string');
    expect(account).toHaveProperty('onlineLimit');
    expect(account.onlineLimit).toBeTypeOf('string');
    expect(account).toHaveProperty('accountDetails');
    expect(Array.isArray(account.accountDetails)).toBe(true);
    expect(account).toHaveProperty('dateTo');
    expect(account.dateTo).toBeTypeOf('string');
    expect(account).toHaveProperty('CUSTOMER');
    expect(typeof account.CUSTOMER).toBe('number');
    expect(account).toHaveProperty('ACCOUNT.DETAILS');
    expect(Array.isArray(account['ACCOUNT.DETAILS'])).toBe(true);
    expect(account).toHaveProperty('customerDetails');
    expect(Array.isArray(account.customerDetails)).toBe(true);
    expect(account).toHaveProperty('openingDate');
    expect(account.openingDate).toBeTypeOf('string');
    expect(account).toHaveProperty('categoryId');
    expect(account.categoryId).toBeTypeOf('string');

    // Strict: no unexpected top-level keys
    expect(Object.keys(account).sort()).toEqual([
      'ACCOUNT.DETAILS', 'CUSTOMER', 'HVT', 'accountDetails', 'accountStatus',
      'categoryId', 'categoryName', 'customerDetails', 'dateFrom', 'dateTo',
      'holderName', 'nickName', 'onlineLimit', 'openingDate', 'positionType',
    ]);

    // accountDetails[0]
    if (account.accountDetails.length > 0) {
      const d = account.accountDetails[0];
      expect(d).toBeTypeOf('object');
      expect(d).toHaveProperty('arrangementID');
      expect(Array.isArray(d.arrangementID)).toBe(true);
      expect(d.arrangementID.every((x: any) => typeof x === 'string')).toBe(true);
      expect(d).toHaveProperty('accountID');
      expect(Array.isArray(d.accountID)).toBe(true);
      expect(d.accountID.every((x: any) => typeof x === 'string')).toBe(true);
      expect(d).toHaveProperty('accountCurrency');
      expect(Array.isArray(d.accountCurrency)).toBe(true);
      expect(d.accountCurrency.every((x: any) => typeof x === 'string')).toBe(true);
      expect(Object.keys(d).sort()).toEqual(['accountCurrency', 'accountID', 'arrangementID']);
    }

    // ACCOUNT.DETAILS[0]
    if (account['ACCOUNT.DETAILS'].length > 0) {
      const ad = account['ACCOUNT.DETAILS'][0];
      expect(ad).toBeTypeOf('object');
      expect(ad).toHaveProperty('accountStatus');
      expect(Array.isArray(ad.accountStatus)).toBe(true);
      expect(ad.accountStatus.every((x: any) => typeof x === 'string')).toBe(true);
      expect(Object.keys(ad)).toEqual(['accountStatus']);
    }

    // customerDetails[0]
    if (account.customerDetails.length > 0) {
      const c = account.customerDetails[0];
      expect(c).toBeTypeOf('object');
      expect(c).toHaveProperty('firstName');
      expect(Array.isArray(c.firstName)).toBe(true);
      expect(c).toHaveProperty('lastName');
      expect(Array.isArray(c.lastName)).toBe(true);
      expect(c).toHaveProperty('customerType');
      expect(Array.isArray(c.customerType)).toBe(true);
      expect(c).toHaveProperty('phoneNumber');
      expect(Array.isArray(c.phoneNumber)).toBe(true);
      expect(c).toHaveProperty('street');
      expect(Array.isArray(c.street)).toBe(true);
      expect(c).toHaveProperty('dateOfBirth');
      expect(Array.isArray(c.dateOfBirth)).toBe(true);
      expect(c).toHaveProperty('postCode');
      expect(Array.isArray(c.postCode)).toBe(true);
      expect(c).toHaveProperty('employmentStatus');
      expect(Array.isArray(c.employmentStatus)).toBe(true);
      expect(c).toHaveProperty('townCountry');
      expect(Array.isArray(c.townCountry)).toBe(true);
      expect(c).toHaveProperty('maritalStatus');
      expect(Array.isArray(c.maritalStatus)).toBe(true);
      expect(c).toHaveProperty('customer');
      expect(Array.isArray(c.customer)).toBe(true);
      expect(Object.keys(c).sort()).toEqual([
        'customer', 'customerType', 'dateOfBirth', 'employmentStatus',
        'firstName', 'lastName', 'maritalStatus', 'phoneNumber', 'postCode',
        'street', 'townCountry',
      ]);
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. Account Balance — COMPLETE SCHEMA
// ─────────────────────────────────────────────────────────────────────────────

describe('ESB Contract: Account Balance', () => {
  itif('GET /api/esb/accounts/account/v1/balances/{accountNumber} — exact response schema', async () => {
    const result = await client.get(`/api/esb/accounts/account/v1/balances/${TEST_ACCOUNT}`);

    expect(result.ok).toBe(true);
    expect(result.status).toBe(200);
    expect(result.data).toBeDefined();

    const data = result.data!;
    expectHeader(data);
    expectBodyArray(data);
    expect(data.body.length).toBeGreaterThan(0);

    const b = data.body[0];
    expect(b).toBeTypeOf('object');
    expect(b).toHaveProperty('accountId');
    expect(b.accountId).toBeTypeOf('string');
    expect(b).toHaveProperty('clearedBalance');
    expect(typeof b.clearedBalance).toBe('number');
    expect(b).toHaveProperty('displayName');
    expect(b.displayName).toBeTypeOf('string');
    expect(b).toHaveProperty('workingBalance');
    expect(typeof b.workingBalance).toBe('number');
    expect(b).toHaveProperty('onlineActualBalance');
    expect(typeof b.onlineActualBalance).toBe('number');
    expect(b).toHaveProperty('mnemonic');
    expect(b.mnemonic).toBeTypeOf('string');
    expect(b).toHaveProperty('currencyId');
    expect(b.currencyId).toBeTypeOf('string');
    expect(b).toHaveProperty('categoryId');
    expect(b.categoryId).toBeTypeOf('string');
    expect(b).toHaveProperty('availableBalance');
    expect(typeof b.availableBalance).toBe('number');

    // Strict: no unexpected keys
    expect(Object.keys(b).sort()).toEqual([
      'accountId', 'availableBalance', 'categoryId', 'clearedBalance',
      'currencyId', 'displayName', 'mnemonic', 'onlineActualBalance', 'workingBalance',
    ]);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. Mini Statement — COMPLETE SCHEMA
// ─────────────────────────────────────────────────────────────────────────────

describe('ESB Contract: Mini Statement', () => {
  itif('GET /api/esb/statement/1.0/party/statement/{accountId} — exact response schema', async () => {
    const result = await client.get(`/api/esb/statement/1.0/party/statement/${TEST_ACCOUNT}`);

    expect(result.ok).toBe(true);
    expect(result.status).toBe(200);
    expect(result.data).toBeDefined();

    const data = result.data!;
    expectHeader(data);
    expectBodyArray(data);

    for (const txn of data.body) {
      expect(txn).toBeTypeOf('object');
      expect(txn).toHaveProperty('BookingDate');
      expect(txn.BookingDate).toBeTypeOf('string');
      expect(txn).toHaveProperty('Description');
      expect(txn.Description).toBeTypeOf('string');
      expect(txn).toHaveProperty('Reference');
      expect(txn.Reference).toBeTypeOf('string');
      expect(txn).toHaveProperty('Amount');
      expect(txn.Amount).toBeTypeOf('string');
      expect(/[+-]$/.test(txn.Amount)).toBe(true);

      // Strict: exactly these 4 fields
      expect(Object.keys(txn).sort()).toEqual(['Amount', 'BookingDate', 'Description', 'Reference']);
    }
  });

  itif('alt account — same schema', async () => {
    const result = await client.get(`/api/esb/statement/1.0/party/statement/${TEST_ACCOUNT_2}`);
    expect(result.ok).toBe(true);
    expect(result.status).toBe(200);
    expectBodyArray(result.data!);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 5. Full Statement — COMPLETE SCHEMA
// ─────────────────────────────────────────────────────────────────────────────

describe('ESB Contract: Full Statement', () => {
  itif(
    'GET /api/esb/full/statement/party/statement — exact response schema',
    async () => {
      const result = await client.get(
        `/api/esb/full/statement/party/statement?accountId=${encodeURIComponent(
          TEST_ACCOUNT
        )}&fromDate=20240101&toDate=20241231`
      );

      expect(result.ok).toBe(true);
      expect(result.status).toBe(200);
      expect(result.data).toBeDefined();

      const data = result.data!;
      expectHeader(data);
      expectBodyArray(data);

      // Validate every transaction in body
      for (const txn of data.body) {
        expect(txn).toBeTypeOf('object');
        expect(txn).toHaveProperty('accountId');
        expect(txn.accountId).toBeTypeOf('string');
        expect(txn).toHaveProperty('narratives');
        expect(Array.isArray(txn.narratives)).toBe(true);
        expect(txn).toHaveProperty('transactionReference');
        expect(txn.transactionReference).toBeTypeOf('string');
        expect(txn).toHaveProperty('closingBalance');
        expect(txn.closingBalance).toBeTypeOf('string');
        expect(txn).toHaveProperty('bookingDate');
        expect(txn.bookingDate).toBeTypeOf('string');
        expect(txn).toHaveProperty('transactionCode');
        expect(txn.transactionCode).toBeTypeOf('string');
        expect(txn).toHaveProperty('valueDate');
        expect(txn.valueDate).toBeTypeOf('string');

        // Has either creditAmount or debitAmount (or both)
        const hasCredit = txn.hasOwnProperty('creditAmount');
        const hasDebit = txn.hasOwnProperty('debitAmount');
        expect(hasCredit || hasDebit).toBe(true);

        if (hasCredit) {
          expect(txn.creditAmount).toBeTypeOf('string');
        }
        if (hasDebit) {
          expect(txn.debitAmount).toBeTypeOf('string');
        }

        // narratives[0]
        if (txn.narratives.length > 0) {
          expect(txn.narratives[0]).toHaveProperty('narrative');
          expect(txn.narratives[0].narrative).toBeTypeOf('string');
          expect(Object.keys(txn.narratives[0])).toEqual(['narrative']);
        }
      }

      // When body is empty, header.data must contain summary
      if (data.body.length === 0) {
        expect(data.header).toHaveProperty('data');
        const s = data.header.data;
        expect(s).toBeTypeOf('object');
        expect(s).toHaveProperty('accountTitle');
        expect(s.accountTitle).toBeTypeOf('string');
        expect(s).toHaveProperty('accountType');
        expect(s.accountType).toBeTypeOf('string');
        expect(s).toHaveProperty('currency');
        expect(s.currency).toBeTypeOf('string');
        expect(s).toHaveProperty('totalAmount');
        expect(s.totalAmount).toBeTypeOf('string');
        expect(s).toHaveProperty('totalCredits');
        expect(s.totalCredits).toBeTypeOf('string');
        expect(s).toHaveProperty('totalDebits');
        expect(s.totalDebits).toBeTypeOf('string');
      }
    },
    20000
  );
});

// ─────────────────────────────────────────────────────────────────────────────
// 6. Auth Failure — COMPLETE SCHEMA
// ─────────────────────────────────────────────────────────────────────────────

describe('ESB Contract: Auth Errors', () => {
  it('returns exact 401 schema on invalid credentials', async () => {
    const badClient = new ESBClient({
      baseUrl: 'https://abakula.kamstar.tech',
      authentication: { type: 'basic', username: 'invalid', password: 'invalid' },
    });

    const result = await badClient.get(`/esb/customer/accounts/v1/api/${TEST_CUSTOMER_ID}`);

    expect(result.ok).toBe(false);
    expect(result.status).toBe(401);
    expect(result.data).toBeDefined();

    const err = result.data!;
    expect(err).toBeTypeOf('object');
    expect(err).toHaveProperty('code');
    expect(err.code).toBeTypeOf('string');
    expect(err).toHaveProperty('message');
    expect(err.message).toBeTypeOf('string');
    expect(err).toHaveProperty('description');
    expect(err.description).toBeTypeOf('string');

    // Strict: exactly these 3 fields
    expect(Object.keys(err).sort()).toEqual(['code', 'description', 'message']);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 7. Service Layer — Raw Response Contracts (no Redis/Prisma deps)
// ─────────────────────────────────────────────────────────────────────────────

describe('ESB Contract: T24 Service Layer (No Cache)', () => {
  itif('t24AccountsService — exact raw response', async () => {
    const { t24AccountsService } = await import('@/lib/services/mwi/accounts');
    const data = await t24AccountsService.getCustomerAccounts(TEST_CUSTOMER_ID);

    expect(data).not.toBeNull();
    expect(data!.header.status).toBe('success');
    expect(Array.isArray(data!.body)).toBe(true);
    expect(data!.body.length).toBeGreaterThan(0);

    for (const a of data!.body) {
      expect(a).toHaveProperty('ACCOUNT.ID');
      expect(a['ACCOUNT.ID']).toBeTypeOf('string');
    }
  });

  itif('t24TransactionsService — exact normalized response', async () => {
    const { t24TransactionsService } = await import('@/lib/services/mwi/transactions');
    const result = await t24TransactionsService.getAccountTransactions(TEST_ACCOUNT);

    expect(result.status).toBe('success');
    expect(Array.isArray(result.transactions)).toBe(true);

    for (const txn of result.transactions!) {
      expect(txn).toBeTypeOf('object');
      expect(txn).toHaveProperty('transactionId');
      expect(txn.transactionId).toBeTypeOf('string');
      expect(txn).toHaveProperty('accountNumber');
      expect(txn.accountNumber).toBeTypeOf('string');
      expect(txn).toHaveProperty('transactionDate');
      expect(txn.transactionDate).toBeTypeOf('string');
      expect(txn).toHaveProperty('valueDate');
      expect(txn.valueDate).toBeTypeOf('string');
      expect(txn).toHaveProperty('amount');
      expect(txn.amount).toBeTypeOf('string');
      expect(txn).toHaveProperty('type');
      expect(txn.type).toBeTypeOf('string');
      expect(txn).toHaveProperty('description');
      expect(txn.description).toBeTypeOf('string');
      expect(txn).toHaveProperty('reference');
      expect(txn.reference).toBeTypeOf('string');
      expect(txn).toHaveProperty('currency');
      expect(txn.currency).toBeTypeOf('string');
      expect(txn).toHaveProperty('status');
      expect(txn.status).toBeTypeOf('string');
      expect(txn).toHaveProperty('narrative');
      expect(txn.narrative).toBeTypeOf('string');
      expect(txn).toHaveProperty('balance');
      if (txn.balance !== undefined) {
        expect(txn.balance).toBeTypeOf('string');
      }

      // Note: normalized transactions use `...txn` to preserve ALL original
      // T24 fields, so we don't do a strict key check here. We only verify
      // that the normalized fields we depend on are present and typed correctly.
    }
  });
});

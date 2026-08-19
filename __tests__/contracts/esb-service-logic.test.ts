/**
 * ESB / T24 Service Logic Unit Tests
 *
 * Tests the business logic we added (status checks, account validation,
 * slow query warnings, new formatted fields) using mocked ESB responses.
 * These run fast and don't need real T24 credentials.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ─────────────────────────────────────────────────────────────────────────────
// Mocks — use prototype spy instead of constructor mock (avoids hoisting issues)
// ─────────────────────────────────────────────────────────────────────────────

import { ESBClient } from '@/lib/services/shared/esb-client';

const mockGet = vi.fn();
const mockPost = vi.fn();

// Spy on the prototype methods before importing services
vi.spyOn(ESBClient.prototype, 'get').mockImplementation((...args: any[]) => mockGet(...args));
vi.spyOn(ESBClient.prototype, 'post').mockImplementation((...args: any[]) => mockPost(...args));

// Mock Redis to avoid connection attempts
vi.mock('@/lib/db/redis', () => ({
  redis: {
    get: vi.fn().mockResolvedValue(null),
    set: vi.fn().mockResolvedValue('OK'),
    del: vi.fn().mockResolvedValue(1),
  },
}));

// Mock Prisma
vi.mock('@/lib/db/prisma', () => ({
  prisma: {
    mobileUserAccount: {
      findFirst: vi.fn().mockResolvedValue(null),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    mobileUser: {
      findUnique: vi.fn().mockResolvedValue(null),
    },
  },
}));

// Now import the services (after mocks are set up)
import { T24AccountsService } from '@/lib/services/mwi/accounts';
import { T24BalanceService } from '@/lib/services/mwi/balance';
import { T24AccountDetailsService } from '@/lib/services/mwi/account-details';
import { T24TransactionsService } from '@/lib/services/mwi/transactions';
import { T24StatementService } from '@/lib/services/mwi/statement';

const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

beforeEach(() => {
  vi.clearAllMocks();
});

// ─────────────────────────────────────────────────────────────────────────────
// 1. T24AccountsService — status check & slow query warning
// ─────────────────────────────────────────────────────────────────────────────

describe('T24AccountsService Logic', () => {
  it('returns null when header.status is not "success"', async () => {
    mockGet.mockResolvedValue({
      ok: true,
      status: 200,
      data: {
        header: { status: 'failed', audit: {}, page_start: 0, page_token: '', total_size: 0, page_size: 99 },
        body: [],
      },
    });

    const service = new T24AccountsService();
    const result = await service.getCustomerAccounts('35042058');
    expect(result).toBeNull();
    expect(consoleErrorSpy).toHaveBeenCalledWith(expect.stringContaining('non-success status: failed'));
  });

  it('logs warning when T24_time > 2000ms', async () => {
    mockGet.mockResolvedValue({
      ok: true,
      status: 200,
      data: {
        header: {
          status: 'success',
          audit: { T24_time: 3500, responseParse_time: 10, requestParse_time: 5 },
          page_start: 1,
          page_token: '',
          total_size: 2,
          page_size: 99,
        },
        body: [{ 'ACCOUNT.ID': '1010100011599' }],
      },
    });

    const service = new T24AccountsService();
    const result = await service.getCustomerAccounts('35042058');
    expect(result).not.toBeNull();
    expect(consoleWarnSpy).toHaveBeenCalledWith(expect.stringContaining('Slow T24 query'));
    expect(consoleWarnSpy).toHaveBeenCalledWith(expect.stringContaining('3500ms'));
  });

  it('does not log warning when T24_time is normal', async () => {
    mockGet.mockResolvedValue({
      ok: true,
      status: 200,
      data: {
        header: {
          status: 'success',
          audit: { T24_time: 500, responseParse_time: 3, requestParse_time: 5 },
          page_start: 1,
          page_token: '',
          total_size: 2,
          page_size: 99,
        },
        body: [{ 'ACCOUNT.ID': '1010100011599' }],
      },
    });

    const service = new T24AccountsService();
    await service.getCustomerAccounts('35042058');
    expect(consoleWarnSpy).not.toHaveBeenCalled();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. T24BalanceService — status check, account mismatch, slow query
// ─────────────────────────────────────────────────────────────────────────────

describe('T24BalanceService Logic', () => {
  it('returns null when header.status is not "success"', async () => {
    mockGet.mockResolvedValue({
      ok: true,
      status: 200,
      data: {
        header: { status: 'error', audit: {}, page_start: 0, page_token: '', total_size: 0, page_size: 99 },
        body: [{ workingBalance: '100' }],
      },
    });

    const service = new T24BalanceService();
    const result = await service.getAccountBalance('1520000114607');
    expect(result).toBeNull();
    expect(consoleErrorSpy).toHaveBeenCalledWith(expect.stringContaining('non-success status: error'));
  });

  it('returns null when accountId in response does not match requested account', async () => {
    mockGet.mockResolvedValue({
      ok: true,
      status: 200,
      data: {
        header: {
          status: 'success',
          audit: { T24_time: 100, responseParse_time: 3, requestParse_time: 5 },
          page_start: 1, page_token: '', total_size: 1, page_size: 99,
        },
        body: [{
          accountId: 'WRONG_ACCOUNT',
          clearedBalance: 50000,
          displayName: 'Test',
          workingBalance: 48000,
          onlineActualBalance: 50000,
          mnemonic: 'A1',
          currencyId: 'MWK',
          categoryId: 'Savings',
          availableBalance: 48000,
        }],
      },
    });

    const service = new T24BalanceService();
    const result = await service.getAccountBalance('1520000114607');
    expect(result).toBeNull();
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      expect.stringContaining('account mismatch')
    );
  });

  it('logs warning when T24_time > 2000ms', async () => {
    mockGet.mockResolvedValue({
      ok: true,
      status: 200,
      data: {
        header: {
          status: 'success',
          audit: { T24_time: 3000, responseParse_time: 3, requestParse_time: 5 },
          page_start: 1, page_token: '', total_size: 1, page_size: 99,
        },
        body: [{
          accountId: '1520000114607',
          clearedBalance: 50000,
          displayName: 'Test',
          workingBalance: 48000,
          onlineActualBalance: 50000,
          mnemonic: 'A1',
          currencyId: 'MWK',
          categoryId: 'Savings',
          availableBalance: 48000,
        }],
      },
    });

    const service = new T24BalanceService();
    await service.getAccountBalance('1520000114607');
    expect(consoleWarnSpy).toHaveBeenCalledWith(expect.stringContaining('Slow T24 balance query'));
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. T24AccountDetailsService — new formatted fields
// ─────────────────────────────────────────────────────────────────────────────

describe('T24AccountDetailsService Logic', () => {
  it('returns new fields: positionType, HVT, dateFrom, dateTo, customerType', async () => {
    mockGet.mockResolvedValue({
      ok: true,
      status: 200,
      data: {
        header: {
          status: 'success',
          audit: { T24_time: 100, responseParse_time: 3, requestParse_time: 5 },
          page_start: 1, page_token: '', total_size: 1, page_size: 99,
        },
        body: [{
          holderName: 'BISWICK MIRANZI',
          positionType: 'TR',
          nickName: 'NOLIMIT',
          HVT: 'NO',
          dateFrom: 20240813,
          categoryName: 'Savings Account - Ordinary',
          accountStatus: 'Active',
          onlineLimit: 'NOLIMIT',
          accountDetails: [{ arrangementID: ['511398.45'], accountID: ['1520000114607'], accountCurrency: ['MWK'] }],
          dateTo: '20240813',
          CUSTOMER: 2000585,
          'ACCOUNT.DETAILS': [{ accountStatus: ['521398.45'] }],
          customerDetails: [{
            firstName: ['BISWICK'],
            lastName: ['MIRANZI'],
            customerType: ['PRIMARY'],
            phoneNumber: ['+265986905294'],
            street: ['AREA', '30'],
            dateOfBirth: ['1999-08-22'],
            postCode: ['265'],
            employmentStatus: ['EMPLOYED'],
            townCountry: ['LILONGWE'],
            maritalStatus: ['MARRIED'],
            customer: ['2000585'],
          }],
          openingDate: '2020-08-11',
          categoryId: '6001',
        }],
      },
    });

    const service = new T24AccountDetailsService();
    const result = await service.getAccountDetailsFormatted('1520000114607');

    expect(result.ok).toBe(true);
    expect(result.data).toBeDefined();
    expect(result.data!.positionType).toBe('TR');
    expect(result.data!.hvt).toBe('NO');
    expect(result.data!.dateFrom).toBe(20240813);
    expect(result.data!.dateTo).toBe('20240813');
    expect(result.data!.customer).toBeDefined();
    expect(result.data!.customer!.customerType).toBe('PRIMARY');
  });

  it('handles missing optional fields gracefully', async () => {
    mockGet.mockResolvedValue({
      ok: true,
      status: 200,
      data: {
        header: {
          status: 'success',
          audit: { T24_time: 100, responseParse_time: 3, requestParse_time: 5 },
          page_start: 1, page_token: '', total_size: 1, page_size: 99,
        },
        body: [{
          holderName: 'JOHN DOE',
          positionType: 'SINGLE',
          categoryName: 'Current Account',
          accountStatus: 'Active',
          accountDetails: [{ accountID: ['123456'], accountCurrency: ['MWK'] }],
          CUSTOMER: 1001,
          customerDetails: [{
            firstName: ['JOHN'],
            lastName: ['DOE'],
            customerType: ['SECONDARY'],
          }],
          openingDate: '2021-01-01',
          categoryId: '1001',
        }],
      },
    });

    const service = new T24AccountDetailsService();
    const result = await service.getAccountDetailsFormatted('123456');

    expect(result.ok).toBe(true);
    expect(result.data!.positionType).toBe('SINGLE');
    expect(result.data!.hvt).toBeUndefined();
    expect(result.data!.dateFrom).toBeUndefined();
    expect(result.data!.customer!.customerType).toBe('SECONDARY');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. T24TransactionsService — status check & account mismatch
// ─────────────────────────────────────────────────────────────────────────────

describe('T24TransactionsService Logic', () => {
  it('returns error when header.status is not "success"', async () => {
    mockGet.mockResolvedValue({
      ok: true,
      status: 200,
      data: {
        header: {
          status: 'failed',
          audit: { T24_time: 100, responseParse_time: 3, requestParse_time: 5 },
          page_start: 1, page_token: '', total_size: 0, page_size: 99,
        },
        body: [],
      },
    });

    const service = new T24TransactionsService();
    const result = await service.getAccountTransactions('1520000114607');
    expect(result.status).toBe('error');
    expect(result.error).toContain('T24 returned status');
  });

  it('returns error when accountId in body does not match', async () => {
    mockGet.mockResolvedValue({
      ok: true,
      status: 200,
      data: {
        header: {
          status: 'success',
          audit: { T24_time: 100, responseParse_time: 3, requestParse_time: 5 },
          page_start: 1, page_token: '', total_size: 1, page_size: 99,
        },
        body: [{ accountId: 'WRONG_ONE', BookingDate: '01/01/24', Description: 'Test', Reference: 'REF', Amount: '100+' }],
      },
    });

    const service = new T24TransactionsService();
    const result = await service.getAccountTransactions('1520000114607');
    expect(result.status).toBe('error');
    expect(result.error).toContain('Account mismatch');
  });

  it('maps BookingDate to transactionDate as ISO 8601', async () => {
    mockGet.mockResolvedValue({
      ok: true,
      status: 200,
      data: {
        header: {
          status: 'success',
          audit: { T24_time: 100, responseParse_time: 3, requestParse_time: 5 },
          page_start: 1, page_token: '', total_size: 1, page_size: 99,
        },
        body: [
          { BookingDate: '25/05/24', Description: 'Salary Credit', Reference: 'REF001', Amount: '50000+' },
        ],
      },
    });

    const service = new T24TransactionsService();
    const result = await service.getAccountTransactions('1520000114607');

    expect(result.status).toBe('success');
    const txn = result.transactions![0];
    expect(txn.transactionDate).toBe('2024-05-25T00:00:00.000Z');
    expect(txn.valueDate).toBe('2024-05-25T00:00:00.000Z');
    expect(txn.type).toBe('credit');
    expect(txn.description).toBe('Salary Credit');
    expect(txn.reference).toBe('REF001');
    expect(txn.amount).toBe('50000');
    expect(txn.transactionId).toBe('ref_REF001');
  });

  it('maps transactionReference to reference when Reference is not present', async () => {
    mockGet.mockResolvedValue({
      ok: true,
      status: 200,
      data: {
        header: {
          status: 'success',
          audit: { T24_time: 100, responseParse_time: 3, requestParse_time: 5 },
          page_start: 1, page_token: '', total_size: 1, page_size: 99,
        },
        body: [
          { BookingDate: '25/05/24', Description: 'Salary Credit', transactionReference: 'TXN-REF-001', Amount: '50000+' },
        ],
      },
    });

    const service = new T24TransactionsService();
    const result = await service.getAccountTransactions('1520000114607');

    expect(result.status).toBe('success');
    const txn = result.transactions![0];
    expect(txn.reference).toBe('TXN-REF-001');
  });

  it('returns transactions sorted date-descending', async () => {
    mockGet.mockResolvedValue({
      ok: true,
      status: 200,
      data: {
        header: {
          status: 'success',
          audit: { T24_time: 100, responseParse_time: 3, requestParse_time: 5 },
          page_start: 1, page_token: '', total_size: 3, page_size: 99,
        },
        body: [
          { BookingDate: '01/05/24', Description: 'Oldest', Reference: 'REF001', Amount: '100+' },
          { BookingDate: '15/05/24', Description: 'Middle', Reference: 'REF002', Amount: '200+' },
          { BookingDate: '25/05/24', Description: 'Newest', Reference: 'REF003', Amount: '300+' },
        ],
      },
    });

    const service = new T24TransactionsService();
    const result = await service.getAccountTransactions('1520000114607');

    expect(result.status).toBe('success');
    expect(result.transactions![0].description).toBe('Newest');
    expect(result.transactions![1].description).toBe('Middle');
    expect(result.transactions![2].description).toBe('Oldest');
  });

  it('returns at most MINI_STATEMENT_LIMIT transactions even when T24 sends more', async () => {
    const body = Array.from({ length: 15 }, (_, i) => ({
      BookingDate: `${String(i + 1).padStart(2, '0')}/05/24`,
      Description: `Transaction ${i + 1}`,
      Reference: `REF${String(i + 1).padStart(3, '0')}`,
      Amount: '100+',
    }));

    mockGet.mockResolvedValue({
      ok: true,
      status: 200,
      data: {
        header: {
          status: 'success',
          audit: { T24_time: 100, responseParse_time: 3, requestParse_time: 5 },
          page_start: 1, page_token: '', total_size: 15, page_size: 99,
        },
        body,
      },
    });

    const service = new T24TransactionsService();
    const result = await service.getAccountTransactions('1520000114607');

    expect(result.status).toBe('success');
    expect(result.transactions!.length).toBe(10);
    expect(result.transactions![0].description).toBe('Transaction 15');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 5. T24StatementService — status check, account mismatch, slow query
// ─────────────────────────────────────────────────────────────────────────────

describe('T24StatementService Logic', () => {
  it('returns error when header.status is not "success"', async () => {
    mockGet.mockResolvedValue({
      ok: true,
      status: 200,
      data: {
        header: {
          status: 'failed',
          audit: { T24_time: 100, responseParse_time: 3, requestParse_time: 5 },
          page_start: 1, page_token: '', total_size: 0, page_size: 99,
        },
        body: [],
      },
    });

    const service = new T24StatementService();
    const result = await service.getAccountStatement({
      accountNumber: '1520000114607',
      startDate: '2024-01-01',
      endDate: '2024-12-31',
    });

    expect(result.success).toBe(false);
    expect(result.message).toContain('T24 returned status');
  });

  it('returns error when accountId in body does not match', async () => {
    mockGet.mockResolvedValue({
      ok: true,
      status: 200,
      data: {
        header: {
          status: 'success',
          audit: { T24_time: 100, responseParse_time: 3, requestParse_time: 5 },
          page_start: 1, page_token: '', total_size: 1, page_size: 99,
        },
        body: [{ accountId: 'WRONG_ONE', bookingDate: '01 JAN 2024', transactionCode: 'TEST', transactionReference: 'REF', closingBalance: '100' }],
      },
    });

    const service = new T24StatementService();
    const result = await service.getAccountStatement({
      accountNumber: '1520000114607',
      startDate: '2024-01-01',
      endDate: '2024-12-31',
    });

    expect(result.success).toBe(false);
    expect(result.message).toContain('Account mismatch');
  });

  it('logs warning when T24_time > 5000ms', async () => {
    mockGet.mockResolvedValue({
      ok: true,
      status: 200,
      data: {
        header: {
          status: 'success',
          audit: { T24_time: 8000, responseParse_time: 200, requestParse_time: 5 },
          page_start: 1, page_token: '', total_size: 1, page_size: 99,
        },
        body: [{ accountId: '1520000114607', bookingDate: '01 JAN 2024', transactionCode: 'TEST', transactionReference: 'REF', closingBalance: '100' }],
      },
    });

    const service = new T24StatementService();
    await service.getAccountStatement({
      accountNumber: '1520000114607',
      startDate: '2024-01-01',
      endDate: '2024-12-31',
    });

    expect(consoleWarnSpy).toHaveBeenCalledWith(expect.stringContaining('Slow T24 statement query'));
  });
});

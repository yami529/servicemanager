import { describe, it, expect } from 'vitest';
import { parseRawDateForSort, normalizeMiniStatementTransaction, MINI_STATEMENT_LIMIT } from '@/lib/services/mini-statement-normalizer';

describe('MINI_STATEMENT_LIMIT', () => {
  it('is 10', () => {
    expect(MINI_STATEMENT_LIMIT).toBe(10);
  });
});

describe('parseRawDateForSort', () => {
  it('parses dd/MM/yy (T24 mini statement format)', () => {
    const result = parseRawDateForSort('25/05/24');
    expect(result).toBe(new Date(2024, 4, 25).getTime());
  });

  it('parses dd/MM/yyyy', () => {
    const result = parseRawDateForSort('25/05/2024');
    expect(result).toBe(new Date(2024, 4, 25).getTime());
  });

  it('parses ISO 8601 (wallet path format)', () => {
    const ts = '2024-05-25T10:30:00.000Z';
    const result = parseRawDateForSort(ts);
    expect(result).toBe(new Date(ts).getTime());
  });

  it('returns 0 for empty string', () => {
    expect(parseRawDateForSort('')).toBe(0);
  });

  it('returns 0 for unrecognised format', () => {
    expect(parseRawDateForSort('not-a-date')).toBe(0);
  });

});

describe('normalizeMiniStatementTransaction', () => {
  it('lowercases type DEBIT → debit', () => {
    const r = normalizeMiniStatementTransaction({ type: 'DEBIT', reference: 'R1', amount: '100', accountNumber: 'ACC' });
    expect(r.type).toBe('debit');
  });

  it('lowercases type TRANSFER → transfer', () => {
    const r = normalizeMiniStatementTransaction({ type: 'TRANSFER', reference: 'R1', amount: '100', accountNumber: 'ACC' });
    expect(r.type).toBe('transfer');
  });

  it('converts dd/MM/yy transactionDate to ISO 8601', () => {
    const r = normalizeMiniStatementTransaction({ transactionDate: '25/05/24', reference: 'R1', amount: '100', accountNumber: 'ACC' });
    expect(r.transactionDate).toBe('2024-05-25T00:00:00.000Z');
  });

  it('converts dd/MM/yyyy transactionDate to ISO 8601', () => {
    const r = normalizeMiniStatementTransaction({ transactionDate: '25/05/2024', reference: 'R1', amount: '100', accountNumber: 'ACC' });
    expect(r.transactionDate).toBe('2024-05-25T00:00:00.000Z');
  });

  it('passes ISO 8601 transactionDate through unchanged', () => {
    const iso = '2024-05-25T10:30:00.000Z';
    const r = normalizeMiniStatementTransaction({ transactionDate: iso, reference: 'R1', amount: '100', accountNumber: 'ACC' });
    expect(r.transactionDate).toBe(iso);
  });

  it('sets valueDate to transactionDate when valueDate is absent', () => {
    const r = normalizeMiniStatementTransaction({ transactionDate: '25/05/24', reference: 'R1', amount: '100', accountNumber: 'ACC' });
    expect(r.valueDate).toBe('2024-05-25T00:00:00.000Z');
  });

  it('lowercases status COMPLETED → completed', () => {
    const r = normalizeMiniStatementTransaction({ status: 'COMPLETED', reference: 'R1', amount: '100', accountNumber: 'ACC' });
    expect(r.status).toBe('completed');
  });

  it('defaults status to completed when absent', () => {
    const r = normalizeMiniStatementTransaction({ reference: 'R1', amount: '100', accountNumber: 'ACC' });
    expect(r.status).toBe('completed');
  });

  it('generates transactionId from reference when transactionId is empty', () => {
    const r = normalizeMiniStatementTransaction({ transactionId: '', reference: 'REF123', amount: '100', accountNumber: 'ACC' });
    expect(r.transactionId).toBe('ref_REF123');
  });

  it('keeps existing transactionId when present', () => {
    const r = normalizeMiniStatementTransaction({ transactionId: 'TXN001', reference: 'REF123', amount: '100', accountNumber: 'ACC' });
    expect(r.transactionId).toBe('TXN001');
  });

  it('defaults currency to MWK when absent', () => {
    const r = normalizeMiniStatementTransaction({ reference: 'R1', amount: '100', accountNumber: 'ACC' });
    expect(r.currency).toBe('MWK');
  });

  it('uses description as narrative when narrative is absent', () => {
    const r = normalizeMiniStatementTransaction({ description: 'ATM withdrawal', reference: 'R1', amount: '100', accountNumber: 'ACC' });
    expect(r.narrative).toBe('ATM withdrawal');
  });

  it('returns empty transactionDate for unrecognised date format', () => {
    const r = normalizeMiniStatementTransaction({ transactionDate: 'N/A', reference: 'R1', amount: '100', accountNumber: 'ACC' });
    expect(r.transactionDate).toBe('');
  });
});

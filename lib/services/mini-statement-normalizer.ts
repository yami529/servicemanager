import {
  DEFAULT_REGION,
  getRegionCurrency,
} from "@/lib/config/region-config";

export const MINI_STATEMENT_LIMIT = 10;

export function parseDateToTimestamp(dateStr: string): number {
  if (!dateStr) return 0;
  try {
    if (/^\d{4}-/.test(dateStr)) {
      const d = new Date(dateStr);
      return isNaN(d.getTime()) ? 0 : d.getTime();
    }
    if (/^\d{8}$/.test(dateStr)) {
      const year = parseInt(dateStr.slice(0, 4), 10);
      const month = parseInt(dateStr.slice(4, 6), 10) - 1;
      const day = parseInt(dateStr.slice(6, 8), 10);
      const d = new Date(year, month, day);
      if (
        isNaN(d.getTime()) ||
        d.getFullYear() !== year ||
        d.getMonth() !== month ||
        d.getDate() !== day
      ) {
        return 0;
      }
      return d.getTime();
    }
    const parts = dateStr.split('/');
    if (parts.length === 3) {
      const day   = parseInt(parts[0], 10);
      const month = parseInt(parts[1], 10);
      const raw   = parseInt(parts[2], 10);
      const year  = raw < 100 ? 2000 + raw : raw;
      const d = new Date(year, month - 1, day);
      if (isNaN(d.getTime()) || d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) return 0;
      return d.getTime();
    }
  } catch {
    // fall through
  }
  return 0;
}

export function parseRawDateForSort(dateStr: string): number {
  if (!dateStr) return 0;
  try {
    if (/^\d{4}-/.test(dateStr)) {
      const d = new Date(dateStr);
      return isNaN(d.getTime()) ? 0 : d.getTime();
    }
    const parts = dateStr.split('/');
    if (parts.length === 3) {
      const day   = parseInt(parts[0], 10);
      const month = parseInt(parts[1], 10);
      const raw   = parseInt(parts[2], 10);
      const year  = raw < 100 ? 2000 + raw : raw;
      const d = new Date(year, month - 1, day);
      if (isNaN(d.getTime()) || d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) return 0;
      return d.getTime();
    }
  } catch {
    // fall through
  }
  return 0;
}

function toISO(dateStr: string): string {
  if (!dateStr) return dateStr;
  if (/^\d{4}-/.test(dateStr)) return dateStr;
  const parts = dateStr.split('/');
  if (parts.length === 3) {
    const day   = parts[0].padStart(2, '0');
    const month = parts[1].padStart(2, '0');
    const raw   = parseInt(parts[2], 10);
    const year  = raw < 100 ? 2000 + raw : raw;
    return `${year}-${month}-${day}T00:00:00.000Z`;
  }
  return ''; // unrecognised format — don't emit non-ISO content
}

export interface RawMiniStatementTxn {
  transactionId?: string;
  accountNumber?: string;
  transactionDate?: string;
  valueDate?: string;
  amount?: string;
  debitAmount?: string;
  creditAmount?: string;
  type?: string;
  description?: string;
  reference?: string;
  balance?: string;
  currency?: string;
  status?: string;
  narrative?: string;
  [key: string]: any;
}

export interface NormalizedMiniStatementTxn {
  transactionId: string;
  accountNumber: string;
  transactionDate: string;
  valueDate: string;
  amount: string;
  debitAmount?: string;
  creditAmount?: string;
  type: string;
  description: string;
  reference: string;
  balance?: string;
  currency: string;
  status: string;
  narrative: string;
}

export function normalizeMiniStatementTransaction(
  txn: RawMiniStatementTxn,
  defaultCurrency: string = getRegionCurrency(DEFAULT_REGION)
): NormalizedMiniStatementTxn {
  const reference = txn.reference || '';
  const transactionId = (txn.transactionId || '').trim() || (reference ? `ref_${reference}` : '');
  const transactionDate = toISO(txn.transactionDate || '');
  const valueDate       = toISO(txn.valueDate || txn.transactionDate || '');
  const description     = txn.description || '';

  return {
    transactionId,
    accountNumber:   txn.accountNumber   || '',
    transactionDate,
    valueDate,
    amount:          txn.amount          || '0',
    debitAmount:     txn.debitAmount,
    creditAmount:    txn.creditAmount,
    type:            (txn.type           || 'unknown').toLowerCase(),
    description,
    reference,
    balance:         txn.balance,
    currency:        txn.currency        || defaultCurrency,
    status:          (txn.status         || 'completed').toLowerCase(),
    narrative:       txn.narrative       || description,
  };
}

/**
 * Validate tier limits
 */
export function validateTierLimits(input: any): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  if (input.minimumBalance !== undefined && input.maximumBalance !== undefined) {
    if (Number(input.minimumBalance) > Number(input.maximumBalance)) {
      errors.push('Minimum balance must be less than or equal to maximum balance');
    }
  }

  if (input.minTransactionAmount !== undefined && input.maxTransactionAmount !== undefined) {
    if (Number(input.minTransactionAmount) > Number(input.maxTransactionAmount)) {
      errors.push('Minimum transaction amount must be less than or equal to maximum transaction amount');
    }
  }

  if (input.dailyTransactionLimit !== undefined && input.monthlyTransactionLimit !== undefined) {
    if (Number(input.dailyTransactionLimit) > Number(input.monthlyTransactionLimit)) {
      errors.push('Daily transaction limit cannot exceed monthly transaction limit');
    }
  }

  if (input.maxTransactionAmount !== undefined && input.dailyTransactionLimit !== undefined) {
    if (Number(input.maxTransactionAmount) > Number(input.dailyTransactionLimit)) {
      errors.push('Maximum transaction amount cannot exceed daily transaction limit');
    }
  }

  const numericFields = [
    'minimumBalance',
    'maximumBalance',
    'minTransactionAmount',
    'maxTransactionAmount',
    'dailyTransactionLimit',
    'monthlyTransactionLimit'
  ];

  for (const field of numericFields) {
    if (input[field] !== undefined && Number(input[field]) < 0) {
      errors.push(`${field} cannot be negative`);
    }
  }

  return {
    valid: errors.length === 0,
    errors
  };
}

import {
  DEFAULT_REGION,
  getRegionCurrency,
  type Region,
} from "@/lib/config/region-config";

/**
 * Format currency using the active region's currency.
 * Defaults to the currency of the provided region (or DEFAULT_REGION) when no currency is supplied.
 */
export function formatCurrency(
  amount: number | string,
  currency?: string,
  region: Region = DEFAULT_REGION
): string {
  const resolvedCurrency = currency || getRegionCurrency(region);
  const num = typeof amount === 'number' ? amount : parseFloat(amount);
  return new Intl.NumberFormat('en-MW', {
    style: 'currency',
    currency: resolvedCurrency,
    minimumFractionDigits: 0,
    maximumFractionDigits: 2
  }).format(num);
}

/**
 * Format large numbers with K, M suffixes
 */
export function formatCompactNumber(num: number | string): string {
  const value = typeof num === 'number' ? num : parseFloat(num);

  if (value >= 1000000) {
    return `${(value / 1000000).toFixed(1)}M`;
  }
  if (value >= 1000) {
    return `${(value / 1000).toFixed(1)}K`;
  }
  return value.toString();
}

/**
 * Calculate percentage of limit used
 */
export function calculateLimitPercentage(
  used: number | string,
  limit: number | string
): number {
  const usedNum = typeof used === 'number' ? used : parseFloat(used);
  const limitNum = typeof limit === 'number' ? limit : parseFloat(limit);

  if (limitNum === 0) return 0;
  return Math.round((usedNum / limitNum) * 100);
}

/**
 * Get tier color based on position
 */
export function getTierColor(position: number): string {
  const colors = [
    'slate',
    'blue',
    'amber',
    'purple',
    'emerald',
    'rose'
  ];

  return colors[position - 1] || colors[colors.length - 1];
}

/**
 * Get tier badge variant
 */
export function getTierBadgeVariant(position: number): 'default' | 'secondary' | 'outline' {
  if (position === 1) return 'outline';
  if (position === 2) return 'secondary';
  return 'default';
}

import { type Currency, type Money, subtract, sum } from './money';

/**
 * Commercial rules (CLAUDE.md §7):
 *   utilidad = venta - costo
 *   margen   = utilidad / venta * 100
 *   markup   = utilidad / costo * 100
 * Percentages are returned in basis points (1 % = 100 bp) as integers.
 * A ratio is `null` when its denominator is zero, never Infinity or NaN.
 */
export interface QuoteFinancials {
  readonly totalCost: Money;
  readonly salePrice: Money;
  readonly profit: Money;
  readonly marginBps: number | null;
  readonly markupBps: number | null;
}

function ratioBps(numerator: number, denominator: number): number | null {
  if (denominator === 0) return null;
  const raw = (numerator * 10_000) / denominator;
  return Math.sign(raw) * Math.round(Math.abs(raw));
}

export function calculateQuoteFinancials(
  costs: readonly Money[],
  salePrice: Money,
  currency: Currency = salePrice.currency,
): QuoteFinancials {
  const totalCost = sum(costs, currency);
  const profit = subtract(salePrice, totalCost);
  return {
    totalCost,
    salePrice,
    profit,
    marginBps: ratioBps(profit.amountMinor, salePrice.amountMinor),
    markupBps: ratioBps(profit.amountMinor, totalCost.amountMinor),
  };
}

export function formatPercentBps(bps: number | null): string {
  if (bps === null) return '—';
  const negative = bps < 0;
  const abs = Math.abs(bps);
  return `${negative ? '-' : ''}${Math.floor(abs / 100)}.${(abs % 100).toString().padStart(2, '0')} %`;
}

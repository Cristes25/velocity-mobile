import type { BillingUnit } from './charges';
import type { ChargeCategory, CostItem, Quote } from './entities';
import {
  convertTo,
  type Currency,
  CURRENCIES,
  type ExchangeRate,
  isCurrency,
  type Money,
  money,
  multiplyByQuantity,
  QUANTITY_SCALE,
  subtract,
  sum,
} from './money';

/**
 * Commercial rules (CLAUDE.md §7):
 *   utilidad = venta - costo
 *   margen   = utilidad / venta * 100
 *   markup   = utilidad / costo * 100
 * Percentages are returned in basis points (1 % = 100 bp) as integers.
 * A ratio is `null` when its denominator is zero, never Infinity or NaN.
 *
 * Rounding policy (docs/LOGISTICS_DOMAIN.md):
 * 1. line total = quantity × unit price, exact in BigInt, rounded ONCE half
 *    away from zero to the minor unit;
 * 2. quote totals = sum of rounded line totals (no further rounding);
 * 3. foreign-currency lines are converted LINE BY LINE with the quote's own
 *    explicit rate (rounded half away from zero) before summing;
 * 4. percentages: basis points rounded half away from zero.
 */
export interface QuoteFinancials {
  readonly totalCost: Money;
  readonly salePrice: Money;
  readonly profit: Money;
  readonly marginBps: number | null;
  readonly markupBps: number | null;
}

export function ratioBps(numerator: number, denominator: number): number | null {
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

// ---------- line pricing ----------

export interface PricedCharge {
  readonly id: string;
  readonly label: string;
  readonly category: ChargeCategory;
  readonly conceptId: string | null;
  readonly currency: Currency;
  readonly unit: BillingUnit;
  readonly quantityMilli: number;
  readonly unitCost: Money;
  /** Null only for lines created before per-line sale prices. */
  readonly unitSale: Money | null;
  readonly totalCost: Money;
  readonly totalSale: Money | null;
  readonly profit: Money | null;
  readonly marginBps: number | null;
  readonly markupBps: number | null;
  /** True when the line predates the unit/quantity model (read as fixed × 1). */
  readonly legacy: boolean;
  /** Stored totals disagree with quantity × unit price (tampered or corrupted data). */
  readonly inconsistent: boolean;
}

/** True when the line carries the Phase 2 unit/quantity fields. */
export function hasUnitPricing(item: CostItem): boolean {
  return item.unit !== undefined && item.quantityMilli !== undefined && item.unitCostMinor !== undefined;
}

/**
 * Prices one line. Phase 2 lines: totals = quantity × unit price. Legacy lines:
 * fixed charge, quantity 1, unit price = stored total (results unchanged).
 */
export function priceCharge(item: CostItem, quoteCurrency: Currency): PricedCharge {
  const currency = isCurrency(item.currency) ? item.currency : quoteCurrency;
  const category = item.category ?? 'freight';
  if (hasUnitPricing(item)) {
    const quantityMilli = item.quantityMilli!;
    const unitCost = money(item.unitCostMinor!, currency);
    const unitSale = item.unitSaleMinor === undefined ? null : money(item.unitSaleMinor, currency);
    const totalCost = multiplyByQuantity(unitCost, quantityMilli);
    const totalSale = unitSale ? multiplyByQuantity(unitSale, quantityMilli) : null;
    const inconsistent =
      item.amountMinor !== totalCost.amountMinor || (totalSale !== null && item.saleMinor !== totalSale.amountMinor);
    return line(item, category, currency, item.unit!, quantityMilli, unitCost, unitSale, totalCost, totalSale, false, inconsistent);
  }
  const totalCost = money(item.amountMinor, currency);
  const totalSale = Number.isSafeInteger(item.saleMinor) ? money(item.saleMinor!, currency) : null;
  return line(item, category, currency, 'fixed', QUANTITY_SCALE, totalCost, totalSale, totalCost, totalSale, true, false);
}

function line(
  item: CostItem,
  category: ChargeCategory,
  currency: Currency,
  unit: BillingUnit,
  quantityMilli: number,
  unitCost: Money,
  unitSale: Money | null,
  totalCost: Money,
  totalSale: Money | null,
  legacy: boolean,
  inconsistent: boolean,
): PricedCharge {
  const profit = totalSale ? subtract(totalSale, totalCost) : null;
  return {
    id: item.id,
    label: item.label,
    category,
    conceptId: item.conceptId ?? null,
    currency,
    unit,
    quantityMilli,
    unitCost,
    unitSale,
    totalCost,
    totalSale,
    profit,
    marginBps: profit && totalSale ? ratioBps(profit.amountMinor, totalSale.amountMinor) : null,
    markupBps: profit ? ratioBps(profit.amountMinor, totalCost.amountMinor) : null,
    legacy,
    inconsistent,
  };
}

// ---------- quote pricing ----------

/** Totals of the lines denominated in one currency, never mixed with another. */
export interface CurrencySummary extends QuoteFinancials {
  readonly currency: Currency;
  readonly lineCount: number;
}

export interface QuotePricing {
  readonly lines: readonly PricedCharge[];
  /** Native totals per currency (USD and NIO kept apart). */
  readonly byCurrency: readonly CurrencySummary[];
  /**
   * Totals in the quote currency. Foreign lines are converted with the quote's
   * explicit rate; null when such a rate is missing or not applicable.
   */
  readonly total: QuoteFinancials | null;
  readonly missingRateFor: readonly Currency[];
  /** Pre-Quote-Studio quote: the sale exists only as `salePriceMinor`. */
  readonly aggregateSaleOnly: boolean;
  readonly inconsistentLineIds: readonly string[];
}

export type PricingInput = Pick<Quote, 'currency' | 'costItems' | 'salePriceMinor'> & {
  readonly exchangeRate?: ExchangeRate | null;
};

/**
 * The rate is usable when it is quoted for exactly the pair {from, to}, in
 * either direction (e.g. "1 USD = 36.6243 NIO" also converts NIO → USD).
 */
export function usableRate(rate: ExchangeRate | null | undefined, from: Currency, to: Currency): ExchangeRate | null {
  if (!rate || from === to) return null;
  const direct = rate.from === from && rate.to === to;
  const inverse = rate.from === to && rate.to === from;
  if (!direct && !inverse) return null;
  if (!Number.isSafeInteger(rate.rateMicros) || rate.rateMicros <= 0) return null;
  return rate;
}

export function priceQuote(quote: PricingInput): QuotePricing {
  const lines = quote.costItems.map((c) => priceCharge(c, quote.currency));
  const aggregateSaleOnly = lines.length === 0 || lines.some((l) => l.totalSale === null);

  const byCurrency: CurrencySummary[] = [];
  for (const currency of CURRENCIES) {
    const own = lines.filter((l) => l.currency === currency);
    if (own.length === 0 && !(aggregateSaleOnly && currency === quote.currency)) continue;
    const cost = sum(
      own.map((l) => l.totalCost),
      currency,
    );
    const sale =
      aggregateSaleOnly && currency === quote.currency
        ? money(quote.salePriceMinor, currency)
        : sum(
            own.map((l) => l.totalSale ?? money(0, currency)),
            currency,
          );
    byCurrency.push({ ...calculateQuoteFinancials([cost], sale), currency, lineCount: own.length });
  }

  const missingRateFor: Currency[] = [];
  let total: QuoteFinancials | null = null;
  if (aggregateSaleOnly) {
    // Legacy: the stored total is authoritative and only quote-currency lines are expected.
    for (const l of lines) if (l.currency !== quote.currency && !missingRateFor.includes(l.currency)) missingRateFor.push(l.currency);
    if (missingRateFor.length === 0) {
      total = calculateQuoteFinancials(
        lines.map((l) => l.totalCost),
        money(quote.salePriceMinor, quote.currency),
      );
    }
  } else {
    const costs: Money[] = [];
    const sales: Money[] = [];
    for (const l of lines) {
      if (l.currency === quote.currency) {
        costs.push(l.totalCost);
        sales.push(l.totalSale!);
        continue;
      }
      const rate = usableRate(quote.exchangeRate, l.currency, quote.currency);
      if (!rate) {
        if (!missingRateFor.includes(l.currency)) missingRateFor.push(l.currency);
        continue;
      }
      costs.push(convertTo(l.totalCost, quote.currency, rate));
      sales.push(convertTo(l.totalSale!, quote.currency, rate));
    }
    if (missingRateFor.length === 0) total = calculateQuoteFinancials(costs, sum(sales, quote.currency), quote.currency);
  }

  return {
    lines,
    byCurrency,
    total,
    missingRateFor,
    aggregateSaleOnly,
    inconsistentLineIds: lines.filter((l) => l.inconsistent).map((l) => l.id),
  };
}

/** Quote-currency financials, or null when they cannot be computed honestly. */
export function quoteFinancials(quote: PricingInput): QuoteFinancials | null {
  try {
    return priceQuote(quote).total;
  } catch {
    return null; // malformed amounts from storage/sync: shown as unavailable, never guessed
  }
}

/** Converts one line amount into the quote currency (for client documents). */
export function lineInQuoteCurrency(amount: Money, quote: PricingInput): Money | null {
  if (amount.currency === quote.currency) return amount;
  const rate = usableRate(quote.exchangeRate, amount.currency, quote.currency);
  return rate ? convertTo(amount, quote.currency, rate) : null;
}

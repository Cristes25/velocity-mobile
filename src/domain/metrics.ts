import type { Currency } from './money';
import type { Quote, Shipment } from './entities';
import { calculateQuoteFinancials } from './pricing';

export interface CurrencyTotals {
  readonly currency: Currency;
  readonly salesMinor: number;
  readonly profitMinor: number;
  readonly marginBps: number | null;
}

export interface DashboardMetrics {
  readonly quoteCount: number;
  readonly openQuoteCount: number;
  readonly activeShipmentCount: number;
  readonly incidentCount: number;
  /** One entry per currency: amounts in different currencies are never summed. */
  readonly totalsByCurrency: readonly CurrencyTotals[];
}

export function computeDashboardMetrics(
  quotes: readonly Quote[],
  shipments: readonly Shipment[],
): DashboardMetrics {
  const totals = new Map<Currency, { sales: number; profit: number }>();
  for (const quote of quotes) {
    if (quote.status === 'rejected') continue;
    const financials = calculateQuoteFinancials(
      quote.costItems.map((c) => ({ amountMinor: c.amountMinor, currency: quote.currency })),
      { amountMinor: quote.salePriceMinor, currency: quote.currency },
    );
    const current = totals.get(quote.currency) ?? { sales: 0, profit: 0 };
    current.sales += financials.salePrice.amountMinor;
    current.profit += financials.profit.amountMinor;
    totals.set(quote.currency, current);
  }

  const totalsByCurrency: CurrencyTotals[] = [...totals.entries()].map(([currency, t]) => ({
    currency,
    salesMinor: t.sales,
    profitMinor: t.profit,
    marginBps: t.sales === 0 ? null : Math.round((t.profit * 10_000) / t.sales),
  }));

  return {
    quoteCount: quotes.length,
    openQuoteCount: quotes.filter((q) => q.status === 'draft' || q.status === 'sent').length,
    activeShipmentCount: shipments.filter((s) => s.status !== 'delivered').length,
    incidentCount: shipments.filter((s) => s.status === 'incident').length,
    totalsByCurrency,
  };
}

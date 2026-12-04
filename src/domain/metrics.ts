import type { Currency } from './money';
import {
  QUOTE_STATUS_LABEL,
  type Quote,
  SHIPMENT_STATUS_LABEL,
  type Shipment,
  SERVICE_LINES,
  type ServiceLine,
} from './entities';
import { quoteFinancials } from './pricing';

export interface CurrencyTotals {
  readonly currency: Currency;
  readonly salesMinor: number;
  readonly profitMinor: number;
  readonly marginBps: number | null;
  readonly quoteCount: number;
}

export interface ModeShare {
  readonly mode: ServiceLine;
  readonly quotes: number;
  readonly shipments: number;
}

export interface ActivityItem {
  readonly id: string;
  readonly kind: 'quote' | 'shipment';
  readonly entityId: string;
  readonly title: string;
  readonly description: string;
  readonly at: string;
}

export interface DashboardMetrics {
  readonly quoteCount: number;
  readonly openQuoteCount: number;
  readonly acceptedQuoteCount: number;
  readonly activeShipmentCount: number;
  readonly incidentCount: number;
  readonly unsyncedCount: number;
  /** One entry per currency: amounts in different currencies are never summed. */
  readonly totalsByCurrency: readonly CurrencyTotals[];
  readonly modes: readonly ModeShare[];
  readonly activity: readonly ActivityItem[];
}

/**
 * Pipeline totals consider quotes that are sent or accepted (drafts and
 * rejected quotes are not commercial commitments yet).
 */
export function computeDashboardMetrics(quotes: readonly Quote[], shipments: readonly Shipment[]): DashboardMetrics {
  const totals = new Map<Currency, { sales: number; profit: number; count: number }>();
  for (const quote of quotes) {
    if (quote.status !== 'sent' && quote.status !== 'accepted') continue;
    // Quote-currency totals; lines in the other currency use ONLY that quote's own
    // explicit, dated rate. Quotes whose totals cannot be computed are left out, never guessed.
    const financials = quoteFinancials(quote);
    if (!financials) continue;
    const current = totals.get(quote.currency) ?? { sales: 0, profit: 0, count: 0 };
    current.sales += financials.salePrice.amountMinor;
    current.profit += financials.profit.amountMinor;
    current.count += 1;
    totals.set(quote.currency, current);
  }

  const totalsByCurrency: CurrencyTotals[] = [...totals.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([currency, t]) => ({
      currency,
      salesMinor: t.sales,
      profitMinor: t.profit,
      marginBps: t.sales === 0 ? null : Math.round((t.profit * 10_000) / t.sales),
      quoteCount: t.count,
    }));

  const modes: ModeShare[] = SERVICE_LINES.map((mode) => ({
    mode,
    quotes: quotes.filter((q) => q.mode === mode).length,
    shipments: shipments.filter((s) => s.mode === mode).length,
  }));

  const activity: ActivityItem[] = [
    ...quotes.map((q) => ({
      id: `q-${q.id}-${q.version}`,
      kind: 'quote' as const,
      entityId: q.id,
      title: q.reference,
      description: `${q.customerName}: ${QUOTE_STATUS_LABEL[q.status].toLowerCase()}`,
      at: q.updatedAt,
    })),
    ...shipments.flatMap((s) =>
      s.events.map((e) => ({
        id: `e-${e.id}`,
        kind: 'shipment' as const,
        entityId: s.id,
        title: s.reference,
        description: e.note ? `${SHIPMENT_STATUS_LABEL[e.status]}: ${e.note}` : SHIPMENT_STATUS_LABEL[e.status],
        at: e.occurredAt,
      })),
    ),
  ]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 6);

  return {
    quoteCount: quotes.length,
    openQuoteCount: quotes.filter((q) => q.status === 'draft' || q.status === 'sent').length,
    acceptedQuoteCount: quotes.filter((q) => q.status === 'accepted').length,
    activeShipmentCount: shipments.filter((s) => s.status !== 'delivered').length,
    incidentCount: shipments.filter((s) => s.status === 'incident').length,
    unsyncedCount: [...quotes, ...shipments].filter((x) => x.syncedVersion < x.version).length,
    totalsByCurrency,
    modes,
    activity,
  };
}

import type { Observable } from '@/core/observable';
import type { QuoteRepository, ShipmentRepository } from '@/data/repositories/contracts';
import { QUOTE_STATUS_LABEL, type Quote, type QuoteStatus, type Shipment, SERVICE_LINE_LABEL } from '@/domain/entities';
import { formatRelative } from '@/domain/format';
import { managuaToday } from '@/domain/dates';
import { computeDashboardMetrics } from '@/domain/metrics';
import { quotesByService, validityCounts } from '@/domain/pricing-intelligence';
import { CURRENCIES, type Currency, formatMoney } from '@/domain/money';
import { formatPercentBps, quoteFinancials } from '@/domain/pricing';
import type { ConnectivityState } from '@/infrastructure/network/connectivity-service';
import type { ChartDatum } from '@/ui/components/charts';

import { LocalDataViewModel } from '../shared/local-data-view-model';

export interface PortfolioView {
  readonly currency: Currency;
  readonly sales: string;
  readonly profit: string;
  readonly margin: string;
  readonly isLoss: boolean;
  readonly quoteCount: number;
}

export interface DashboardView {
  readonly isEmpty: boolean;
  readonly currency: Currency;
  /** Currencies that actually have committed quotes (selector only shows real data). */
  readonly currencies: readonly Currency[];
  readonly portfolio: PortfolioView | null;
  readonly kpis: {
    readonly quotes: number;
    readonly accepted: number;
    readonly activeShipments: number;
    readonly incidents: number;
  };
  readonly unsyncedCount: number;
  /** Open quotations (draft/sent) by validity, today in Managua. */
  readonly validity: { readonly expiring: number; readonly expired: number };
  readonly modes: readonly ChartDatum[];
  /** Quotations per service type ("Marítimo · FCL"…); historical ones as "sin especificar". */
  readonly services: readonly ChartDatum[];
  readonly pipeline: readonly ChartDatum[];
  readonly followUps: readonly { id: string; reference: string; customer: string; amount: string; age: string }[];
  readonly activity: readonly {
    readonly id: string;
    readonly kind: 'quote' | 'shipment';
    readonly entityId: string;
    readonly title: string;
    readonly description: string;
    readonly when: string;
  }[];
}

const PIPELINE: readonly QuoteStatus[] = ['draft', 'sent', 'accepted', 'rejected'];

/**
 * Pure view builder (tested). Every figure is computed from local records;
 * amounts in different currencies are never added together, and no trend or
 * historical series is invented.
 */
export function buildDashboardView(
  quotes: readonly Quote[],
  shipments: readonly Shipment[],
  preferred: Currency | null,
  nowMs: number,
): DashboardView {
  const m = computeDashboardMetrics(quotes, shipments);
  const currencies = CURRENCIES.filter((c) => m.totalsByCurrency.some((t) => t.currency === c));
  const currency = preferred && currencies.includes(preferred) ? preferred : (currencies[0] ?? preferred ?? 'USD');
  const t = m.totalsByCurrency.find((x) => x.currency === currency) ?? null;

  const followUps = quotes
    .filter((q) => q.status === 'sent')
    .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))
    .slice(0, 3)
    .map((q) => {
      const f = quoteFinancials(q);
      return {
        id: q.id,
        reference: q.reference,
        customer: q.customerName,
        amount: f ? formatMoney(f.salePrice) : 'Total no disponible',
        age: `Enviada ${formatRelative(q.updatedAt, nowMs)}`,
      };
    });

  return {
    isEmpty: quotes.length === 0 && shipments.length === 0,
    currency,
    currencies,
    portfolio: t
      ? {
          currency: t.currency,
          sales: formatMoney({ amountMinor: t.salesMinor, currency: t.currency }),
          profit: formatMoney({ amountMinor: t.profitMinor, currency: t.currency }),
          margin: formatPercentBps(t.marginBps),
          isLoss: t.profitMinor < 0,
          quoteCount: t.quoteCount,
        }
      : null,
    kpis: {
      quotes: m.quoteCount,
      accepted: m.acceptedQuoteCount,
      activeShipments: m.activeShipmentCount,
      incidents: m.incidentCount,
    },
    unsyncedCount: m.unsyncedCount,
    validity: (({ expiring, expired }) => ({ expiring, expired }))(validityCounts(quotes, managuaToday(new Date(nowMs)))),
    services: quotesByService(quotes).map((s) => ({
      key: s.group.key,
      label: s.group.label,
      value: s.count,
      display: String(s.count),
    })),
    modes: m.modes.map((s) => ({
      key: s.mode,
      label: SERVICE_LINE_LABEL[s.mode],
      value: s.quotes,
      display: `${s.quotes} cot.`,
    })),
    pipeline: PIPELINE.map((status) => {
      const n = quotes.filter((q) => q.status === status).length;
      return { key: status, label: QUOTE_STATUS_LABEL[status], value: n, display: String(n) };
    }),
    followUps,
    activity: m.activity.slice(0, 5).map((a) => ({
      id: a.id,
      kind: a.kind,
      entityId: a.entityId,
      title: a.title,
      description: a.description,
      when: formatRelative(a.at, nowMs),
    })),
  };
}

export class DashboardViewModel extends LocalDataViewModel<DashboardView> {
  private currency: Currency | null = null;

  constructor(
    private readonly quotes: QuoteRepository,
    private readonly shipments: ShipmentRepository,
    connectivity: Observable<ConnectivityState>,
    changes: Observable<number>,
  ) {
    super(connectivity, changes);
  }

  protected async load(): Promise<DashboardView> {
    const [quotes, shipments] = await Promise.all([this.quotes.list(), this.shipments.list()]);
    return buildDashboardView(quotes, shipments, this.currency, Date.now());
  }

  selectCurrency(currency: Currency): void {
    this.currency = currency;
    this.refresh();
  }
}

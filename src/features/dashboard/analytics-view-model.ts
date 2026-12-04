import type { Observable } from '@/core/observable';
import type { QuoteRepository, ShipmentRepository } from '@/data/repositories/contracts';
import {
  CHARGE_CATEGORY_LABEL,
  type Quote,
  SHIPMENT_STATUS_LABEL,
  type Shipment,
  type ShipmentStatus,
  SERVICE_LINE_LABEL,
  SERVICE_LINES,
} from '@/domain/entities';
import { managuaToday } from '@/domain/dates';
import { computeDashboardMetrics } from '@/domain/metrics';
import {
  type Aggregate,
  conversionIndicators,
  freightVersusLocal,
  profitabilityByCategory,
  profitabilityByService,
  validityCounts,
} from '@/domain/pricing-intelligence';
import { CURRENCIES, type Currency, formatMoney } from '@/domain/money';
import { formatPercentBps, quoteFinancials } from '@/domain/pricing';
import type { ConnectivityState } from '@/infrastructure/network/connectivity-service';
import type { ChartDatum } from '@/ui/components/charts';

import { LocalDataViewModel } from '../shared/local-data-view-model';
import { buildDashboardView } from './dashboard-view-model';

export interface CurrencyAnalytics {
  readonly currency: Currency;
  readonly sales: string;
  readonly profit: string;
  readonly margin: string;
  /** Committed sales per mode in this currency (never mixed with the other currency). */
  readonly salesByMode: readonly ChartDatum[];
  readonly marginByMode: readonly { label: string; margin: string; count: number }[];
  /** Committed quotations per service type: aggregate margin = Σ profit / Σ revenue. */
  readonly byService: readonly ProfitRow[];
  /** Committed quotations whose quote-currency total cannot be computed (missing rate). */
  readonly excludedQuotes: number;
  /** Lines of committed quotations in THIS currency, per charge category. */
  readonly byCategory: readonly ProfitRow[];
  readonly chargeMix: readonly ChartDatum[];
  /** Committed quotations created before per-line sale prices (no category breakdown). */
  readonly legacyQuotes: number;
}

export interface ProfitRow {
  readonly key: string;
  readonly label: string;
  readonly count: number;
  readonly revenue: string;
  readonly profit: string;
  readonly margin: string;
  readonly isLoss: boolean;
}

export interface AnalyticsView {
  readonly hasQuotes: boolean;
  readonly pipeline: readonly ChartDatum[];
  readonly conversion: string;
  /** "2 de 3 aceptadas ya tienen envío". */
  readonly shipmentConversion: string;
  readonly validity: { readonly expiring: number; readonly expired: number; readonly withoutExpiry: number };
  readonly currencies: readonly CurrencyAnalytics[];
  readonly shipmentStatus: readonly ChartDatum[];
}

const SHIPMENT_ORDER: readonly ShipmentStatus[] = ['pending', 'in_transit', 'at_customs', 'incident', 'delivered'];

export function buildAnalyticsView(quotes: readonly Quote[], shipments: readonly Shipment[], today: string = managuaToday()): AnalyticsView {
  const base = buildDashboardView(quotes, shipments, null, Date.now());
  const m = computeDashboardMetrics(quotes, shipments);
  const committed = quotes.filter((q) => q.status === 'sent' || q.status === 'accepted');
  const decided = quotes.filter((q) => q.status === 'accepted' || q.status === 'rejected');
  const accepted = decided.filter((q) => q.status === 'accepted').length;

  const currencies: CurrencyAnalytics[] = CURRENCIES.flatMap((currency) => {
    const totals = m.totalsByCurrency.find((t) => t.currency === currency);
    if (!totals) return [];
    const inCurrency = committed.filter((q) => q.currency === currency);
    const byMode = SERVICE_LINES.map((mode) => {
      const qs = inCurrency.filter((q) => q.mode === mode);
      let sales = 0;
      let profit = 0;
      for (const q of qs) {
        const f = quoteFinancials(q);
        if (!f) continue;
        sales += f.salePrice.amountMinor;
        profit += f.profit.amountMinor;
      }
      return { mode, sales, profit, count: qs.length };
    });
    return [
      {
        currency,
        sales: formatMoney({ amountMinor: totals.salesMinor, currency }),
        profit: formatMoney({ amountMinor: totals.profitMinor, currency }),
        margin: formatPercentBps(totals.marginBps),
        salesByMode: byMode.map((b) => ({
          key: b.mode,
          label: SERVICE_LINE_LABEL[b.mode],
          value: b.sales,
          display: formatMoney({ amountMinor: b.sales, currency }),
        })),
        ...pricingIntelligence(quotes, currency),
        marginByMode: byMode
          .filter((b) => b.count > 0)
          .map((b) => ({
            label: SERVICE_LINE_LABEL[b.mode],
            margin: formatPercentBps(b.sales === 0 ? null : Math.round((b.profit * 10_000) / b.sales)),
            count: b.count,
          })),
      },
    ];
  });

  return {
    hasQuotes: quotes.length > 0,
    pipeline: base.pipeline,
    shipmentConversion: shipmentConversionText(conversionIndicators(quotes, shipments)),
    validity: validityCounts(quotes, today),
    conversion: decided.length === 0 ? 'Sin decisiones aún' : `${Math.round((accepted / decided.length) * 100)} % aceptadas (${accepted} de ${decided.length})`,
    currencies,
    shipmentStatus: SHIPMENT_ORDER.map((status) => {
      const n = shipments.filter((s) => s.status === status).length;
      return { key: status, label: SHIPMENT_STATUS_LABEL[status], value: n, display: String(n) };
    }),
  };
}

const MIX_LABEL = { freight: 'Flete', local: 'Cargos locales', other: 'Aduana, recargos y otros' } as const;

function row(key: string, label: string, a: Aggregate, currency: Currency): ProfitRow {
  return {
    key,
    label,
    count: a.count,
    revenue: formatMoney({ amountMinor: a.revenueMinor, currency }),
    profit: formatMoney({ amountMinor: a.profitMinor, currency }),
    margin: formatPercentBps(a.marginBps),
    isLoss: a.profitMinor < 0,
  };
}

/** Service and category profitability for one currency (pure; see domain/pricing-intelligence.ts). */
export function pricingIntelligence(quotes: readonly Quote[], currency: Currency) {
  const services = profitabilityByService(quotes, currency);
  const categories = profitabilityByCategory(quotes, currency);
  return {
    byService: services.rows.map((r) => row(r.group.key, r.group.label, r, currency)),
    excludedQuotes: services.excluded,
    byCategory: categories.rows.map((r) => row(r.category, CHARGE_CATEGORY_LABEL[r.category], r, currency)),
    chargeMix: freightVersusLocal(categories.rows).map((m) => ({
      key: m.group,
      label: MIX_LABEL[m.group],
      value: m.revenueMinor,
      display: `${formatMoney({ amountMinor: m.revenueMinor, currency })}${m.shareBps === null ? '' : ` · ${formatPercentBps(m.shareBps)}`}`,
    })),
    legacyQuotes: categories.legacyQuotes,
  };
}

function shipmentConversionText(c: ReturnType<typeof conversionIndicators>): string {
  if (c.accepted === 0) return 'Sin cotizaciones aceptadas aún';
  return `${c.acceptedWithShipment} de ${c.accepted} aceptadas ya tienen envío`;
}

export class AnalyticsViewModel extends LocalDataViewModel<AnalyticsView> {
  constructor(
    private readonly quotes: QuoteRepository,
    private readonly shipments: ShipmentRepository,
    connectivity: Observable<ConnectivityState>,
    changes: Observable<number>,
  ) {
    super(connectivity, changes);
  }

  protected async load(): Promise<AnalyticsView> {
    const [quotes, shipments] = await Promise.all([this.quotes.list(), this.shipments.list()]);
    return buildAnalyticsView(quotes, shipments);
  }
}

import { validityForStatus } from './dates';
import {
  CHARGE_CATEGORIES,
  type ChargeCategory,
  type Quote,
  SERVICE_LINE_LABEL,
  type Shipment,
  type ServiceLine,
} from './entities';
import { isValidServiceCombination, type ServiceType, serviceTypeLabel } from './logistics';
import type { Currency } from './money';
import { priceQuote, quoteFinancials, ratioBps } from './pricing';

/**
 * Pricing intelligence (Phase 4). Pure aggregations over the records stored
 * on the device; nothing is projected, benchmarked or invented.
 *
 * Rules:
 * - Currencies are never mixed: every aggregate is for ONE currency.
 * - Aggregate margin = Σ profit / Σ revenue (never an average of margins).
 * - "Committed" quotations are those sent or accepted (as in the dashboard).
 * - Quote-level aggregates use the quote currency (foreign lines converted
 *   only with that quote's own explicit rate; quotes without one are left out
 *   and counted in `excluded`). Line-level aggregates (categories) use each
 *   line's own currency, so they need no conversion at all.
 * - Historical quotes without a structured service are grouped as
 *   "sin especificar"; no service type is inferred.
 */

export type ServiceKey = `${ServiceLine}` | `${ServiceLine}:${ServiceType}`;

export interface ServiceGroupKey {
  readonly key: ServiceKey;
  readonly mode: ServiceLine;
  readonly serviceType: ServiceType | null;
  /** "Marítimo · FCL", "Terrestre · sin especificar", "Aduana". */
  readonly label: string;
}

const SHORT_SERVICE: Partial<Record<ServiceType, string>> = { fcl: 'FCL', lcl: 'LCL', ftl: 'FTL', ltl: 'LTL' };

/** Service grouping of a quotation (or shipment snapshot), never inferred. */
export function serviceGroupOf(mode: ServiceLine, freight: { mode: string; service: string } | null | undefined): ServiceGroupKey {
  if (mode === 'customs') return { key: 'customs', mode, serviceType: null, label: SERVICE_LINE_LABEL.customs };
  if (freight && freight.mode === mode && isValidServiceCombination(freight.mode, freight.service)) {
    const t = freight.service as ServiceType;
    return { key: `${mode}:${t}`, mode, serviceType: t, label: `${SERVICE_LINE_LABEL[mode]} · ${SHORT_SERVICE[t] ?? serviceTypeLabel(mode, t)}` };
  }
  return { key: mode, mode, serviceType: null, label: `${SERVICE_LINE_LABEL[mode]} · sin especificar` };
}

export function quoteServiceGroup(q: Pick<Quote, 'mode' | 'service'>): ServiceGroupKey {
  return serviceGroupOf(q.mode, q.service?.freight ?? null);
}

export interface Aggregate {
  readonly count: number;
  readonly revenueMinor: number;
  readonly costMinor: number;
  readonly profitMinor: number;
  /** Σ profit / Σ revenue in basis points; null when revenue is 0. */
  readonly marginBps: number | null;
}

function aggregate(count: number, revenue: number, cost: number): Aggregate {
  const profit = revenue - cost;
  return { count, revenueMinor: revenue, costMinor: cost, profitMinor: profit, marginBps: ratioBps(profit, revenue) };
}

const isCommitted = (q: Quote) => q.status === 'sent' || q.status === 'accepted';

export interface ServiceAggregate extends Aggregate {
  readonly group: ServiceGroupKey;
}

/** Revenue, profit and margin of committed quotations per service type, in one currency. */
export function profitabilityByService(quotes: readonly Quote[], currency: Currency): { rows: ServiceAggregate[]; excluded: number } {
  const acc = new Map<string, { group: ServiceGroupKey; count: number; revenue: number; cost: number }>();
  let excluded = 0;
  for (const q of quotes) {
    if (!isCommitted(q) || q.currency !== currency) continue;
    const f = quoteFinancials(q);
    if (!f) {
      excluded += 1;
      continue;
    }
    const group = quoteServiceGroup(q);
    const cur = acc.get(group.key) ?? { group, count: 0, revenue: 0, cost: 0 };
    cur.count += 1;
    cur.revenue += f.salePrice.amountMinor;
    cur.cost += f.totalCost.amountMinor;
    acc.set(group.key, cur);
  }
  const rows = [...acc.values()]
    .map((a) => ({ group: a.group, ...aggregate(a.count, a.revenue, a.cost) }))
    .sort((a, b) => b.revenueMinor - a.revenueMinor || a.group.label.localeCompare(b.group.label));
  return { rows, excluded };
}

/** Number of quotations (any status) per service type. */
export function quotesByService(quotes: readonly Quote[]): { group: ServiceGroupKey; count: number }[] {
  const acc = new Map<string, { group: ServiceGroupKey; count: number }>();
  for (const q of quotes) {
    const group = quoteServiceGroup(q);
    const cur = acc.get(group.key) ?? { group, count: 0 };
    cur.count += 1;
    acc.set(group.key, cur);
  }
  return [...acc.values()].sort((a, b) => b.count - a.count || a.group.label.localeCompare(b.group.label));
}

export interface CategoryAggregate extends Aggregate {
  readonly category: ChargeCategory;
}

/**
 * Revenue and profitability per charge category, from the lines of committed
 * quotations IN `currency` (line currency, no conversion). Lines of quotes
 * created before per-line sale prices have no line revenue and are skipped
 * (`legacyQuotes` counts them).
 */
export function profitabilityByCategory(quotes: readonly Quote[], currency: Currency): { rows: CategoryAggregate[]; legacyQuotes: number } {
  const acc = new Map<ChargeCategory, { count: number; revenue: number; cost: number }>();
  let legacyQuotes = 0;
  for (const q of quotes) {
    if (!isCommitted(q)) continue;
    let pricing;
    try {
      pricing = priceQuote(q);
    } catch {
      continue; // malformed synced data: shown nowhere rather than guessed
    }
    if (pricing.aggregateSaleOnly) {
      if (q.currency === currency) legacyQuotes += 1;
      continue;
    }
    for (const l of pricing.lines) {
      if (l.currency !== currency || !l.totalSale) continue;
      const cur = acc.get(l.category) ?? { count: 0, revenue: 0, cost: 0 };
      cur.count += 1;
      cur.revenue += l.totalSale.amountMinor;
      cur.cost += l.totalCost.amountMinor;
      acc.set(l.category, cur);
    }
  }
  const rows = CHARGE_CATEGORIES.filter((c) => acc.has(c)).map((category) => {
    const a = acc.get(category)!;
    return { category, ...aggregate(a.count, a.revenue, a.cost) };
  });
  return { rows, legacyQuotes };
}

/**
 * Freight vs local charges (documented grouping):
 * - freight: category "Flete";
 * - local:   origin, destination, local transport and storage charges;
 * - other:   customs brokerage, surcharges, insurance, taxes and additional charges.
 */
export const CHARGE_GROUP: Record<ChargeCategory, 'freight' | 'local' | 'other'> = {
  freight: 'freight',
  origin: 'local',
  destination: 'local',
  local_transport: 'local',
  storage: 'local',
  customs: 'other',
  surcharge: 'other',
  insurance: 'other',
  taxes: 'other',
  other: 'other',
};

export function freightVersusLocal(rows: readonly CategoryAggregate[]): { group: 'freight' | 'local' | 'other'; revenueMinor: number; shareBps: number | null }[] {
  const total = rows.reduce((s, r) => s + r.revenueMinor, 0);
  return (['freight', 'local', 'other'] as const).map((group) => {
    const revenue = rows.filter((r) => CHARGE_GROUP[r.category] === group).reduce((s, r) => s + r.revenueMinor, 0);
    return { group, revenueMinor: revenue, shareBps: ratioBps(revenue, total) };
  });
}

/** Open quotations (draft or sent) that are about to expire or already expired, today in Managua. */
export function validityCounts(quotes: readonly Quote[], today: string): { expiring: number; expired: number; withoutExpiry: number } {
  let expiring = 0;
  let expired = 0;
  let withoutExpiry = 0;
  for (const q of quotes) {
    if (q.status !== 'draft' && q.status !== 'sent') continue;
    const v = validityForStatus(q.status, q.details?.validUntil ?? null, today);
    if (!v) withoutExpiry += 1;
    else if (v.kind === 'expiring') expiring += 1;
    else if (v.kind === 'expired') expired += 1;
  }
  return { expiring, expired, withoutExpiry };
}

/**
 * Conversion indicators supported by the stored data:
 * - acceptance: accepted / (accepted + rejected);
 * - shipments: accepted quotations that already have a shipment.
 */
export function conversionIndicators(
  quotes: readonly Quote[],
  shipments: readonly Shipment[],
): { decided: number; accepted: number; acceptanceBps: number | null; acceptedWithShipment: number; shipmentBps: number | null } {
  const accepted = quotes.filter((q) => q.status === 'accepted');
  const decided = accepted.length + quotes.filter((q) => q.status === 'rejected').length;
  const withShipment = new Set(shipments.map((s) => s.quoteId).filter((id): id is string => !!id));
  const acceptedWithShipment = accepted.filter((q) => withShipment.has(q.id)).length;
  return {
    decided,
    accepted: accepted.length,
    acceptanceBps: ratioBps(accepted.length, decided),
    acceptedWithShipment,
    shipmentBps: ratioBps(acceptedWithShipment, accepted.length),
  };
}

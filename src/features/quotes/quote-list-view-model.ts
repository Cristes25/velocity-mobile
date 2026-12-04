import type { Observable } from '@/core/observable';
import type { QuoteRepository } from '@/data/repositories/contracts';
import { QUOTE_STATUS_LABEL, type Quote, type QuoteStatus, SERVICE_LINE_LABEL, type ServiceLine } from '@/domain/entities';
import { managuaToday, type ValidityKind, validityForStatus } from '@/domain/dates';
import { formatRelative } from '@/domain/format';
import { formatMoney } from '@/domain/money';
import { serviceSpecRows } from '@/domain/logistics';
import { formatPercentBps, priceQuote, quoteFinancials } from '@/domain/pricing';
import { quoteServiceGroup, type ServiceKey } from '@/domain/pricing-intelligence';
import type { ConnectivityState } from '@/infrastructure/network/connectivity-service';
import type { PillTone } from '@/ui/components/layout';

import { LocalDataViewModel } from '../shared/local-data-view-model';

export type QuoteFilter = 'all' | 'draft' | 'open' | 'accepted' | 'rejected';
/** Validity filter (open quotations only: drafts and sent). */
export type ValidityFilter = 'all' | 'valid' | 'expiring' | 'expired';
/** 'all' or a service group key ("sea:fcl", "land", "customs"…). */
export type ServiceFilter = 'all' | ServiceKey;

export interface QuoteListItem {
  readonly id: string;
  readonly reference: string;
  readonly customerName: string;
  readonly origin: string;
  readonly destination: string;
  readonly mode: ServiceLine;
  readonly modeLabel: string;
  /** "Marítimo · FCL"; just the mode when no service type was specified (never inferred). */
  readonly serviceLabel: string;
  readonly serviceKey: ServiceKey;
  /** Up to two key specifications, e.g. "2 × 40' HC · 28,000 kg". */
  readonly keySpecs: string | null;
  /** Native sale totals when the lines use both currencies ("US$ 3,200.00 + C$ 3,662.00"). */
  readonly currencyTotals: string | null;
  readonly status: QuoteStatus;
  readonly statusLabel: string;
  readonly statusTone: PillTone;
  readonly salePrice: string;
  readonly margin: string;
  readonly updated: string;
  readonly isLoss: boolean;
  readonly isDemoData: boolean;
  readonly pendingSync: boolean;
  /** Validity of an open quote (draft/sent); null when not applicable or no expiry date. */
  readonly validity: { readonly kind: ValidityKind; readonly label: string; readonly detail: string; readonly tone: PillTone } | null;
}

export const VALIDITY_TONE: Record<ValidityKind, PillTone> = { valid: 'positive', expiring: 'warning', expired: 'danger' };

export interface QuoteListView {
  readonly items: readonly QuoteListItem[];
  readonly filter: QuoteFilter;
  readonly validity: ValidityFilter;
  readonly service: ServiceFilter;
  readonly query: string;
  readonly total: number;
  readonly counts: Readonly<Record<QuoteFilter, number>>;
  readonly validityCounts: Readonly<Record<ValidityFilter, number>>;
  /** Only service groups that exist in the stored quotations. */
  readonly serviceOptions: readonly { readonly value: ServiceFilter; readonly label: string; readonly count: number }[];
}

export const VALIDITY_FILTER_LABEL: Record<ValidityFilter, string> = {
  all: 'Toda vigencia',
  valid: 'Vigentes',
  expiring: 'Por vencer',
  expired: 'Vencidas',
};

const SPEC_SKIP = new Set(['Servicio', 'Mercancía', 'Detalle aduanal', 'Dimensiones', 'Tiempo de tránsito estimado']);

export const QUOTE_STATUS_TONE: Record<QuoteStatus, PillTone> = {
  draft: 'neutral',
  sent: 'info',
  accepted: 'positive',
  rejected: 'danger',
};

function matches(filter: QuoteFilter, status: QuoteStatus): boolean {
  if (filter === 'all') return true;
  if (filter === 'open') return status === 'sent';
  return status === filter;
}

/** Case/accent-insensitive search over reference and customer. */
export function matchesQuery(quote: Pick<Quote, 'reference' | 'customerName'>, query: string): boolean {
  const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const q = norm(query.trim());
  return !q || norm(quote.reference).includes(q) || norm(quote.customerName).includes(q);
}

function matchesValidity(filter: ValidityFilter, item: QuoteListItem): boolean {
  return filter === 'all' || item.validity?.kind === filter;
}

function currencyTotalsOf(quote: Quote): string | null {
  try {
    const p = priceQuote(quote);
    if (p.aggregateSaleOnly || p.byCurrency.length < 2) return null;
    return p.byCurrency.map((c) => formatMoney(c.salePrice)).join(' + ');
  } catch {
    return null;
  }
}

/** Presentation mapping lives here, not in the view. */
export function toQuoteListItem(quote: Quote, nowMs: number = Date.now()): QuoteListItem {
  const financials = quoteFinancials(quote);
  const group = quoteServiceGroup(quote);
  const specs = quote.service ? serviceSpecRows(quote.service).filter((r) => !SPEC_SKIP.has(r.label)) : [];
  const validity = validityForStatus(quote.status, quote.details?.validUntil ?? null, managuaToday(new Date(nowMs)));
  return {
    id: quote.id,
    reference: quote.reference,
    customerName: quote.customerName,
    origin: quote.origin,
    destination: quote.destination,
    mode: quote.mode,
    modeLabel: SERVICE_LINE_LABEL[quote.mode],
    serviceLabel: group.serviceType ? group.label : SERVICE_LINE_LABEL[quote.mode],
    serviceKey: group.key,
    keySpecs: specs.length ? specs.slice(0, 2).map((r) => r.value).join(' · ') : null,
    currencyTotals: currencyTotalsOf(quote),
    status: quote.status,
    statusLabel: QUOTE_STATUS_LABEL[quote.status],
    statusTone: QUOTE_STATUS_TONE[quote.status],
    salePrice: financials ? formatMoney(financials.salePrice) : 'Total no disponible',
    margin: formatPercentBps(financials?.marginBps ?? null),
    updated: formatRelative(quote.updatedAt, nowMs),
    isLoss: financials !== null && financials.profit.amountMinor < 0,
    isDemoData: quote.isDemoData,
    pendingSync: quote.version !== quote.syncedVersion,
    validity: validity ? { kind: validity.kind, label: validity.label, detail: validity.detail, tone: VALIDITY_TONE[validity.kind] } : null,
  };
}

export interface QuoteListCriteria {
  readonly filter: QuoteFilter;
  readonly validity: ValidityFilter;
  readonly service: ServiceFilter;
  readonly query: string;
}

/**
 * Pure list builder (tested). Search and every filter combine; each filter's
 * counts reflect the OTHER active criteria, so the numbers shown match what
 * selecting that chip would display.
 */
export function buildQuoteListView(all: readonly Quote[], c: QuoteListCriteria, nowMs: number): QuoteListView {
  const items = all.filter((q) => matchesQuery(q, c.query)).map((q) => toQuoteListItem(q, nowMs));
  const byStatus = (f: QuoteFilter) => (i: QuoteListItem) => matches(f, i.status);
  const byService = (f: ServiceFilter) => (i: QuoteListItem) => f === 'all' || i.serviceKey === f;
  const byValidity = (f: ValidityFilter) => (i: QuoteListItem) => matchesValidity(f, i);

  const forStatus = items.filter(byService(c.service)).filter(byValidity(c.validity));
  const forValidity = items.filter(byStatus(c.filter)).filter(byService(c.service));
  const forService = items.filter(byStatus(c.filter)).filter(byValidity(c.validity));

  const services = new Map<string, { label: string; count: number }>();
  for (const q of all) {
    const g = quoteServiceGroup(q);
    if (!services.has(g.key)) services.set(g.key, { label: g.label, count: 0 });
  }
  for (const i of forService) services.get(i.serviceKey)!.count += 1;
  // A selected service that no longer exists is dropped (e.g. after the last one was deleted).
  const service: ServiceFilter = c.service === 'all' || services.has(c.service) ? c.service : 'all';
  const serviceOptions = [
    { value: 'all' as ServiceFilter, label: 'Todo servicio', count: forService.length },
    ...[...services.entries()]
      .sort((a, b) => a[1].label.localeCompare(b[1].label))
      .map(([value, v]) => ({ value: value as ServiceFilter, label: v.label, count: v.count })),
  ];

  return {
    items: items.filter(byStatus(c.filter)).filter(byService(service)).filter(byValidity(c.validity)),
    filter: c.filter,
    validity: c.validity,
    service,
    query: c.query,
    total: all.length,
    counts: {
      all: forStatus.length,
      draft: forStatus.filter(byStatus('draft')).length,
      open: forStatus.filter(byStatus('open')).length,
      accepted: forStatus.filter(byStatus('accepted')).length,
      rejected: forStatus.filter(byStatus('rejected')).length,
    },
    validityCounts: {
      all: forValidity.length,
      valid: forValidity.filter(byValidity('valid')).length,
      expiring: forValidity.filter(byValidity('expiring')).length,
      expired: forValidity.filter(byValidity('expired')).length,
    },
    serviceOptions,
  };
}

export class QuoteListViewModel extends LocalDataViewModel<QuoteListView> {
  private filter: QuoteFilter = 'all';
  private validity: ValidityFilter = 'all';
  private service: ServiceFilter = 'all';
  private query = '';

  constructor(
    private readonly quotes: QuoteRepository,
    connectivity: Observable<ConnectivityState>,
    changes: Observable<number>,
  ) {
    super(connectivity, changes);
  }

  protected async load(): Promise<QuoteListView> {
    const all = [...(await this.quotes.list())].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return buildQuoteListView(all, { filter: this.filter, validity: this.validity, service: this.service, query: this.query }, Date.now());
  }

  setFilter(filter: QuoteFilter): void {
    this.filter = filter;
    this.refresh();
  }

  setValidityFilter(validity: ValidityFilter): void {
    this.validity = validity;
    this.refresh();
  }

  setServiceFilter(service: ServiceFilter): void {
    this.service = service;
    this.refresh();
  }

  setQuery(query: string): void {
    this.query = query.slice(0, 60);
    this.refresh();
  }
}

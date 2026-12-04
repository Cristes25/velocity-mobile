import { EMPTY_QUOTE_DETAILS, type Quote, type Shipment } from '@/domain/entities';

import { buildAnalyticsView } from '../dashboard/analytics-view-model';
import { buildDashboardView } from '../dashboard/dashboard-view-model';
import { buildQuoteListView, type QuoteListCriteria } from '../quotes/quote-list-view-model';
import { logisticsRows } from '../shipments/shipment-detail-view-model';

/** Phase 4: listing filters, dashboard and analytics built from stored records only. */

const NOW = Date.parse('2026-12-03T18:00:00.000Z'); // 12:00 in Managua
const TODAY = '2026-12-03';

let n = 0;
function quote(p: Partial<Quote> = {}): Quote {
  n += 1;
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
    reference: `COT-${String(n).padStart(6, '0')}`,
    customerName: `Cliente Demo ${n}`,
    origin: 'Managua',
    destination: 'León',
    mode: 'sea',
    currency: 'USD',
    salePriceMinor: 0,
    costItems: [{ id: `c${n}`, category: 'freight', label: 'Flete', amountMinor: 30_000, saleMinor: 50_000 }],
    status: 'sent',
    notes: '',
    details: { ...EMPTY_QUOTE_DETAILS },
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    isDemoData: true,
    version: 1,
    syncedVersion: 1,
    ...p,
  };
}

const fcl: Quote['service'] = {
  freight: { mode: 'sea', service: 'fcl', containers: [{ type: '40HC', quantity: 2, note: '' }], cargoWeightKg: 28000, freeDays: 14, description: 'Demo' },
  customs: null,
};
const lcl = {
  freight: {
    mode: 'sea',
    service: 'lcl',
    packages: { quantity: 12, type: null },
    grossWeightKg: 900,
    volumeCbm: 3,
    dimensions: [],
    chargeableWm: null,
    description: 'Demo',
  },
  customs: null,
} as Quote['service'];
const until = (validUntil: string) => ({ ...EMPTY_QUOTE_DETAILS, validUntil });

const ALL: QuoteListCriteria = { filter: 'all', validity: 'all', service: 'all', query: '' };

describe('quote listing (Phase 4)', () => {
  const quotes = [
    quote({ service: fcl, details: until('2026-12-05'), customerName: 'Importadora Norte' }), // expiring
    quote({ service: fcl, details: until('2026-12-01'), status: 'draft' }), // expired
    quote({ service: lcl, details: until('2027-01-31') }), // valid
    quote({ service: null, status: 'accepted', details: until('2026-11-01') }), // historical, decided
    quote({
      mode: 'land',
      service: null,
      costItems: [
        { id: 'u', category: 'freight', label: 'Flete', amountMinor: 100, saleMinor: 200, currency: 'USD' },
        { id: 'n', category: 'customs', label: 'Trámite', amountMinor: 100, saleMinor: 300, currency: 'NIO' },
      ],
    }),
  ];

  it('shows the service type, key specs and per-currency totals without inferring services', () => {
    const items = buildQuoteListView(quotes, ALL, NOW).items;
    expect(items.map((i) => i.serviceLabel)).toEqual(['Marítimo · FCL', 'Marítimo · FCL', 'Marítimo · LCL', 'Marítimo', 'Terrestre']);
    expect(items[0]!.keySpecs).toContain("2 × 40' HC");
    expect(items[3]!.keySpecs).toBeNull();
    expect(items[4]!.currencyTotals).toBe('US$ 2.00 + C$ 3.00');
    expect(items[0]!.currencyTotals).toBeNull();
  });

  it('filters by validity, counting only what each option would show', () => {
    const v = buildQuoteListView(quotes, { ...ALL, validity: 'expiring' }, NOW);
    expect(v.items.map((i) => i.customerName)).toEqual(['Importadora Norte']);
    expect(v.validityCounts).toEqual({ all: 5, valid: 1, expiring: 1, expired: 1 });
    expect(v.counts.all).toBe(1); // status chips reflect the active validity filter
  });

  it('offers only the service types that exist and combines them with status and search', () => {
    const v = buildQuoteListView(quotes, { ...ALL, service: 'sea:fcl' }, NOW);
    expect(v.serviceOptions.map((o) => [o.value, o.count])).toEqual([
      ['all', 5],
      ['sea:fcl', 2],
      ['sea:lcl', 1],
      ['sea', 1],
      ['land', 1],
    ]);
    expect(v.items).toHaveLength(2);
    expect(buildQuoteListView(quotes, { ...ALL, service: 'sea:fcl', filter: 'draft' }, NOW).items).toHaveLength(1);
    expect(buildQuoteListView(quotes, { ...ALL, service: 'sea:fcl', query: 'norte' }, NOW).items).toHaveLength(1);
    expect(buildQuoteListView(quotes, { ...ALL, service: 'air:general' }, NOW).service).toBe('all'); // stale selection dropped
  });
});

describe('dashboard and analytics (Phase 4)', () => {
  it('counts expiring/expired quotations and quotations per service type from local records', () => {
    const quotes = [
      quote({ service: fcl, details: until('2026-12-04') }),
      quote({ service: fcl, details: until('2026-11-30') }),
      quote({ service: null, status: 'accepted', details: until('2026-11-30') }),
    ];
    const v = buildDashboardView(quotes, [], null, NOW);
    expect(v.validity).toEqual({ expiring: 1, expired: 1 });
    expect(v.services.map((s) => [s.label, s.value])).toEqual([
      ['Marítimo · FCL', 2],
      ['Marítimo · sin especificar', 1],
    ]);
    expect(buildDashboardView([], [], null, NOW).services).toEqual([]);
  });

  it('reports profitability by service and category per currency with aggregate margins', () => {
    const quotes = [
      quote({ service: fcl, costItems: [{ id: 'a', category: 'freight', label: 'Flete', amountMinor: 90_000, saleMinor: 100_000 }] }),
      quote({ service: fcl, status: 'accepted', costItems: [{ id: 'b', category: 'origin', label: 'THC', amountMinor: 5_000, saleMinor: 10_000 }] }),
      quote({ service: lcl, currency: 'NIO', costItems: [{ id: 'c', category: 'freight', label: 'Flete', amountMinor: 1_000, saleMinor: 800, currency: 'NIO' }] }),
    ];
    const accepted = quotes[1]!;
    const shipments: Shipment[] = [
      {
        id: 's',
        reference: 'ENV-1',
        quoteId: accepted.id,
        customerName: accepted.customerName,
        origin: 'Managua',
        destination: 'León',
        mode: 'sea',
        status: 'pending',
        events: [],
        evidence: [],
        version: 1,
        syncedVersion: 1,
        updatedAt: '2026-12-02T10:00:00.000Z',
        isDemoData: true,
      },
    ];
    const v = buildAnalyticsView(quotes, shipments, TODAY);

    const usd = v.currencies.find((c) => c.currency === 'USD')!;
    expect(usd.byService).toEqual([
      { key: 'sea:fcl', label: 'Marítimo · FCL', count: 2, revenue: 'US$ 1,100.00', profit: 'US$ 150.00', margin: '13.64 %', isLoss: false },
    ]);
    expect(usd.byCategory.map((r) => [r.label, r.revenue])).toEqual([
      ['Cargos de origen', 'US$ 100.00'],
      ['Flete', 'US$ 1,000.00'],
    ]);
    expect(usd.chargeMix.map((m) => [m.key, m.value])).toEqual([
      ['freight', 100_000],
      ['local', 10_000],
      ['other', 0],
    ]);
    const nio = v.currencies.find((c) => c.currency === 'NIO')!;
    expect(nio.byService[0]).toMatchObject({ label: 'Marítimo · LCL', isLoss: true }); // never mixed with USD
    expect(v.shipmentConversion).toBe('1 de 1 aceptadas ya tienen envío');
  });

  it('handles an empty portfolio', () => {
    const v = buildAnalyticsView([], [], TODAY);
    expect(v.currencies).toEqual([]);
    expect(v.validity).toEqual({ expiring: 0, expired: 0, withoutExpiry: 0 });
    expect(v.shipmentConversion).toBe('Sin cotizaciones aceptadas aún');
  });
});

describe('shipment logistics rows', () => {
  it('shows the operational snapshot and ignores malformed synced specs', () => {
    const view = logisticsRows({
      quoteReference: 'COT-ABC123',
      service: null,
      incoterm: 'FOB',
      operationType: 'import',
      commodity: 'Repuestos demo',
      transitTime: '',
      specs: [{ label: 'Peso bruto', value: '1,000 kg' }, null as never, { label: 3 } as never],
      notes: '  Coordinar cita  ',
    });
    expect(view.quoteReference).toBe('COT-ABC123');
    expect(view.rows).toEqual([
      { label: 'Operación', value: 'Importación' },
      { label: 'Incoterm', value: 'FOB' },
      { label: 'Mercancía', value: 'Repuestos demo' },
      { label: 'Peso bruto', value: '1,000 kg' },
    ]);
    expect(view.notes).toBe('Coordinar cita');
  });
});

import { EMPTY_QUOTE_DETAILS, type CostItem, type Quote, type Shipment } from '../entities';
import {
  conversionIndicators,
  freightVersusLocal,
  profitabilityByCategory,
  profitabilityByService,
  quotesByService,
  quoteServiceGroup,
  validityCounts,
} from '../pricing-intelligence';

let n = 0;
function q(over: Partial<Quote> & { lines?: CostItem[] }): Quote {
  n += 1;
  const { lines, ...rest } = over;
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
    reference: `COT-${n}`,
    customerName: 'Cliente sintético',
    origin: 'A',
    destination: 'B',
    mode: 'sea',
    currency: 'USD',
    salePriceMinor: 0,
    costItems: lines ?? [],
    status: 'sent',
    notes: '',
    details: { ...EMPTY_QUOTE_DETAILS },
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    isDemoData: true,
    version: 1,
    syncedVersion: 1,
    ...rest,
  };
}

const line = (category: NonNullable<CostItem['category']>, cost: number, sale: number, currency: 'USD' | 'NIO' = 'USD'): CostItem => ({
  id: `l${++n}`,
  category,
  label: category,
  amountMinor: cost,
  saleMinor: sale,
  currency,
});

const fcl = { freight: { mode: 'sea', service: 'fcl', containers: [], cargoWeightKg: null, freeDays: null, description: '' }, customs: null } as unknown as Quote['service'];
const lcl = { freight: { mode: 'sea', service: 'lcl', pieces: [], cargoWeightKg: null, volumeCbm: null, description: '' }, customs: null } as unknown as Quote['service'];
const RATE = { from: 'NIO' as const, to: 'USD' as const, rateMicros: 27_304, effectiveDate: '2026-12-01', source: 'Tasa sintética' };

describe('service grouping (never inferred)', () => {
  it('labels structured services and leaves historical ones unspecified', () => {
    expect(quoteServiceGroup(q({ service: fcl })).label).toBe('Marítimo · FCL');
    expect(quoteServiceGroup(q({ service: lcl })).key).toBe('sea:lcl');
    expect(quoteServiceGroup(q({ service: null })).label).toBe('Marítimo · sin especificar');
    expect(quoteServiceGroup(q({ mode: 'land', service: fcl })).key).toBe('land'); // service of another mode is ignored
    expect(quoteServiceGroup(q({ mode: 'customs' })).label).toBe('Aduana');
  });

  it('counts quotations per service type in every status', () => {
    const rows = quotesByService([q({ service: fcl }), q({ service: fcl, status: 'draft' }), q({ service: lcl }), q({})]);
    expect(rows.map((r) => [r.group.key, r.count])).toEqual([
      ['sea:fcl', 2],
      ['sea:lcl', 1],
      ['sea', 1],
    ]);
  });
});

describe('profitability by service type', () => {
  it('uses aggregate margin = Σ profit / Σ revenue, not the average of margins', () => {
    // 10 % on 1,000 and 50 % on 100 → (100 + 50) / 1,100 = 13.64 %, while the average would be 30 %.
    const rows = profitabilityByService(
      [q({ service: fcl, lines: [line('freight', 90_000, 100_000)] }), q({ service: fcl, lines: [line('freight', 5_000, 10_000)] })],
      'USD',
    ).rows;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ count: 2, revenueMinor: 110_000, costMinor: 95_000, profitMinor: 15_000, marginBps: 1364 });
  });

  it('separates FCL from LCL, keeps currencies apart and only counts committed quotations', () => {
    const quotes = [
      q({ service: fcl, lines: [line('freight', 800, 1_000)] }),
      q({ service: lcl, status: 'accepted', lines: [line('freight', 300, 400)] }),
      q({ service: fcl, status: 'draft', lines: [line('freight', 1, 999_999)] }),
      q({ service: fcl, status: 'rejected', lines: [line('freight', 1, 999_999)] }),
      q({ service: fcl, currency: 'NIO', lines: [line('freight', 10, 20, 'NIO')] }),
    ];
    const usd = profitabilityByService(quotes, 'USD').rows;
    expect(usd.map((r) => [r.group.label, r.revenueMinor, r.marginBps])).toEqual([
      ['Marítimo · FCL', 1_000, 2_000],
      ['Marítimo · LCL', 400, 2_500],
    ]);
    expect(profitabilityByService(quotes, 'NIO').rows.map((r) => r.revenueMinor)).toEqual([20]);
  });

  it('leaves out (and counts) quotations whose foreign lines have no rate', () => {
    const mixed = [line('freight', 100, 200), line('customs', 1_000, 2_000, 'NIO')];
    const res = profitabilityByService([q({ lines: mixed, exchangeRate: null }), q({ lines: mixed, exchangeRate: RATE })], 'USD');
    expect(res.excluded).toBe(1);
    expect(res.rows[0]!.count).toBe(1);
    expect(res.rows[0]!.revenueMinor).toBe(200 + 55); // C$ 20.00 × 0.027304 = US$ 0.55
  });

  it('handles empty data and zero revenue without dividing by zero', () => {
    expect(profitabilityByService([], 'USD')).toEqual({ rows: [], excluded: 0 });
    expect(profitabilityByService([q({ lines: [line('freight', 500, 0)] })], 'USD').rows[0]).toMatchObject({ marginBps: null, profitMinor: -500 });
  });
});

describe('profitability by charge category', () => {
  it('aggregates lines in their own currency with no conversion', () => {
    const quotes = [
      q({ lines: [line('freight', 700, 1_000), line('origin', 50, 100), line('customs', 1_000, 3_000, 'NIO')], exchangeRate: RATE }),
      q({ lines: [line('freight', 200, 300), line('storage', 10, 40)] }),
    ];
    const usd = profitabilityByCategory(quotes, 'USD');
    expect(usd.rows.map((r) => [r.category, r.count, r.revenueMinor, r.profitMinor])).toEqual([
      ['origin', 1, 100, 50], // document order of the categories
      ['freight', 2, 1_300, 400],
      ['storage', 1, 40, 30],
    ]);
    expect(profitabilityByCategory(quotes, 'NIO').rows.map((r) => [r.category, r.revenueMinor])).toEqual([['customs', 3_000]]);
  });

  it('skips and counts legacy quotations without per-line sale prices', () => {
    const legacy = q({ salePriceMinor: 5_000, costItems: [{ id: 'c', label: 'Transporte', amountMinor: 3_000 }] });
    const res = profitabilityByCategory([legacy], 'USD');
    expect(res).toEqual({ rows: [], legacyQuotes: 1 });
  });

  it('splits freight, local charges and other charges with shares that add up', () => {
    const rows = profitabilityByCategory(
      [q({ lines: [line('freight', 0, 6_000), line('destination', 0, 2_000), line('local_transport', 0, 1_000), line('taxes', 0, 1_000)] })],
      'USD',
    ).rows;
    expect(freightVersusLocal(rows)).toEqual([
      { group: 'freight', revenueMinor: 6_000, shareBps: 6_000 },
      { group: 'local', revenueMinor: 3_000, shareBps: 3_000 },
      { group: 'other', revenueMinor: 1_000, shareBps: 1_000 },
    ]);
    expect(freightVersusLocal([]).every((r) => r.shareBps === null)).toBe(true);
  });
});

describe('validity and conversion indicators', () => {
  it('counts expiring and expired open quotations only', () => {
    const d = (validUntil: string | null) => ({ ...EMPTY_QUOTE_DETAILS, validUntil });
    const quotes = [
      q({ status: 'draft', details: d('2026-12-05') }), // 2 days → expiring
      q({ status: 'sent', details: d('2026-12-02') }), // expired
      q({ status: 'sent', details: d('2027-01-30') }), // valid
      q({ status: 'sent', details: d(null) }),
      q({ status: 'accepted', details: d('2026-11-01') }), // decided: not counted
    ];
    expect(validityCounts(quotes, '2026-12-03')).toEqual({ expiring: 1, expired: 1, withoutExpiry: 1 });
    expect(validityCounts([], '2026-12-03')).toEqual({ expiring: 0, expired: 0, withoutExpiry: 0 });
  });

  it('measures acceptance and accepted quotations already converted to shipments', () => {
    const a1 = q({ status: 'accepted' });
    const a2 = q({ status: 'accepted' });
    const quotes = [a1, a2, q({ status: 'rejected' }), q({ status: 'sent' })];
    const shipments = [{ quoteId: a1.id }, { quoteId: null }] as unknown as Shipment[];
    expect(conversionIndicators(quotes, shipments)).toEqual({
      decided: 3,
      accepted: 2,
      acceptanceBps: 6_667,
      acceptedWithShipment: 1,
      shipmentBps: 5_000,
    });
    expect(conversionIndicators([], [])).toMatchObject({ acceptanceBps: null, shipmentBps: null });
  });
});

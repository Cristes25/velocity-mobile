import type { Quote } from '../entities';
import {
  EMPTY_DETAILS_DRAFT,
  hasLineSalePrices,
  nextQuoteStatuses,
  nextShipmentStatuses,
  normalizeDraft,
  normalizeQuote,
  parseIsoDate,
  type QuoteDraft,
  quoteToDraft,
  validateQuoteDraft,
} from '../quote-rules';

const draft: QuoteDraft = {
  customerName: '  Ferretería  El Güegüense ',
  origin: 'Managua',
  destination: 'León',
  mode: 'local',
  currency: 'NIO',
  charges: [
    { id: 'a', category: 'local_transport', label: 'Flete local', cost: '800', sale: '1,000.50' },
    { id: 'b', category: 'other', label: 'Carga y descarga', cost: '120.25', sale: '250' },
  ],
  details: EMPTY_DETAILS_DRAFT,
  notes: '',
};

describe('validateQuoteDraft', () => {
  it('normalizes text and derives the sale total from the charge lines', () => {
    const result = validateQuoteDraft(draft);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.customerName).toBe('Ferretería El Güegüense');
    expect(result.value.mode).toBe('local');
    expect(result.value.salePriceMinor).toBe(100050 + 25000);
    expect(result.value.costItems.map((c) => [c.category, c.amountMinor, c.saleMinor])).toEqual([
      ['local_transport', 80000, 100050],
      ['other', 12025, 25000],
    ]);
  });

  it('keeps every specification field optional', () => {
    const result = validateQuoteDraft(draft);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.details.incoterm).toBeNull();
    expect(result.value.details.pieces).toBeNull();
    expect(result.value.details.issueDate).toBeNull();
  });

  it('validates optional numbers and dates only when present', () => {
    const result = validateQuoteDraft({
      ...draft,
      details: { ...EMPTY_DETAILS_DRAFT, pieces: '2.5', weightKg: '1250,75', issueDate: '2026-12-10', validUntil: '2026-12-01' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.detailErrors?.pieces).toBe('Use un número entero.');
    expect(result.errors.detailErrors?.weightKg).toBeUndefined();
    expect(result.errors.detailErrors?.validUntil).toBe('La vigencia no puede ser anterior a la emisión.');
  });

  it('reports field and charge errors in Spanish', () => {
    const result = validateQuoteDraft({
      ...draft,
      customerName: ' ',
      charges: [{ id: 'x', category: 'freight', label: '', cost: '5', sale: '10' }, { id: 'y', category: 'freight', label: 'Flete', cost: '1', sale: 'abc' }],
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.customerName).toBe('Ingrese el cliente.');
    expect(result.errors.chargeErrors?.x).toBe('Describa el concepto.');
    expect(result.errors.chargeErrors?.y).toBeDefined();
  });

  it('requires at least one charge and a positive sale total', () => {
    expect(validateQuoteDraft({ ...draft, charges: [] }).ok).toBe(false);
    const zero = validateQuoteDraft({ ...draft, charges: [{ id: 'z', category: 'freight', label: 'Flete', cost: '10', sale: '0' }] });
    expect(zero.ok).toBe(false);
  });

  it('accepts real calendar dates only', () => {
    expect(parseIsoDate('2026-12-04')).toBe('2026-12-04');
    expect(parseIsoDate('2026-02-30')).toBeNull();
    expect(parseIsoDate('04/12/2026')).toBeNull();
  });
});

const legacyQuote = {
  id: 'q1',
  reference: 'COT-ABC123',
  customerName: 'Cliente Demo',
  origin: 'Managua',
  destination: 'Miami',
  mode: 'air',
  currency: 'USD',
  salePriceMinor: 420000,
  costItems: [
    { id: 'c1', label: 'Flete aéreo', amountMinor: 250000 },
    { id: 'c2', label: 'Seguro', amountMinor: 15000 },
  ],
  status: 'draft',
  notes: 'nota interna',
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  isDemoData: true,
  version: 3,
  syncedVersion: 3,
} as Quote;

describe('compatibility with quotes stored before Quote Studio', () => {
  it('upgrades a legacy quote without losing data', () => {
    const q = normalizeQuote(legacyQuote);
    expect(q.salePriceMinor).toBe(420000);
    expect(q.costItems.map((c) => c.amountMinor)).toEqual([250000, 15000]);
    expect(q.costItems.every((c) => c.category === 'freight')).toBe(true);
    expect(q.details?.incoterm).toBeNull();
    expect(q.version).toBe(3);
    expect(hasLineSalePrices(q)).toBe(false);
  });

  it('opens a legacy quote in the editor with the sale total preserved on the first line', () => {
    const { draft: d, upgraded } = quoteToDraft(legacyQuote);
    expect(upgraded).toBe(true);
    expect(d.charges[0]?.sale).toBe('4200.00');
    expect(d.charges[1]?.sale).toBe('');
    expect(d.charges[0]?.cost).toBe('2500.00');
  });

  it('upgrades drafts saved by the previous editor', () => {
    const old = {
      customerName: 'Cliente',
      origin: 'A',
      destination: 'B',
      mode: 'sea',
      currency: 'NIO',
      salePrice: '1500',
      costItems: [{ id: 'c1', label: 'Flete', amount: '900' }],
      notes: '',
    };
    const result = normalizeDraft(old, () => 'new-id');
    expect(result?.upgraded).toBe(true);
    expect(result?.draft.charges).toEqual([{ id: 'c1', category: 'freight', label: 'Flete', cost: '900', sale: '1500' }]);
    expect(result?.draft.details).toEqual(EMPTY_DETAILS_DRAFT);
    expect(normalizeDraft(null, () => 'x')).toBeNull();
  });
});

describe('status transitions', () => {
  it('only allows editing paths defined by the business flow', () => {
    expect(nextQuoteStatuses('draft')).toEqual(['sent']);
    expect(nextQuoteStatuses('accepted')).toEqual([]);
    expect(nextShipmentStatuses('delivered')).toEqual([]);
    expect(nextShipmentStatuses('pending')).toContain('in_transit');
  });
});

describe('validateQuoteDraft — Phase 2 pricing model', () => {
  const FCL_SERVICE = {
    freight: {
      mode: 'sea' as const,
      service: 'fcl' as const,
      containers: [
        { type: '40HC' as const, quantity: 2, note: '' },
        { type: '20GP' as const, quantity: 1, note: '' },
      ],
      cargoWeightKg: 30000,
      freeDays: 14,
      description: 'Carga sintética',
    },
    customs: null,
  };
  const seaDraft: QuoteDraft = {
    ...draft,
    mode: 'sea',
    currency: 'USD',
    service: FCL_SERVICE,
    charges: [
      { id: 'f', category: 'freight', label: 'Flete 40HC', cost: '1500', sale: '1850', unit: 'container', quantity: '2' },
      { id: 'k', category: 'origin', label: 'Manejo', cost: '2.35', sale: '3.10', unit: 'kg', quantity: '125.5' },
      { id: 'd', category: 'destination', label: 'Documentación', cost: '40', sale: '65' },
    ],
  };

  it('stores unit prices, quantities and exact derived totals per line', () => {
    const result = validateQuoteDraft(seaDraft);
    if (!result.ok) throw new Error(JSON.stringify(result.errors));
    expect(result.value.costItems.map((c) => [c.id, c.unit, c.quantityMilli, c.unitCostMinor, c.amountMinor, c.saleMinor, c.currency])).toEqual([
      ['f', 'container', 2000, 150_000, 300_000, 370_000, 'USD'],
      ['k', 'kg', 125_500, 235, 29_493, 38_905, 'USD'], // 125.5 × 2.35 = 294.925 → 294.93 ; × 3.10 = 389.05
      ['d', 'fixed', 1000, 4_000, 4_000, 6_500, 'USD'],
    ]);
    expect(result.value.salePriceMinor).toBe(370_000 + 38_905 + 6_500);
    expect(result.value.service).toEqual(FCL_SERVICE);
  });

  it('rejects decimals for whole units and a fixed charge with quantity other than 1', () => {
    const result = validateQuoteDraft({
      ...seaDraft,
      charges: [
        { ...seaDraft.charges[0]!, quantity: '1.5' },
        { ...seaDraft.charges[2]!, quantity: '2' },
      ],
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.chargeErrors?.f).toMatch(/entera/);
    expect(result.errors.chargeErrors?.d).toMatch(/cantidad 1/);
  });

  it('requires an explicit dated exchange rate for a line in the other currency', () => {
    const nioLine = { id: 'n', category: 'customs' as const, label: 'Trámite local', cost: '3000', sale: '3662', currency: 'NIO' as const };
    const withoutRate = validateQuoteDraft({ ...seaDraft, charges: [...seaDraft.charges, nioLine] });
    expect(withoutRate.ok).toBe(false);
    if (!withoutRate.ok) expect(withoutRate.errors.exchangeRate).toMatch('tasa USD/NIO');

    const rate = { from: 'NIO' as const, to: 'USD' as const, rateMicros: 27_304, effectiveDate: '2026-12-01', source: 'Tasa sintética de prueba' };
    const withRate = validateQuoteDraft({ ...seaDraft, charges: [...seaDraft.charges, nioLine], exchangeRate: rate });
    if (!withRate.ok) throw new Error(JSON.stringify(withRate.errors));
    // C$ 3,662.00 × 0.027304 = US$ 99.987248 → 99.99 (converted only for the quote-currency total)
    expect(withRate.value.salePriceMinor).toBe(370_000 + 38_905 + 6_500 + 9_999);
    expect(withRate.value.costItems.find((c) => c.id === 'n')).toMatchObject({ currency: 'NIO', saleMinor: 366_200 });
  });

  it('creates customs-only quotes without a freight mode', () => {
    const result = validateQuoteDraft({
      ...draft,
      mode: 'customs',
      service: { freight: null, customs: { regime: 'import', description: '' } },
      charges: [{ id: 'c', category: 'customs', label: 'Gestión aduanera', cost: '1500', sale: '2500' }],
    });
    expect(result.ok).toBe(true);
  });

  it('surfaces domain errors from the structured service', () => {
    const result = validateQuoteDraft({ ...seaDraft, mode: 'air' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.mode).toMatch(/no coincide/);
  });

  it('round-trips through quoteToDraft without changing any value', () => {
    const first = validateQuoteDraft(seaDraft);
    if (!first.ok) throw new Error('invalid fixture');
    const stored = { ...first.value, id: 'q', reference: 'COT-Q', status: 'draft', createdAt: '', updatedAt: '', isDemoData: true, version: 1, syncedVersion: 0 } as Quote;
    const { draft: again, upgraded } = quoteToDraft(stored);
    expect(upgraded).toBe(false);
    const second = validateQuoteDraft(again);
    if (!second.ok) throw new Error(JSON.stringify(second.errors));
    expect(second.value.costItems).toEqual(first.value.costItems);
    expect(second.value.service).toEqual(first.value.service);
    expect(second.value.salePriceMinor).toBe(first.value.salePriceMinor);
  });

  it('keeps Phase 2 fields in stored drafts and ignores malformed ones', () => {
    const restored = normalizeDraft(
      { ...seaDraft, charges: [{ ...seaDraft.charges[0], unit: 'bogus', currency: 'EUR' }, seaDraft.charges[1]] },
      () => 'id',
    );
    expect(restored?.draft.charges[0]).not.toHaveProperty('unit');
    expect(restored?.draft.charges[0]).not.toHaveProperty('currency');
    expect(restored?.draft.charges[1]).toMatchObject({ unit: 'kg', quantity: '125.5' });
    expect(restored?.draft.mode).toBe('sea');
    expect(restored?.draft.service).toEqual(FCL_SERVICE);
  });

  it('leaves legacy quotes without an inferred service type', () => {
    expect(normalizeQuote(legacyQuote).service).toBeNull();
    expect(normalizeQuote(legacyQuote).exchangeRate).toBeNull();
    expect(normalizeQuote(legacyQuote).costItems.every((c) => c.unit === undefined)).toBe(true);
  });
});

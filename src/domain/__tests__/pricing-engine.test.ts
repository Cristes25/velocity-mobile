import type { CostItem } from '../entities';
import {
  convert,
  type ExchangeRate,
  formatQuantity,
  InvalidAmountError,
  MAX_AMOUNT_MINOR,
  multiplyByQuantity,
  parseQuantity,
} from '../money';
import { computeDashboardMetrics } from '../metrics';
import { calculateQuoteFinancials, priceCharge, priceQuote, quoteFinancials } from '../pricing';

/** Synthetic unit-priced line with totals derived exactly as the domain does. */
function line(id: string, unit: CostItem['unit'], quantityMilli: number, unitCost: number, unitSale: number, extra: Partial<CostItem> = {}): CostItem {
  const currency = extra.currency ?? 'USD';
  return {
    id,
    label: `Concepto ${id}`,
    category: 'freight',
    unit,
    quantityMilli,
    unitCostMinor: unitCost,
    unitSaleMinor: unitSale,
    amountMinor: multiplyByQuantity({ amountMinor: unitCost, currency }, quantityMilli).amountMinor,
    saleMinor: multiplyByQuantity({ amountMinor: unitSale, currency }, quantityMilli).amountMinor,
    ...extra,
  };
}

const usd = (costItems: CostItem[], exchangeRate: ExchangeRate | null = null) => ({
  currency: 'USD' as const,
  costItems,
  salePriceMinor: 0,
  exchangeRate,
});

/** Synthetic rate for tests only (NOT an official rate). */
const NIO_TO_USD: ExchangeRate = { from: 'NIO', to: 'USD', rateMicros: 27_304, effectiveDate: '2026-12-01', source: 'Tasa sintética de prueba' };

describe('exact quantity arithmetic', () => {
  it('parses decimal quantities into thousandths and rejects unsafe input', () => {
    expect(parseQuantity('2,5', 3)).toBe(2500);
    expect(parseQuantity('125.125', 3)).toBe(125_125);
    expect(parseQuantity('3', 0)).toBe(3000);
    for (const bad of ['-1', '1e3', '1.2345', '', 'abc', '0x10']) expect(() => parseQuantity(bad, 3)).toThrow(InvalidAmountError);
    expect(() => parseQuantity('1.5', 0)).toThrow(InvalidAmountError);
    expect(formatQuantity(2500)).toBe('2.5');
    expect(formatQuantity(3000)).toBe('3');
    expect(formatQuantity(125_125)).toBe('125.125');
  });

  it('multiplies without floating-point error and rounds once, half away from zero', () => {
    // 2.5 × 1,234.57 = 3,086.425 → 3,086.43
    expect(multiplyByQuantity({ amountMinor: 123_457, currency: 'USD' }, 2500).amountMinor).toBe(308_643);
    // 125.5 kg × 2.35 = 294.925 → 294.93
    expect(multiplyByQuantity({ amountMinor: 235, currency: 'USD' }, 125_500).amountMinor).toBe(29_493);
    // 0.1 × 0.03 would be 0.0030000000000000005 in floating point; here it is exact: 0.003 → 0.00
    expect(multiplyByQuantity({ amountMinor: 3, currency: 'USD' }, 100).amountMinor).toBe(0);
    // 1.005 × 1.00 = 1.005 → 1.01 (float rounding of 1.005 would give 1.00)
    expect(multiplyByQuantity({ amountMinor: 100, currency: 'USD' }, 1005).amountMinor).toBe(101);
  });

  it('refuses results beyond the safe monetary range', () => {
    expect(() => multiplyByQuantity({ amountMinor: MAX_AMOUNT_MINOR, currency: 'USD' }, 2000)).toThrow(InvalidAmountError);
    expect(() => multiplyByQuantity({ amountMinor: 100, currency: 'USD' }, -1)).toThrow(InvalidAmountError);
  });

  it('converts currencies exactly (BigInt) with the documented rounding', () => {
    // C$ 36,620.00 × 0.027304 = US$ 999.87248 → US$ 999.87
    expect(convert({ amountMinor: 3_662_000, currency: 'NIO' }, NIO_TO_USD)).toEqual({ amountMinor: 99_987, currency: 'USD' });
    expect(() => convert({ amountMinor: 100, currency: 'USD' }, NIO_TO_USD)).not.toThrow(); // already in target currency
  });
});

describe('line pricing', () => {
  it('total = quantity × unit price; profit, margin and markup per line', () => {
    const l = priceCharge(line('c', 'container', 3000, 150_000, 185_000), 'USD');
    expect(l.totalCost.amountMinor).toBe(450_000);
    expect(l.totalSale!.amountMinor).toBe(555_000);
    expect(l.profit!.amountMinor).toBe(105_000);
    expect(l.marginBps).toBe(1892); // 105,000 / 555,000 = 18.918 %
    expect(l.markupBps).toBe(2333); // 105,000 / 450,000 = 23.333 %
    expect(l.legacy).toBe(false);
  });

  it('supports decimal quantities for kg, CBM and W/M', () => {
    const quote = priceQuote(usd([line('kg', 'kg', 240_500, 185, 260), line('wm', 'wm', 3_200, 4_500, 6_000), line('f', 'fixed', 1000, 5_000, 7_500)]));
    // 240.5 × 1.85 = 444.925 → 444.93 ; 240.5 × 2.60 = 625.30 ; 3.2 × 45 = 144 ; 3.2 × 60 = 192
    expect(quote.lines.map((l) => [l.totalCost.amountMinor, l.totalSale!.amountMinor])).toEqual([
      [44_493, 62_530],
      [14_400, 19_200],
      [5_000, 7_500],
    ]);
    expect(quote.total!.totalCost.amountMinor).toBe(44_493 + 14_400 + 5_000);
    expect(quote.total!.salePrice.amountMinor).toBe(62_530 + 19_200 + 7_500);
  });

  it('flags stored totals that disagree with quantity × unit price', () => {
    const tampered = { ...line('t', 'kg', 2000, 1000, 1500), saleMinor: 1 };
    expect(priceQuote(usd([tampered])).inconsistentLineIds).toEqual(['t']);
  });
});

describe('quote totals, ratios and edge cases', () => {
  it('margin = profit / sale and markup = profit / cost', () => {
    const f = quoteFinancials(usd([line('a', 'fixed', 1000, 80_000, 100_000)]))!;
    expect(f.profit.amountMinor).toBe(20_000);
    expect(f.marginBps).toBe(2000);
    expect(f.markupBps).toBe(2500);
  });

  it('returns null ratios for zero denominators instead of Infinity or NaN', () => {
    const zeroBoth = quoteFinancials(usd([line('z', 'fixed', 1000, 0, 0)]))!;
    expect(zeroBoth.marginBps).toBeNull();
    expect(zeroBoth.markupBps).toBeNull();
    const zeroCost = quoteFinancials(usd([line('z', 'fixed', 1000, 0, 5_000)]))!;
    expect(zeroCost.marginBps).toBe(10_000);
    expect(zeroCost.markupBps).toBeNull();
  });

  it('reports negative profit and negative margin honestly', () => {
    const f = quoteFinancials(usd([line('l', 'cbm', 2_500, 10_000, 8_000)]))!;
    expect(f.totalCost.amountMinor).toBe(25_000);
    expect(f.salePrice.amountMinor).toBe(20_000);
    expect(f.profit.amountMinor).toBe(-5_000);
    expect(f.marginBps).toBe(-2500);
    expect(f.markupBps).toBe(-2000);
  });
});

describe('currency separation', () => {
  const mixed = [line('u', 'fixed', 1000, 50_000, 70_000), line('n', 'fixed', 1000, 2_000_000, 3_662_000, { currency: 'NIO' })];

  it('keeps USD and NIO totals apart and refuses to add them without a rate', () => {
    const p = priceQuote(usd(mixed));
    expect(p.total).toBeNull();
    expect(p.missingRateFor).toEqual(['NIO']);
    expect(p.byCurrency.map((c) => [c.currency, c.totalCost.amountMinor, c.salePrice.amountMinor])).toEqual([
      ['USD', 50_000, 70_000],
      ['NIO', 2_000_000, 3_662_000],
    ]);
  });

  it('converts foreign lines line by line with the quote’s explicit, dated rate', () => {
    const p = priceQuote(usd(mixed, NIO_TO_USD));
    // C$ 20,000.00 → US$ 546.08 ; C$ 36,620.00 → US$ 999.87
    expect(p.total!.totalCost.amountMinor).toBe(50_000 + 54_608);
    expect(p.total!.salePrice.amountMinor).toBe(70_000 + 99_987);
    expect(p.byCurrency).toHaveLength(2); // native totals are still reported separately
  });

  it('accepts the rate as published (1 USD = x NIO) and divides for NIO → USD', () => {
    const published: ExchangeRate = { from: 'USD', to: 'NIO', rateMicros: 36_624_300, effectiveDate: '2026-12-01', source: 'Tasa sintética de prueba' };
    const p = priceQuote(usd(mixed, published));
    // C$ 20,000.00 / 36.6243 = US$ 546.085… → 546.09 ; C$ 36,620.00 / 36.6243 = US$ 999.882… → 999.88
    expect(p.total!.totalCost.amountMinor).toBe(50_000 + 54_609);
    expect(p.total!.salePrice.amountMinor).toBe(70_000 + 99_988);
  });

  it('ignores a rate for another pair or with an invalid value', () => {
    expect(priceQuote(usd(mixed, { ...NIO_TO_USD, from: 'USD', to: 'USD' })).total).toBeNull();
    expect(priceQuote(usd(mixed, { ...NIO_TO_USD, rateMicros: 0 })).total).toBeNull();
  });
});

describe('legacy compatibility', () => {
  it('reads Quote Studio lines (no unit) as fixed × 1 with unchanged results', () => {
    const legacyLines: CostItem[] = [
      { id: 'a', label: 'Flete', category: 'freight', amountMinor: 250_000, saleMinor: 310_000 },
      { id: 'b', label: 'Seguro', category: 'other', amountMinor: 15_000, saleMinor: 25_000 },
    ];
    const p = priceQuote({ currency: 'USD', costItems: legacyLines, salePriceMinor: 335_000 });
    expect(p.lines.every((l) => l.legacy && l.unit === 'fixed' && l.quantityMilli === 1000)).toBe(true);
    expect(p.total).toEqual(
      calculateQuoteFinancials(
        [
          { amountMinor: 250_000, currency: 'USD' },
          { amountMinor: 15_000, currency: 'USD' },
        ],
        { amountMinor: 335_000, currency: 'USD' },
      ),
    );
  });

  it('uses the stored sale total for pre-Studio quotes (no per-line sale)', () => {
    const p = priceQuote({ currency: 'NIO', costItems: [{ id: 'c1', label: 'Transporte', amountMinor: 100_000 }], salePriceMinor: 150_000 });
    expect(p.aggregateSaleOnly).toBe(true);
    expect(p.total).toEqual(calculateQuoteFinancials([{ amountMinor: 100_000, currency: 'NIO' }], { amountMinor: 150_000, currency: 'NIO' }));
  });

  it('never throws on malformed stored amounts (shown as unavailable)', () => {
    expect(quoteFinancials({ currency: 'USD', costItems: [{ id: 'x', label: 'x', amountMinor: 1.5 }], salePriceMinor: 100 })).toBeNull();
  });
});

describe('dashboard metrics with the Phase 2 model', () => {
  const base = { reference: 'COT-X', customerName: 'Cliente sintético', origin: 'A', destination: 'B', notes: '', createdAt: '', updatedAt: '2026-12-03T00:00:00.000Z', isDemoData: true, version: 1, syncedVersion: 1 };

  it('counts customs-only work and never adds currencies without the quote’s own rate', () => {
    const quotes = [
      { ...base, id: 'u', mode: 'customs' as const, status: 'sent' as const, currency: 'USD' as const, salePriceMinor: 0, costItems: [line('c', 'fixed', 1000, 8_000, 15_000)] },
      { ...base, id: 'm', mode: 'sea' as const, status: 'accepted' as const, currency: 'USD' as const, salePriceMinor: 0, exchangeRate: NIO_TO_USD, costItems: [line('n', 'fixed', 1000, 2_000_000, 3_662_000, { currency: 'NIO' })] },
      { ...base, id: 'x', mode: 'sea' as const, status: 'sent' as const, currency: 'USD' as const, salePriceMinor: 0, costItems: [line('n', 'fixed', 1000, 1, 2, { currency: 'NIO' })] }, // no rate
    ];
    const m = computeDashboardMetrics(quotes, []);
    expect(m.modes.find((x) => x.mode === 'customs')?.quotes).toBe(1);
    expect(m.totalsByCurrency).toEqual([
      // 150.00 + 999.87 (converted with quote m's rate); quote x is excluded instead of guessed.
      { currency: 'USD', salesMinor: 15_000 + 99_987, profitMinor: 7_000 + (99_987 - 54_608), marginBps: expect.any(Number), quoteCount: 2 },
    ]);
  });
});

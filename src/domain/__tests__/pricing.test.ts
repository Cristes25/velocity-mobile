import { CurrencyMismatchError, money } from '../money';
import { calculateQuoteFinancials, formatPercentBps } from '../pricing';

describe('calculateQuoteFinancials', () => {
  it('computes profit, margin and markup', () => {
    const result = calculateQuoteFinancials([money(60000, 'USD'), money(20000, 'USD')], money(100000, 'USD'));
    expect(result.totalCost.amountMinor).toBe(80000);
    expect(result.profit.amountMinor).toBe(20000);
    expect(result.marginBps).toBe(2000); // 20 %
    expect(result.markupBps).toBe(2500); // 25 %
  });

  it('returns null ratios instead of dividing by zero', () => {
    const noSale = calculateQuoteFinancials([money(500, 'USD')], money(0, 'USD'));
    expect(noSale.marginBps).toBeNull();
    const noCost = calculateQuoteFinancials([], money(500, 'USD'));
    expect(noCost.markupBps).toBeNull();
    expect(noCost.marginBps).toBe(10000);
  });

  it('reports losses as negative values', () => {
    const result = calculateQuoteFinancials([money(1200, 'NIO')], money(1000, 'NIO'));
    expect(result.profit.amountMinor).toBe(-200);
    expect(result.marginBps).toBe(-2000);
    expect(result.markupBps).toBe(-1667);
  });

  it('rejects mixed currencies', () => {
    expect(() => calculateQuoteFinancials([money(1, 'NIO')], money(1, 'USD'))).toThrow(
      CurrencyMismatchError,
    );
  });

  it('formats basis points', () => {
    expect(formatPercentBps(2050)).toBe('20.50 %');
    expect(formatPercentBps(-1667)).toBe('-16.67 %');
    expect(formatPercentBps(null)).toBe('—');
  });
});

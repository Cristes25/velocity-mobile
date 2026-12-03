import {
  add,
  convert,
  CurrencyMismatchError,
  formatMoney,
  InvalidAmountError,
  money,
  parseAmount,
  sum,
} from '../money';

describe('money', () => {
  it('parses user input into integer minor units', () => {
    expect(parseAmount('1,234.56', 'USD')).toEqual({ amountMinor: 123456, currency: 'USD' });
    expect(parseAmount('10.5', 'NIO').amountMinor).toBe(1050);
    expect(parseAmount('7', 'USD').amountMinor).toBe(700);
  });

  it('rejects invalid, negative or over-precise input', () => {
    for (const bad of ['', 'abc', '-5', '1.234', '1e3', '12..3']) {
      expect(() => parseAmount(bad, 'USD')).toThrow(InvalidAmountError);
    }
  });

  it('avoids floating point drift (0.1 + 0.2)', () => {
    const total = add(parseAmount('0.10', 'USD'), parseAmount('0.20', 'USD'));
    expect(total.amountMinor).toBe(30);
  });

  it('never adds different currencies', () => {
    expect(() => add(money(100, 'USD'), money(100, 'NIO'))).toThrow(CurrencyMismatchError);
    expect(() => sum([money(1, 'USD'), money(1, 'NIO')], 'USD')).toThrow(CurrencyMismatchError);
  });

  it('rejects non-integer and out-of-range amounts', () => {
    expect(() => money(1.5, 'USD')).toThrow(InvalidAmountError);
    expect(() => money(Number.MAX_SAFE_INTEGER, 'USD')).toThrow(InvalidAmountError);
  });

  it('converts with an explicit dated rate and rounds to minor units', () => {
    const rate = {
      from: 'USD' as const,
      to: 'NIO' as const,
      rateMicros: 36_624_300, // 36.6243 (synthetic demo value)
      effectiveDate: '2026-12-02',
      source: 'Tasa de demostración',
    };
    expect(convert(money(100, 'USD'), rate)).toEqual({ amountMinor: 3662, currency: 'NIO' });
    expect(() => convert(money(100, 'NIO'), { ...rate, from: 'USD', to: 'USD' })).toThrow(
      CurrencyMismatchError,
    );
    expect(() => convert(money(100, 'USD'), { ...rate, rateMicros: 0 })).toThrow(InvalidAmountError);
  });

  it('formats deterministically', () => {
    expect(formatMoney(money(123456789, 'USD'))).toBe('US$ 1,234,567.89');
    expect(formatMoney(money(-5, 'NIO'))).toBe('-C$ 0.05');
  });
});

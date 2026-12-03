/**
 * Money is always stored as an integer amount of minor units (centavos / cents)
 * with an explicit currency. Different currencies are never added without an
 * explicit, dated exchange rate.
 */
export type Currency = 'USD' | 'NIO';

export const CURRENCIES: readonly Currency[] = ['USD', 'NIO'];

export interface Money {
  readonly amountMinor: number;
  readonly currency: Currency;
}

/** Upper bound keeps every intermediate product (x 10_000 for basis points) inside Number.MAX_SAFE_INTEGER. */
export const MAX_AMOUNT_MINOR = 100_000_000_000; // 1.000.000.000,00

export class CurrencyMismatchError extends Error {
  constructor(a: Currency, b: Currency) {
    super(`No se pueden combinar montos en ${a} y ${b} sin una tasa de cambio.`);
    this.name = 'CurrencyMismatchError';
  }
}

export class InvalidAmountError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidAmountError';
  }
}

export function isCurrency(value: unknown): value is Currency {
  return value === 'USD' || value === 'NIO';
}

function assertSafeAmount(amountMinor: number): void {
  if (!Number.isSafeInteger(amountMinor)) {
    throw new InvalidAmountError('El monto debe ser un entero en unidades menores.');
  }
  if (Math.abs(amountMinor) > MAX_AMOUNT_MINOR) {
    throw new InvalidAmountError('El monto excede el máximo permitido.');
  }
}

export function money(amountMinor: number, currency: Currency): Money {
  assertSafeAmount(amountMinor);
  return { amountMinor, currency };
}

export function zero(currency: Currency): Money {
  return { amountMinor: 0, currency };
}

export function add(a: Money, b: Money): Money {
  if (a.currency !== b.currency) throw new CurrencyMismatchError(a.currency, b.currency);
  return money(a.amountMinor + b.amountMinor, a.currency);
}

export function subtract(a: Money, b: Money): Money {
  if (a.currency !== b.currency) throw new CurrencyMismatchError(a.currency, b.currency);
  return money(a.amountMinor - b.amountMinor, a.currency);
}

export function sum(items: readonly Money[], currency: Currency): Money {
  return items.reduce<Money>((acc, item) => add(acc, item), zero(currency));
}

/**
 * Parses user input such as "1,234.56", "1234.5" or "1234" into minor units.
 * Rejects negative values, more than two decimals, and anything non-numeric.
 */
export function parseAmount(input: string, currency: Currency): Money {
  const normalized = input.trim().replace(/,/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) {
    throw new InvalidAmountError('Ingrese un monto válido con hasta dos decimales.');
  }
  const [whole, fraction = ''] = normalized.split('.');
  const amountMinor = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return money(amountMinor, currency);
}

const SYMBOL: Record<Currency, string> = { USD: 'US$', NIO: 'C$' };

/** Deterministic formatting (no dependency on Intl support in the JS engine). */
export function formatMoney(value: Money): string {
  const negative = value.amountMinor < 0;
  const abs = Math.abs(value.amountMinor);
  const whole = Math.floor(abs / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const cents = (abs % 100).toString().padStart(2, '0');
  return `${negative ? '-' : ''}${SYMBOL[value.currency]} ${whole}.${cents}`;
}

/**
 * Exchange rate expressed as an integer in millionths (rate x 1_000_000),
 * always with the date and the source it was taken from. Rates are entered by
 * the user; the app never invents an official rate.
 */
export interface ExchangeRate {
  readonly from: Currency;
  readonly to: Currency;
  readonly rateMicros: number;
  readonly effectiveDate: string; // ISO yyyy-mm-dd
  readonly source: string;
}

export function convert(value: Money, rate: ExchangeRate): Money {
  if (value.currency === rate.to) return value;
  if (value.currency !== rate.from) throw new CurrencyMismatchError(value.currency, rate.from);
  if (!Number.isSafeInteger(rate.rateMicros) || rate.rateMicros <= 0) {
    throw new InvalidAmountError('La tasa de cambio debe ser mayor que cero.');
  }
  // Round half away from zero to the nearest minor unit.
  const raw = (value.amountMinor * rate.rateMicros) / 1_000_000;
  const rounded = Math.sign(raw) * Math.round(Math.abs(raw));
  return money(rounded, rate.to);
}

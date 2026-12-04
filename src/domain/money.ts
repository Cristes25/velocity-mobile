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

// ---------- quantities (decimal, exact) ----------

/**
 * Quantities are integers in thousandths ("milli"): 2.5 kg → 2500. Three
 * decimals cover kg, CBM and W/M; integer units simply use multiples of 1000.
 */
export const QUANTITY_SCALE = 1000;
/** 1,000,000.000 units: keeps quantity × unit price exact in BigInt and the result bounded. */
export const MAX_QUANTITY_MILLI = 1_000_000_000;

const BIG_ZERO = BigInt(0);
const BIG_SCALE = BigInt(QUANTITY_SCALE);
const BIG_TWO = BigInt(2);

/** Exact integer division rounded half away from zero (used for every monetary rounding). */
export function divRoundHalfAwayFromZero(numerator: bigint, denominator: bigint): bigint {
  if (denominator === BIG_ZERO) throw new InvalidAmountError('División entre cero.');
  const negative = numerator < BIG_ZERO !== denominator < BIG_ZERO;
  const n = numerator < BIG_ZERO ? -numerator : numerator;
  const d = denominator < BIG_ZERO ? -denominator : denominator;
  let q = n / d;
  if ((n % d) * BIG_TWO >= d) q += BigInt(1);
  return negative ? -q : q;
}

/**
 * Line total = quantity × unit price, computed EXACTLY in BigInt and rounded
 * once, half away from zero, to the minor unit. Never uses floating point.
 */
export function multiplyByQuantity(unit: Money, quantityMilli: number): Money {
  assertSafeAmount(unit.amountMinor);
  if (!Number.isSafeInteger(quantityMilli) || quantityMilli < 0 || quantityMilli > MAX_QUANTITY_MILLI) {
    throw new InvalidAmountError('La cantidad no es válida.');
  }
  const total = divRoundHalfAwayFromZero(BigInt(unit.amountMinor) * BigInt(quantityMilli), BIG_SCALE);
  if (total > BigInt(MAX_AMOUNT_MINOR) || total < -BigInt(MAX_AMOUNT_MINOR)) {
    throw new InvalidAmountError('El total del cargo excede el máximo permitido.');
  }
  return money(Number(total), unit.currency);
}

/** "2.5" / "2,5" → 2500. Rejects negatives, exponents and more decimals than allowed. */
export function parseQuantity(input: string, maxDecimals: 0 | 3): number {
  const raw = input.trim().replace(',', '.');
  const pattern = maxDecimals === 0 ? /^\d{1,7}$/ : /^\d{1,7}(\.\d{1,3})?$/;
  if (!pattern.test(raw)) {
    throw new InvalidAmountError(maxDecimals === 0 ? 'Use una cantidad entera.' : 'Use una cantidad con hasta tres decimales.');
  }
  const [whole, fraction = ''] = raw.split('.');
  const milli = Number(whole) * QUANTITY_SCALE + Number(fraction.padEnd(3, '0'));
  if (milli > MAX_QUANTITY_MILLI) throw new InvalidAmountError('La cantidad excede el máximo permitido.');
  return milli;
}

/** 2500 → "2.5"; 3000 → "3" (deterministic, no Intl). */
export function formatQuantity(quantityMilli: number): string {
  const whole = Math.trunc(quantityMilli / QUANTITY_SCALE);
  const fraction = Math.abs(quantityMilli % QUANTITY_SCALE)
    .toString()
    .padStart(3, '0')
    .replace(/0+$/, '');
  return fraction ? `${whole}.${fraction}` : String(whole);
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
  // Exact product in BigInt, then round half away from zero to the nearest minor unit.
  const rounded = divRoundHalfAwayFromZero(BigInt(value.amountMinor) * BigInt(rate.rateMicros), BigInt(1_000_000));
  if (rounded > BigInt(MAX_AMOUNT_MINOR) || rounded < -BigInt(MAX_AMOUNT_MINOR)) {
    throw new InvalidAmountError('El monto convertido excede el máximo permitido.');
  }
  return money(Number(rounded), rate.to);
}

/**
 * Converts `value` into `target` with a rate quoted in EITHER direction of the
 * pair: multiplies for from→to, divides for the inverse (to→from). Both use
 * exact BigInt arithmetic rounded half away from zero. A rate is entered the
 * way it is published (e.g. "1 USD = 36.6243 NIO") and is never re-quoted, so
 * the disclosed figure is exactly the one used.
 */
export function convertTo(value: Money, target: Currency, rate: ExchangeRate): Money {
  if (value.currency === target) return value;
  if (rate.from === value.currency && rate.to === target) return convert(value, rate);
  if (rate.from !== target || rate.to !== value.currency) throw new CurrencyMismatchError(value.currency, target);
  if (!Number.isSafeInteger(rate.rateMicros) || rate.rateMicros <= 0) {
    throw new InvalidAmountError('La tasa de cambio debe ser mayor que cero.');
  }
  const rounded = divRoundHalfAwayFromZero(BigInt(value.amountMinor) * BigInt(1_000_000), BigInt(rate.rateMicros));
  if (rounded > BigInt(MAX_AMOUNT_MINOR) || rounded < -BigInt(MAX_AMOUNT_MINOR)) {
    throw new InvalidAmountError('El monto convertido excede el máximo permitido.');
  }
  return money(Number(rounded), target);
}

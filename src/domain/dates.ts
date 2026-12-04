/**
 * Commercial dates (Phase 3). Dates are DATE-ONLY strings "YYYY-MM-DD": no
 * time, no time zone, never converted through UTC. All calendar arithmetic
 * uses Date.UTC on the date parts only, so it cannot shift by a day.
 *
 * "Today" is the calendar date in Nicaragua (IANA zone America/Managua):
 * UTC−06:00 all year, without daylight saving time since 2006. A fixed offset
 * is used deliberately: it does not depend on the Intl/ICU data available in
 * the JS engine. Tests compare it with Intl's America/Managua at day
 * boundaries.
 */

export const MANAGUA_UTC_OFFSET_MINUTES = -6 * 60;

/** Days before expiry at which a quotation is shown as "Próxima a vencer". */
export const VALIDITY_WARNING_DAYS = 3;

/** Optional expiry shortcuts (calendar days from the issue date). */
export const VALIDITY_SHORTCUT_DAYS: readonly number[] = [7, 15, 30];

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;

export function isIsoDate(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const m = ISO.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  return mo >= 1 && mo <= 12 && d >= 1 && d <= daysInMonth(y, mo);
}

function parts(iso: string): [number, number, number] {
  const m = ISO.exec(iso);
  if (!m || !isIsoDate(iso)) throw new RangeError(`Fecha no válida: ${iso}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function toIso(utcMs: number): string {
  const d = new Date(utcMs);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${String(d.getUTCFullYear()).padStart(4, '0')}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`;
}

function utcMs(iso: string): number {
  const [y, m, d] = parts(iso);
  return Date.UTC(y, m - 1, d);
}

/** Calendar date in America/Managua for an instant. */
export function managuaToday(now: Date = new Date()): string {
  return toIso(now.getTime() + MANAGUA_UTC_OFFSET_MINUTES * 60_000);
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(year: number, month: number): number {
  return [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1] ?? 0;
}

export function addDays(iso: string, days: number): string {
  return toIso(utcMs(iso) + days * DAY_MS);
}

/** Whole calendar days from `from` to `to` (negative when `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  return Math.round((utcMs(to) - utcMs(from)) / DAY_MS);
}

/** Moves a {year, month} pair by `delta` months. */
export function shiftMonth(year: number, month: number, delta: number): { year: number; month: number } {
  const index = year * 12 + (month - 1) + delta;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

export interface CalendarCell {
  readonly iso: string;
  readonly day: number;
  readonly inMonth: boolean;
}

/**
 * Month grid for a calendar view: whole weeks, Sunday first (CLDR week start
 * for Nicaragua). Includes the trailing/leading days of adjacent months.
 */
export function monthGrid(year: number, month: number): CalendarCell[][] {
  const first = Date.UTC(year, month - 1, 1);
  const lead = new Date(first).getUTCDay(); // 0 = Sunday
  const total = Math.ceil((lead + daysInMonth(year, month)) / 7) * 7;
  const weeks: CalendarCell[][] = [];
  for (let i = 0; i < total; i += 1) {
    const ms = first + (i - lead) * DAY_MS;
    const d = new Date(ms);
    const cell = { iso: toIso(ms), day: d.getUTCDate(), inMonth: d.getUTCMonth() === month - 1 };
    if (i % 7 === 0) weeks.push([]);
    weeks[weeks.length - 1]!.push(cell);
  }
  return weeks;
}

export const WEEKDAY_INITIALS = ['D', 'L', 'M', 'M', 'J', 'V', 'S'] as const;
export const WEEKDAY_NAMES = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'] as const;
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const MONTHS_SHORT = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'];

export function monthLabel(year: number, month: number): string {
  return `${MONTHS[month - 1]} de ${year}`;
}

/** "2026-12-04" → "4 de diciembre de 2026". Unparseable input is returned as is (legacy data). */
export function formatDateLong(iso: string): string {
  if (!isIsoDate(iso)) return iso;
  const [y, m, d] = parts(iso);
  return `${d} de ${MONTHS[m - 1]} de ${y}`;
}

/** "2026-12-04" → "4 dic 2026". */
export function formatDateShort(iso: string): string {
  if (!isIsoDate(iso)) return iso;
  const [y, m, d] = parts(iso);
  return `${d} ${MONTHS_SHORT[m - 1]} ${y}`;
}

/** "viernes 4 de diciembre de 2026" (accessibility labels). */
export function formatDateSpoken(iso: string): string {
  if (!isIsoDate(iso)) return iso;
  return `${WEEKDAY_NAMES[new Date(utcMs(iso)).getUTCDay()]} ${formatDateLong(iso)}`;
}

// ---------- quotation validity (derived; never stored, never changes status) ----------

export type ValidityKind = 'valid' | 'expiring' | 'expired';

export interface Validity {
  readonly kind: ValidityKind;
  readonly label: 'Vigente' | 'Próxima a vencer' | 'Vencida';
  /** Days until expiry (0 = expires today, negative = expired). */
  readonly daysLeft: number;
  readonly detail: string;
}

/**
 * A quotation is valid THROUGH the end of its expiration date in Managua:
 * it becomes "Vencida" only from the next calendar day.
 */
export function quoteValidity(validUntil: string | null | undefined, today: string, warningDays = VALIDITY_WARNING_DAYS): Validity | null {
  if (!validUntil || !isIsoDate(validUntil) || !isIsoDate(today)) return null;
  const daysLeft = daysBetween(today, validUntil);
  if (daysLeft < 0) {
    const ago = -daysLeft;
    return { kind: 'expired', label: 'Vencida', daysLeft, detail: `Venció hace ${ago} ${ago === 1 ? 'día' : 'días'}` };
  }
  if (daysLeft <= warningDays) {
    const detail = daysLeft === 0 ? 'Vence hoy' : daysLeft === 1 ? 'Vence mañana' : `Vence en ${daysLeft} días`;
    return { kind: 'expiring', label: 'Próxima a vencer', daysLeft, detail };
  }
  return { kind: 'valid', label: 'Vigente', daysLeft, detail: `Vigente hasta el ${formatDateShort(validUntil)}` };
}

/**
 * Validity is shown only while the quotation is still open (draft or sent).
 * Accepted, rejected or converted quotations keep their commercial status.
 */
export function validityForStatus(status: string, validUntil: string | null | undefined, today: string): Validity | null {
  return status === 'draft' || status === 'sent' ? quoteValidity(validUntil, today) : null;
}

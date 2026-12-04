import {
  addDays,
  daysBetween,
  daysInMonth,
  formatDateLong,
  formatDateShort,
  formatDateSpoken,
  isIsoDate,
  isLeapYear,
  managuaToday,
  monthGrid,
  quoteValidity,
  shiftMonth,
  validityForStatus,
} from '../dates';

/** Reference implementation through the platform's IANA database. */
function intlManagua(instant: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Managua', year: 'numeric', month: '2-digit', day: '2-digit' }).format(instant);
}

describe('date-only values', () => {
  it('accepts only real calendar dates', () => {
    expect(isIsoDate('2026-12-04')).toBe(true);
    expect(isIsoDate('2028-02-29')).toBe(true);
    expect(isIsoDate('2026-02-29')).toBe(false);
    expect(isIsoDate('2026-04-31')).toBe(false);
    expect(isIsoDate('2026-13-01')).toBe(false);
    expect(isIsoDate('04/12/2026')).toBe(false);
    expect(isIsoDate(20261204)).toBe(false);
  });

  it('handles leap years, including century rules', () => {
    expect([2024, 2028, 2000].every(isLeapYear)).toBe(true);
    expect([2026, 2100, 1900].some(isLeapYear)).toBe(false);
    expect(daysInMonth(2028, 2)).toBe(29);
    expect(daysInMonth(2026, 2)).toBe(28);
    expect(daysInMonth(2100, 2)).toBe(28);
  });

  it('adds days across month, year and leap-day boundaries', () => {
    expect(addDays('2026-12-25', 7)).toBe('2027-01-01');
    expect(addDays('2026-12-04', 30)).toBe('2027-01-03');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2028-02-29', 1)).toBe('2028-03-01');
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
    expect(addDays('2026-03-31', 15)).toBe('2026-04-15');
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
    expect(daysBetween('2026-12-31', '2027-01-01')).toBe(1);
    expect(daysBetween('2028-02-01', '2028-03-01')).toBe(29);
  });

  it('moves months across years', () => {
    expect(shiftMonth(2026, 12, 1)).toEqual({ year: 2027, month: 1 });
    expect(shiftMonth(2027, 1, -1)).toEqual({ year: 2026, month: 12 });
    expect(shiftMonth(2026, 6, -18)).toEqual({ year: 2024, month: 12 });
  });

  it('builds Sunday-first month grids made of whole weeks', () => {
    const dec = monthGrid(2026, 12); // 1 Dec 2026 is a Tuesday
    expect(dec[0]!.map((c) => c.iso)).toEqual(['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']);
    expect(dec.every((w) => w.length === 7)).toBe(true);
    expect(dec.flat().filter((c) => c.inMonth)).toHaveLength(31);
    const feb = monthGrid(2028, 2);
    expect(feb.flat().filter((c) => c.inMonth).map((c) => c.day).pop()).toBe(29);
  });

  it('formats dates in readable Spanish without touching the time zone', () => {
    expect(formatDateLong('2026-12-04')).toBe('4 de diciembre de 2026');
    expect(formatDateShort('2027-01-03')).toBe('3 ene 2027');
    expect(formatDateSpoken('2026-12-04')).toBe('viernes 4 de diciembre de 2026');
    expect(formatDateLong('pendiente')).toBe('pendiente'); // legacy text is shown as stored
  });
});

describe('Nicaragua time zone (America/Managua, UTC−06:00, no DST)', () => {
  it.each([
    '2026-12-04T05:59:59Z', // still 3 Dec in Managua
    '2026-12-04T06:00:00Z', // 4 Dec starts
    '2026-12-31T23:30:00Z', // 31 Dec in Managua
    '2027-01-01T05:59:00Z', // still 31 Dec in Managua
    '2027-01-01T06:00:00Z',
    '2028-02-29T03:00:00Z', // 28 Feb in Managua
    '2026-03-08T08:00:00Z', // US DST change: Managua does not move
    '2026-11-01T07:00:00Z',
  ])('matches Intl America/Managua at %s', (iso) => {
    const instant = new Date(iso);
    expect(managuaToday(instant)).toBe(intlManagua(instant));
  });

  it('does not depend on the device time zone', () => {
    expect(managuaToday(new Date('2026-12-04T05:59:59Z'))).toBe('2026-12-03');
    expect(managuaToday(new Date('2026-12-04T06:00:00Z'))).toBe('2026-12-04');
  });
});

describe('quotation validity', () => {
  const today = '2026-12-04';

  it('is valid through the END of the expiry date', () => {
    expect(quoteValidity('2026-12-04', today)).toMatchObject({ kind: 'expiring', detail: 'Vence hoy', daysLeft: 0 });
    expect(quoteValidity('2026-12-03', today)).toMatchObject({ kind: 'expired', label: 'Vencida', detail: 'Venció hace 1 día' });
  });

  it('warns within the configurable threshold (default 3 days)', () => {
    expect(quoteValidity('2026-12-05', today)?.detail).toBe('Vence mañana');
    expect(quoteValidity('2026-12-07', today)).toMatchObject({ kind: 'expiring', label: 'Próxima a vencer', detail: 'Vence en 3 días' });
    expect(quoteValidity('2026-12-08', today)).toMatchObject({ kind: 'valid', label: 'Vigente', detail: 'Vigente hasta el 8 dic 2026' });
    expect(quoteValidity('2026-12-08', today, 5)?.kind).toBe('expiring');
  });

  it('counts across year boundaries', () => {
    expect(quoteValidity('2027-01-02', '2026-12-31')?.daysLeft).toBe(2);
    expect(quoteValidity('2026-12-25', '2027-01-01')?.detail).toBe('Venció hace 7 días');
  });

  it('returns nothing for missing or legacy free-text dates', () => {
    expect(quoteValidity(null, today)).toBeNull();
    expect(quoteValidity('', today)).toBeNull();
    expect(quoteValidity('31/12/2026', today)).toBeNull();
  });

  it('never applies to accepted or rejected quotations (status is kept)', () => {
    expect(validityForStatus('draft', '2026-12-01', today)?.kind).toBe('expired');
    expect(validityForStatus('sent', '2026-12-05', today)?.kind).toBe('expiring');
    expect(validityForStatus('accepted', '2026-12-01', today)).toBeNull();
    expect(validityForStatus('rejected', '2026-12-01', today)).toBeNull();
  });
});

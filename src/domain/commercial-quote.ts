import { type BillingUnit } from './charges';
import {
  CHARGE_CATEGORIES,
  CHARGE_CATEGORY_LABEL,
  OPERATION_TYPE_LABEL,
  PAYMENT_TERMS_LABEL,
  type Quote,
  SERVICE_LINE_LABEL,
  type ServiceLine,
} from './entities';
import { isValidServiceCombination, serviceSpecRows, serviceSummaryLabel, serviceTypeLabel } from './logistics';
import { CURRENCIES, type Currency, formatMoney, formatQuantity, type Money, money } from './money';
import { type PricedCharge, priceQuote, usableRate } from './pricing';
import { normalizeQuote } from './quote-rules';

/**
 * Commercial export DTO — the ONLY data that may leave the app in a client
 * document. It is built field by field from an explicit allow-list; internal
 * costs, supplier rates, profit, margin, markup, internal notes, sync/version
 * metadata, ids and any credential are structurally absent.
 */
export interface CommercialQuote {
  readonly code: string;
  readonly issueDate: string;
  readonly validUntil: string | null;
  readonly customerName: string;
  readonly contactName: string | null;
  readonly salesExecutive: string | null;
  readonly currency: Currency;
  readonly currencyLabel: string;
  readonly service: {
    /** Full summary, e.g. "Marítimo · FCL · Contenedor completo + Aduana". */
    readonly modeLabel: string;
    /** "Marítimo", "Aduana"… */
    readonly transportMode: string;
    /** "FCL · Contenedor completo"; null when not specified (never inferred). */
    readonly serviceType: string | null;
    readonly operationLabel: string | null;
    readonly origin: string;
    readonly destination: string;
    readonly incoterm: string | null;
    readonly paymentTerms: string | null;
  };
  readonly specs: readonly { readonly label: string; readonly value: string }[];
  readonly sections: readonly {
    readonly title: string;
    readonly lines: readonly CommercialLine[];
    /** Per currency, never added across currencies ("US$ 250.00 + C$ 1,200.00"). */
    readonly subtotal: string;
  }[];
  /** Native totals, one per currency used by the lines. */
  readonly totals: readonly { readonly currency: Currency; readonly currencyLabel: string; readonly amount: string }[];
  /** Total in the quote currency (converted with the disclosed rate when needed), or the per-currency list. */
  readonly total: string;
  /** Total in the quote currency; null only when lines in another currency lack a rate. */
  readonly totalMinor: number | null;
  /** Disclosure of the explicit exchange rate used for lines in the other currency. */
  readonly exchangeNote: string | null;
  readonly terms: string | null;
  /** Standard exclusions printed with the conditions. */
  readonly exclusions: readonly string[];
  readonly isDemoData: boolean;
}

/** One printed charge line: only client-facing sale values, in the line's own currency. */
export interface CommercialLine {
  readonly concept: string;
  /** Billing unit ("Contenedor", "kg"…); null for quotes created before unit pricing. */
  readonly unit: string | null;
  readonly quantity: string | null;
  readonly unitPrice: string | null;
  readonly amount: string;
}

/** Unit names as printed for the client. */
export const COMMERCIAL_UNIT_LABEL: Record<BillingUnit, string> = {
  fixed: 'Cargo fijo',
  shipment: 'Embarque',
  container: 'Contenedor',
  transport_unit: 'Unidad de transporte',
  kg: 'kg',
  cbm: 'CBM',
  wm: 'W/M',
  pallet: 'Pallet',
  package: 'Bulto',
  day: 'Día',
};

/** Generic exclusions (no amounts, no tariffs). */
export const STANDARD_EXCLUSIONS: readonly string[] = [
  'Impuestos, derechos arancelarios y tasas que no estén detallados como cargo en esta cotización.',
  'Almacenajes, demoras (demurrage / detention) y estadías posteriores a los días libres indicados.',
  'Inspecciones extraordinarias, seguros no solicitados y servicios no descritos en el detalle de cargos.',
];

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** "2026-12-04" → "4 de diciembre de 2026" (no Intl dependency). */
export function formatLongDate(isoDate: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate);
  if (!m) return isoDate;
  return `${Number(m[3])} de ${MONTHS[Number(m[2]) - 1]} de ${m[1]}`;
}

const CURRENCY_LABEL: Record<Currency, string> = { USD: 'Dólares estadounidenses (USD)', NIO: 'Córdobas (NIO)' };

const DEFAULT_TERMS =
  'Tarifas sujetas a disponibilidad de espacio y equipo al momento de la reserva. Precios válidos hasta la fecha de vigencia indicada.';

function show(value: string | null | undefined): string | null {
  const v = value?.trim();
  return v ? v : null;
}

function number(value: number | null | undefined, unit: string): string | null {
  if (value === null || value === undefined) return null;
  const [whole, fraction] = String(value).split('.');
  const grouped = (whole ?? '0').replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${grouped}${fraction ? `.${fraction}` : ''} ${unit}`;
}

/**
 * Specification rows; empty fields are omitted, never printed blank. Quotes
 * with a structured service use it; older quotes keep their free-text fields.
 */
export function quoteSpecRows(input: Quote): { label: string; value: string }[] {
  const q = normalizeQuote(input);
  const d = q.details!;
  if (q.service) {
    const rows = serviceSpecRows(q.service);
    const commodity = show(d.commodity);
    if (commodity && !rows.some((r) => r.label === 'Mercancía')) rows.splice(Math.min(1, rows.length), 0, { label: 'Mercancía', value: commodity });
    const transit = show(d.transitTime);
    if (transit) rows.push({ label: 'Tiempo de tránsito estimado', value: transit });
    return rows;
  }
  const rows: { label: string; value: string | null }[] = [
    { label: 'Mercancía', value: show(d.commodity) },
    { label: 'Piezas', value: d.pieces === null ? null : `${d.pieces}${d.packageType ? ` ${d.packageType}` : ''}` },
    { label: 'Peso bruto', value: number(d.weightKg, 'kg') },
    { label: 'Volumen', value: number(d.volumeM3, 'm³') },
    { label: 'Dimensiones', value: show(d.dimensions) },
    { label: modeEquipmentLabel(q.mode), value: show(d.equipment) },
    { label: 'Tiempo de tránsito estimado', value: show(d.transitTime) },
    { label: q.mode === 'sea' ? 'Días libres en destino' : 'Días libres / estadía', value: d.freeDays === null ? null : `${d.freeDays} días` },
  ];
  return rows.filter((r): r is { label: string; value: string } => r.value !== null);
}

export function modeEquipmentLabel(mode: ServiceLine): string {
  if (mode === 'sea') return 'Equipo / contenedor';
  if (mode === 'air') return 'Tipo de carga';
  if (mode === 'customs') return 'Tipo de trámite';
  return 'Tipo de unidad';
}

/** Printed line: description, unit, quantity, unit SALE price and total SALE price. Never costs. */
function commercialLine(line: PricedCharge): CommercialLine {
  const sale = line.totalSale!;
  const amount = sale.amountMinor === 0 ? 'Incluido' : formatMoney(sale);
  if (line.legacy) return { concept: line.label, unit: null, quantity: null, unitPrice: null, amount };
  return {
    concept: line.label,
    unit: COMMERCIAL_UNIT_LABEL[line.unit],
    quantity: formatQuantity(line.quantityMilli),
    unitPrice: line.unitSale ? formatMoney(line.unitSale) : null,
    amount,
  };
}

function formatRate(rateMicros: number): string {
  return `${Math.floor(rateMicros / 1_000_000)}.${String(rateMicros % 1_000_000).padStart(6, '0')}`;
}

/** Amounts in different currencies are listed side by side, never added. */
function perCurrency(amounts: readonly Money[]): string {
  const totals = new Map<Currency, number>();
  for (const a of amounts) totals.set(a.currency, (totals.get(a.currency) ?? 0) + a.amountMinor);
  return [...totals.entries()].map(([c, v]) => formatMoney(money(v, c))).join(' + ');
}

export function toCommercialQuote(input: Quote, today: string): CommercialQuote {
  const q = normalizeQuote(input);
  const d = q.details!;
  const fmt = (minor: number) => formatMoney({ amountMinor: minor, currency: q.currency });

  const pricing = priceQuote(q);
  let sections: CommercialQuote['sections'];
  let totals: CommercialQuote['totals'];
  let totalMinor: number | null;
  let total: string;
  let exchangeNote: string | null = null;
  if (!pricing.aggregateSaleOnly) {
    // Lines and subtotals in each line's OWN currency (quantity × unit price adds
    // up on the page); currencies are totalled separately. A single total in the
    // quote currency exists only with the quote's explicit, disclosed rate.
    sections = CHARGE_CATEGORIES.map((category) => {
      const lines = pricing.lines.filter((l) => l.category === category);
      return {
        title: CHARGE_CATEGORY_LABEL[category],
        lines: lines.map(commercialLine),
        subtotal: perCurrency(lines.map((l) => l.totalSale!)),
      };
    }).filter((s) => s.lines.length > 0);
    totals = CURRENCIES.flatMap((currency) => {
      const own = pricing.lines.filter((l) => l.currency === currency);
      if (own.length === 0) return [];
      const sum = own.reduce((acc, l) => acc + l.totalSale!.amountMinor, 0);
      return [{ currency, currencyLabel: CURRENCY_LABEL[currency], amount: formatMoney(money(sum, currency)) }];
    });
    totalMinor = pricing.total?.salePrice.amountMinor ?? null;
    total = totalMinor === null ? perCurrency(pricing.lines.map((l) => l.totalSale!)) : fmt(totalMinor);
    const foreign = [...new Set(pricing.lines.map((l) => l.currency).filter((c) => c !== q.currency))];
    const rate = foreign.length === 1 ? usableRate(q.exchangeRate, foreign[0]!, q.currency) : null;
    if (rate) {
      exchangeNote = `Total en ${q.currency}: los montos en ${foreign[0]} se convierten línea por línea con la tasa 1 ${rate.from} = ${formatRate(rate.rateMicros)} ${rate.to} del ${formatLongDate(rate.effectiveDate)} (fuente: ${rate.source}).`;
    }
  } else {
    // Quote created before per-line sale prices: show only the agreed total.
    totalMinor = q.salePriceMinor;
    total = fmt(q.salePriceMinor);
    totals = [{ currency: q.currency, currencyLabel: CURRENCY_LABEL[q.currency], amount: total }];
    sections = [
      {
        title: 'Servicio logístico',
        lines: [{ concept: `Servicio logístico integral · ${SERVICE_LINE_LABEL[q.mode] ?? ''}`, unit: null, quantity: null, unitPrice: null, amount: fmt(q.salePriceMinor) }],
        subtotal: fmt(q.salePriceMinor),
      },
    ];
  }

  return {
    code: q.reference,
    issueDate: formatLongDate(d.issueDate ?? today),
    validUntil: d.validUntil ? formatLongDate(d.validUntil) : null,
    customerName: q.customerName,
    contactName: show(d.contactName),
    salesExecutive: show(d.salesExecutive),
    currency: q.currency,
    currencyLabel: CURRENCY_LABEL[q.currency],
    service: {
      modeLabel: serviceSummaryLabel(q.mode, q.service),
      transportMode: SERVICE_LINE_LABEL[q.service?.freight?.mode ?? q.mode],
      serviceType:
        q.service?.freight && isValidServiceCombination(q.service.freight.mode, q.service.freight.service)
          ? serviceTypeLabel(q.service.freight.mode, q.service.freight.service)
          : null,
      operationLabel: d.operationType ? OPERATION_TYPE_LABEL[d.operationType] : null,
      origin: q.origin,
      destination: q.destination,
      incoterm: d.incoterm,
      paymentTerms: d.paymentTerms ? PAYMENT_TERMS_LABEL[d.paymentTerms] : null,
    },
    specs: quoteSpecRows(q),
    sections,
    totals,
    total,
    totalMinor,
    exchangeNote,
    terms: show(d.terms) ?? DEFAULT_TERMS,
    exclusions: STANDARD_EXCLUSIONS,
    isDemoData: q.isDemoData,
  };
}

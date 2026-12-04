import {
  CHARGE_CATEGORIES,
  type ChargeCategory,
  type CostItem,
  EMPTY_QUOTE_DETAILS,
  INCOTERMS,
  type Incoterm,
  type OperationType,
  type PaymentTerms,
  type Quote,
  type QuoteDetails,
  type QuoteStatus,
  isServiceLine,
  type ServiceLine,
  type ShipmentStatus,
} from './entities';
import { BILLING_UNIT_RULES, type BillingUnit, CONCEPT_ID_PATTERN, isBillingUnit } from './charges';
import type { QuoteService } from './logistics';
import {
  type Currency,
  type ExchangeRate,
  formatQuantity,
  InvalidAmountError,
  isCurrency,
  multiplyByQuantity,
  parseAmount,
  parseQuantity,
} from './money';
import { hasUnitPricing, priceQuote } from './pricing';
import { type ValidationIssue, validateQuoteDomain } from './quote-validation';
import { formKeyForPath, normalizeServiceForm, parseServiceForm, type ServiceForm, serviceFormFromService } from './service-form';

/**
 * Exchange rate as typed in the Quote Builder: córdobas per US dollar, the way
 * the rate is published in Nicaragua ("1 USD = 36.6243 NIO"), with its date and
 * source. The app never supplies a rate.
 */
export interface RateForm {
  readonly rate: string;
  readonly date: string;
  readonly source: string;
}

export const EMPTY_RATE_FORM: RateForm = { rate: '', date: '', source: '' };

/**
 * One editable charge line: amounts are strings until validated.
 * `cost` / `sale` are UNIT prices; the line total is quantity × unit price.
 * With the defaults (fixed charge, quantity 1) they equal the line total, which
 * is exactly how the editor behaved before Phase 2.
 */
export interface ChargeDraft {
  readonly id: string;
  readonly category: ChargeCategory;
  readonly label: string;
  /** Internal unit cost. */
  readonly cost: string;
  /** Unit price offered to the client. */
  readonly sale: string;
  /** Default: 'fixed'. */
  readonly unit?: BillingUnit;
  /** Default: "1". Decimals allowed only for kg, CBM and W/M. */
  readonly quantity?: string;
  /** Default: the quote currency. */
  readonly currency?: Currency;
  readonly conceptId?: string | null;
}

/** Specification fields as typed (strings); every one is optional. */
export interface QuoteDetailsDraft {
  readonly contactName: string;
  readonly salesExecutive: string;
  readonly issueDate: string;
  readonly validUntil: string;
  readonly operationType: OperationType | '';
  readonly incoterm: Incoterm | '';
  readonly paymentTerms: PaymentTerms | '';
  readonly equipment: string;
  readonly transitTime: string;
  readonly commodity: string;
  readonly pieces: string;
  readonly packageType: string;
  readonly weightKg: string;
  readonly volumeM3: string;
  readonly dimensions: string;
  readonly freeDays: string;
  readonly terms: string;
}

/** Raw form values as typed by the user. */
export interface QuoteDraft {
  readonly customerName: string;
  readonly origin: string;
  readonly destination: string;
  readonly mode: ServiceLine;
  readonly currency: Currency;
  readonly charges: readonly ChargeDraft[];
  readonly details: QuoteDetailsDraft;
  readonly notes: string;
  /** Structured service spec, already typed (used when `serviceForm` is absent). */
  readonly service?: QuoteService | null;
  readonly exchangeRate?: ExchangeRate | null;
  /** Quote Builder form of the service spec; takes precedence over `service`. */
  readonly serviceForm?: ServiceForm | null;
  /** Quote Builder form of the USD/NIO rate; when any field is filled it replaces `exchangeRate`. */
  readonly rateForm?: RateForm | null;
}

type DetailErrorKey = 'issueDate' | 'validUntil' | 'pieces' | 'weightKg' | 'volumeM3' | 'freeDays' | 'incoterm';

export type QuoteDraftErrors = Partial<
  Record<'customerName' | 'origin' | 'destination' | 'charges' | 'mode' | 'currency' | 'service' | 'exchangeRate', string>
> & {
  readonly chargeErrors?: Readonly<Record<string, string>>;
  readonly detailErrors?: Readonly<Partial<Record<DetailErrorKey, string>>>;
  /**
   * Service issues. With a `serviceForm`: keyed by form field/row
   * ("weightKg", "containers.<rowId>.quantity"); otherwise by domain path.
   */
  readonly serviceErrors?: Readonly<Record<string, string>>;
  readonly rateErrors?: Readonly<Partial<Record<keyof RateForm, string>>>;
};

export interface ValidQuoteInput {
  readonly customerName: string;
  readonly origin: string;
  readonly destination: string;
  readonly mode: ServiceLine;
  readonly currency: Currency;
  readonly salePriceMinor: number;
  readonly costItems: CostItem[];
  readonly details: QuoteDetails;
  readonly notes: string;
  /** Optional for callers written before Phase 2 (absent = not specified). */
  readonly service?: QuoteService | null;
  readonly exchangeRate?: ExchangeRate | null;
}

const MAX_TEXT = 80;
const MAX_LONG = 500;
const MAX_CHARGES = 30;

export const EMPTY_DETAILS_DRAFT: QuoteDetailsDraft = {
  contactName: '',
  salesExecutive: '',
  issueDate: '',
  validUntil: '',
  operationType: '',
  incoterm: '',
  paymentTerms: '',
  equipment: '',
  transitTime: '',
  commodity: '',
  pieces: '',
  packageType: '',
  weightKg: '',
  volumeM3: '',
  dimensions: '',
  freeDays: '',
  terms: '',
};

function cleanText(value: unknown, max = MAX_TEXT): string {
  if (typeof value !== 'string') return '';
  // Strip control characters; keep accents and ordinary punctuation.
  return value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

function cleanMultiline(value: unknown, max = MAX_LONG): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, max);
}

function requiredText(value: string, label: string): { value: string; error?: string } {
  const cleaned = cleanText(value, MAX_TEXT + 1);
  if (!cleaned) return { value: cleaned, error: `Ingrese ${label}.` };
  if (cleaned.length > MAX_TEXT) return { value: cleaned, error: `Máximo ${MAX_TEXT} caracteres.` };
  return { value: cleaned };
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Validates a calendar date typed as AAAA-MM-DD. */
export function parseIsoDate(value: string): string | null {
  const m = ISO_DATE.exec(value.trim());
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  return value.trim();
}

function optionalNumber(value: string, opts: { integer: boolean; max: number }): { value: number | null; error?: string } {
  const raw = value.trim().replace(',', '.');
  if (!raw) return { value: null };
  const pattern = opts.integer ? /^\d{1,7}$/ : /^\d{1,7}(\.\d{1,3})?$/;
  if (!pattern.test(raw)) return { value: null, error: opts.integer ? 'Use un número entero.' : 'Use un número (hasta 3 decimales).' };
  const n = Number(raw);
  if (n > opts.max) return { value: null, error: `Máximo ${opts.max}.` };
  return { value: n };
}

function validateDetails(d: QuoteDetailsDraft): { value: QuoteDetails; errors: Partial<Record<DetailErrorKey, string>> } {
  const errors: Partial<Record<DetailErrorKey, string>> = {};
  const issue = d.issueDate.trim() ? parseIsoDate(d.issueDate) : null;
  if (d.issueDate.trim() && !issue) errors.issueDate = 'Use el formato AAAA-MM-DD.';
  const valid = d.validUntil.trim() ? parseIsoDate(d.validUntil) : null;
  if (d.validUntil.trim() && !valid) errors.validUntil = 'Use el formato AAAA-MM-DD.';
  if (issue && valid && valid < issue) errors.validUntil = 'La vigencia no puede ser anterior a la emisión.';
  const pieces = optionalNumber(d.pieces, { integer: true, max: 1_000_000 });
  const weight = optionalNumber(d.weightKg, { integer: false, max: 1_000_000 });
  const volume = optionalNumber(d.volumeM3, { integer: false, max: 100_000 });
  const freeDays = optionalNumber(d.freeDays, { integer: true, max: 365 });
  if (pieces.error) errors.pieces = pieces.error;
  if (weight.error) errors.weightKg = weight.error;
  if (volume.error) errors.volumeM3 = volume.error;
  if (freeDays.error) errors.freeDays = freeDays.error;
  return {
    errors,
    value: {
      contactName: cleanText(d.contactName),
      salesExecutive: cleanText(d.salesExecutive),
      issueDate: issue,
      validUntil: valid,
      operationType: d.operationType || null,
      incoterm: (INCOTERMS as readonly string[]).includes(d.incoterm) ? (d.incoterm as Incoterm) : null,
      paymentTerms: d.paymentTerms || null,
      equipment: cleanText(d.equipment),
      transitTime: cleanText(d.transitTime),
      commodity: cleanText(d.commodity, 120),
      pieces: pieces.value,
      packageType: cleanText(d.packageType),
      weightKg: weight.value,
      volumeM3: volume.value,
      dimensions: cleanText(d.dimensions, 120),
      freeDays: freeDays.value,
      terms: cleanMultiline(d.terms),
    },
  };
}

const RATE_PATTERN = /^\d{1,4}(\.\d{1,6})?$/;

/** Parses the typed rate. All fields blank → no rate (null) without errors. */
export function parseRateForm(form: RateForm | null | undefined): { rate: ExchangeRate | null; errors: Partial<Record<keyof RateForm, string>> } {
  const errors: Partial<Record<keyof RateForm, string>> = {};
  if (!form || (!form.rate.trim() && !form.date.trim() && !form.source.trim())) return { rate: null, errors };
  const raw = form.rate.trim().replace(',', '.');
  let rateMicros = 0;
  if (!RATE_PATTERN.test(raw)) errors.rate = 'Indique cuántos córdobas equivalen a 1 USD (hasta 6 decimales).';
  else {
    const [whole, frac = ''] = raw.split('.');
    rateMicros = Number(whole) * 1_000_000 + Number(frac.padEnd(6, '0'));
    if (rateMicros <= 0) errors.rate = 'La tasa debe ser mayor que cero.';
  }
  const date = parseIsoDate(form.date);
  if (!date) errors.date = 'Seleccione la fecha de la tasa.';
  const source = cleanText(form.source);
  if (!source) errors.source = 'Indique la fuente de la tasa.';
  if (Object.keys(errors).length > 0) return { rate: null, errors };
  return { rate: { from: 'USD', to: 'NIO', rateMicros, effectiveDate: date!, source }, errors };
}

/** Typed service spec of a draft: the Builder form when present, else the stored spec. */
export function draftService(draft: QuoteDraft): { service: QuoteService | null; errors: Record<string, string> } {
  if (!draft.serviceForm) return { service: draft.service ?? null, errors: {} };
  return parseServiceForm(draft.serviceForm, draft.mode);
}

/** Exchange rate of a draft: the typed rate when filled, else the stored one. */
export function draftRate(draft: QuoteDraft): { rate: ExchangeRate | null; errors: Partial<Record<keyof RateForm, string>> } {
  const typed = parseRateForm(draft.rateForm);
  const filled = !!draft.rateForm && (draft.rateForm.rate.trim() !== '' || draft.rateForm.date.trim() !== '' || draft.rateForm.source.trim() !== '');
  return filled ? typed : { rate: draft.exchangeRate ?? null, errors: {} };
}

export function validateQuoteDraft(
  draft: QuoteDraft,
): { ok: true; value: ValidQuoteInput } | { ok: false; errors: QuoteDraftErrors } {
  const errors: Record<string, string> = {};
  const chargeErrors: Record<string, string> = {};

  const customer = requiredText(draft.customerName, 'el cliente');
  const origin = requiredText(draft.origin, 'el origen');
  const destination = requiredText(draft.destination, 'el destino');
  if (customer.error) errors.customerName = customer.error;
  if (origin.error) errors.origin = origin.error;
  if (destination.error) errors.destination = destination.error;
  if (!isServiceLine(draft.mode)) errors.mode = 'Seleccione una modalidad.';
  if (!isCurrency(draft.currency)) errors.currency = 'Seleccione una moneda.';

  const costItems: CostItem[] = [];
  if (draft.charges.length === 0) errors.charges = 'Agregue al menos un cargo.';
  if (draft.charges.length > MAX_CHARGES) errors.charges = `Máximo ${MAX_CHARGES} cargos.`;
  for (const line of draft.charges) {
    const parsed = parseChargeLine(line, draft.currency);
    if (typeof parsed === 'string') chargeErrors[line.id] = parsed;
    else costItems.push(parsed);
  }

  const details = validateDetails(draft.details);
  const detailErrors: Partial<Record<DetailErrorKey, string>> = { ...details.errors };
  const parsedService = draftService(draft);
  const serviceErrors: Record<string, string> = { ...parsedService.errors };
  if (Object.keys(serviceErrors).length > 0) errors.service = 'Revise la especificación del servicio.';
  const parsedRate = draftRate(draft);
  const rateErrors = parsedRate.errors;
  if (Object.keys(rateErrors).length > 0) errors.exchangeRate = 'Revise la tasa de cambio.';
  const service = parsedService.service;
  const exchangeRate = parsedRate.rate;
  let salePriceMinor = 0;
  if (Object.keys(errors).length === 0 && Object.keys(chargeErrors).length === 0) {
    const candidate = {
      mode: draft.mode,
      currency: draft.currency,
      costItems,
      salePriceMinor: 0,
      details: details.value,
      service,
      exchangeRate,
    };
    const domainServiceErrors: Record<string, string> = {};
    mapDomainIssues(validateQuoteDomain(candidate, 'draft'), errors, chargeErrors, detailErrors, domainServiceErrors);
    for (const [path, message] of Object.entries(domainServiceErrors)) {
      serviceErrors[draft.serviceForm ? formKeyForPath(path, draft.serviceForm) : path] ??= message;
    }
    if (Object.keys(errors).length === 0 && Object.keys(chargeErrors).length === 0) {
      const total = priceQuote(candidate).total;
      salePriceMinor = total?.salePrice.amountMinor ?? 0;
      if (!errors.charges && salePriceMinor <= 0) errors.charges = 'El precio de venta total debe ser mayor que cero.';
    }
  }

  if (
    Object.keys(errors).length > 0 ||
    Object.keys(chargeErrors).length > 0 ||
    Object.keys(detailErrors).length > 0 ||
    Object.keys(serviceErrors).length > 0 ||
    Object.keys(rateErrors).length > 0
  ) {
    return { ok: false, errors: { ...errors, chargeErrors, detailErrors, serviceErrors, rateErrors } };
  }
  return {
    ok: true,
    value: {
      customerName: customer.value,
      origin: origin.value,
      destination: destination.value,
      mode: draft.mode,
      currency: draft.currency,
      salePriceMinor,
      costItems,
      details: details.value,
      notes: cleanMultiline(draft.notes),
      service,
      exchangeRate,
    },
  };
}

/** Parses one charge line into a priced CostItem (pricing model v2), or returns an error message. */
function parseChargeLine(line: ChargeDraft, quoteCurrency: Currency): CostItem | string {
  const label = cleanText(line.label);
  if (!label) return 'Describa el concepto.';
  if (!CHARGE_CATEGORIES.includes(line.category)) return 'Seleccione una categoría.';
  const unit = line.unit ?? 'fixed';
  if (!isBillingUnit(unit)) return 'Seleccione una unidad de cobro.';
  const currency = line.currency ?? quoteCurrency;
  if (!isCurrency(currency)) return 'Seleccione la moneda del cargo.';
  const conceptId = line.conceptId?.trim() || null;
  if (conceptId !== null && !CONCEPT_ID_PATTERN.test(conceptId)) return 'Identificador de concepto no válido.';
  try {
    const quantityMilli = parseQuantity(line.quantity?.trim() || '1', BILLING_UNIT_RULES[unit].decimals);
    if (quantityMilli <= 0) return 'La cantidad debe ser mayor que cero.';
    if (unit === 'fixed' && quantityMilli !== 1000) return 'Un cargo fijo tiene cantidad 1.';
    const unitCost = parseAmount(line.cost.trim() || '0', currency);
    const unitSale = parseAmount(line.sale, currency);
    return {
      id: line.id,
      label,
      category: line.category,
      conceptId,
      unit,
      quantityMilli,
      currency,
      unitCostMinor: unitCost.amountMinor,
      unitSaleMinor: unitSale.amountMinor,
      amountMinor: multiplyByQuantity(unitCost, quantityMilli).amountMinor,
      saleMinor: multiplyByQuantity(unitSale, quantityMilli).amountMinor,
    };
  } catch (e) {
    return e instanceof InvalidAmountError ? e.message : 'Monto no válido.';
  }
}

function mapDomainIssues(
  issues: readonly ValidationIssue[],
  errors: Record<string, string>,
  chargeErrors: Record<string, string>,
  detailErrors: Partial<Record<DetailErrorKey, string>>,
  serviceErrors: Record<string, string>,
): void {
  for (const issue of issues) {
    if (issue.severity !== 'error') continue;
    const [head, second] = issue.path.split('.');
    if (head === 'charges' && second) chargeErrors[second] ??= issue.message;
    else if (head === 'charges') errors.charges ??= issue.message;
    else if (head === 'mode') errors.mode ??= issue.message;
    else if (head === 'currency') errors.currency ??= issue.message;
    else if (head === 'exchangeRate') errors.exchangeRate ??= issue.message;
    else if (issue.path === 'details.incoterm') detailErrors.incoterm ??= issue.message;
    else if (head === 'service') {
      serviceErrors[issue.path] ??= issue.message;
      errors.service ??= issue.message;
    } else errors.charges ??= issue.message;
  }
}

// ---------- compatibility (non-destructive upgrades of stored data) ----------

/**
 * Upgrades a quote stored by an earlier version (no `details`, cost lines
 * without category/sale) to the current shape. Nothing is deleted: missing
 * fields get neutral defaults and the original sale total is preserved.
 */
export function normalizeQuote(quote: Quote): Quote {
  const details: QuoteDetails = { ...EMPTY_QUOTE_DETAILS, ...(quote.details ?? {}) };
  const costItems = quote.costItems.map((c) => ({
    ...c,
    category: c.category && CHARGE_CATEGORIES.includes(c.category) ? c.category : ('freight' as const),
  }));
  // Phase 2 fields: absent means "not specified". No service type, unit or
  // currency is inferred for historical data (pricing reads legacy lines as fixed × 1).
  return { ...quote, details, costItems, service: quote.service ?? null, exchangeRate: quote.exchangeRate ?? null };
}

/** True when every line carries its own sale price (Quote Studio format). */
export function hasLineSalePrices(quote: Pick<Quote, 'costItems'>): boolean {
  return quote.costItems.length > 0 && quote.costItems.every((c) => Number.isSafeInteger(c.saleMinor));
}

interface LegacyDraft {
  readonly costItems?: readonly { id?: unknown; label?: unknown; amount?: unknown }[];
  readonly salePrice?: unknown;
}

function str(v: unknown): string {
  return typeof v === 'string' ? v : '';
}

/**
 * Upgrades a stored draft (possibly saved by the previous editor, which had a
 * single sale price and cost-only lines). The old sale total is assigned to the
 * first line so no typed value is lost; the editor flags it for review.
 */
export function normalizeDraft(raw: unknown, newId: () => string): { draft: QuoteDraft; upgraded: boolean } | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<QuoteDraft> & LegacyDraft;
  const mode = isServiceLine(r.mode) ? r.mode : 'land';
  const currency = isCurrency(r.currency) ? r.currency : 'USD';
  let charges: ChargeDraft[];
  let upgraded = false;
  if (Array.isArray(r.charges)) {
    charges = r.charges.map((c) => ({
      id: str(c.id) || newId(),
      category: CHARGE_CATEGORIES.includes(c.category) ? c.category : 'freight',
      label: str(c.label),
      cost: str(c.cost),
      sale: str(c.sale),
      // Phase 2 fields are kept only when well-formed; absent → defaults (fixed, 1, quote currency).
      ...(isBillingUnit(c.unit) ? { unit: c.unit } : {}),
      ...(typeof c.quantity === 'string' ? { quantity: c.quantity } : {}),
      ...(isCurrency(c.currency) ? { currency: c.currency } : {}),
      ...(typeof c.conceptId === 'string' ? { conceptId: c.conceptId } : {}),
    }));
  } else {
    upgraded = true;
    const legacy = Array.isArray(r.costItems) ? r.costItems : [];
    charges = legacy.map((c, i) => ({
      id: str(c.id) || newId(),
      category: 'freight' as const,
      label: str(c.label),
      cost: str(c.amount),
      sale: i === 0 ? str(r.salePrice) : '',
    }));
  }
  const details = { ...EMPTY_DETAILS_DRAFT, ...(typeof r.details === 'object' && r.details ? r.details : {}) };
  return {
    upgraded,
    draft: {
      customerName: str(r.customerName),
      origin: str(r.origin),
      destination: str(r.destination),
      mode,
      currency,
      charges,
      details,
      notes: str(r.notes),
      // Typed specs are re-validated by validateQuoteDraft before anything is stored.
      service: r.service && typeof r.service === 'object' ? r.service : null,
      exchangeRate: r.exchangeRate && typeof r.exchangeRate === 'object' ? r.exchangeRate : null,
      // Phase 3 Builder forms (absent in drafts saved by earlier versions).
      serviceForm: normalizeServiceForm(r.serviceForm, newId),
      rateForm: r.rateForm && typeof r.rateForm === 'object' ? { rate: str(r.rateForm.rate), date: str(r.rateForm.date), source: str(r.rateForm.source) } : null,
    },
  };
}

/** Converts a stored quote to editable form values. */
function formatRateInput(rateMicros: number): string {
  const frac = String(rateMicros % 1_000_000).padStart(6, '0').replace(/0+$/, '');
  return frac ? `${Math.floor(rateMicros / 1_000_000)}.${frac}` : String(Math.floor(rateMicros / 1_000_000));
}

let rowCounter = 0;
const defaultRowId = () => `row-${Date.now().toString(36)}-${(rowCounter += 1)}`;

export function quoteToDraft(quote: Quote, newId: () => string = defaultRowId): { draft: QuoteDraft; upgraded: boolean } {
  const q = normalizeQuote(quote);
  const d = q.details ?? EMPTY_QUOTE_DETAILS;
  const lineSales = hasLineSalePrices(q);
  const num = (n: number | null) => (n === null ? '' : String(n));
  return {
    upgraded: !lineSales,
    draft: {
      customerName: q.customerName,
      origin: q.origin,
      destination: q.destination,
      mode: q.mode,
      currency: q.currency,
      charges: q.costItems.map((c, i) =>
        hasUnitPricing(c)
          ? {
              id: c.id,
              category: c.category ?? 'freight',
              label: c.label,
              cost: formatAmountInput(c.unitCostMinor ?? 0),
              sale: formatAmountInput(c.unitSaleMinor ?? 0),
              unit: c.unit,
              quantity: formatQuantity(c.quantityMilli ?? 1000),
              ...(c.currency && c.currency !== q.currency ? { currency: c.currency } : {}),
              ...(c.conceptId ? { conceptId: c.conceptId } : {}),
            }
          : {
              id: c.id,
              category: c.category ?? 'freight',
              label: c.label,
              cost: formatAmountInput(c.amountMinor),
              sale: lineSales ? formatAmountInput(c.saleMinor ?? 0) : i === 0 ? formatAmountInput(q.salePriceMinor) : '',
              ...(c.currency && c.currency !== q.currency ? { currency: c.currency } : {}),
            },
      ),
      service: q.service ?? null,
      exchangeRate: q.exchangeRate ?? null,
      serviceForm: serviceFormFromService(q.service, newId),
      // A rate published as USD→NIO becomes editable; any other stored rate is kept as is.
      rateForm: q.exchangeRate && q.exchangeRate.from === 'USD' && q.exchangeRate.to === 'NIO'
        ? { rate: formatRateInput(q.exchangeRate.rateMicros), date: q.exchangeRate.effectiveDate, source: q.exchangeRate.source }
        : null,
      details: {
        contactName: d.contactName,
        salesExecutive: d.salesExecutive,
        issueDate: d.issueDate ?? '',
        validUntil: d.validUntil ?? '',
        operationType: d.operationType ?? '',
        incoterm: d.incoterm ?? '',
        paymentTerms: d.paymentTerms ?? '',
        equipment: d.equipment,
        transitTime: d.transitTime,
        commodity: d.commodity,
        pieces: num(d.pieces),
        packageType: d.packageType,
        weightKg: num(d.weightKg),
        volumeM3: num(d.volumeM3),
        dimensions: d.dimensions,
        freeDays: num(d.freeDays),
        terms: d.terms,
      },
      notes: q.notes,
    },
  };
}

// ---------- workflow ----------

const QUOTE_TRANSITIONS: Record<QuoteStatus, readonly QuoteStatus[]> = {
  draft: ['sent'],
  sent: ['accepted', 'rejected', 'draft'],
  accepted: [],
  rejected: ['draft'],
};

export function nextQuoteStatuses(status: QuoteStatus): readonly QuoteStatus[] {
  return QUOTE_TRANSITIONS[status];
}

export function canEditQuote(status: QuoteStatus): boolean {
  return status === 'draft';
}

const SHIPMENT_TRANSITIONS: Record<ShipmentStatus, readonly ShipmentStatus[]> = {
  pending: ['in_transit', 'incident'],
  in_transit: ['at_customs', 'delivered', 'incident'],
  at_customs: ['in_transit', 'delivered', 'incident'],
  incident: ['in_transit', 'at_customs'],
  delivered: [],
};

export function nextShipmentStatuses(status: ShipmentStatus): readonly ShipmentStatus[] {
  return SHIPMENT_TRANSITIONS[status];
}

export function formatAmountInput(amountMinor: number): string {
  const sign = amountMinor < 0 ? '-' : '';
  const abs = Math.abs(amountMinor);
  return `${sign}${Math.floor(abs / 100)}.${(abs % 100).toString().padStart(2, '0')}`;
}

/** Human-readable reference from a UUID, e.g. COT-7F3A9C. */
export function makeReference(prefix: 'COT' | 'ENV', uuid: string): string {
  return `${prefix}-${uuid.replace(/-/g, '').slice(0, 6).toUpperCase()}`;
}

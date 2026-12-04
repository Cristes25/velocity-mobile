import { BILLING_UNIT_RULES, CONCEPT_ID_PATTERN, isBillingUnit } from './charges';
import { CHARGE_CATEGORIES, type CostItem, INCOTERMS, isServiceLine, type Quote } from './entities';
import {
  airChargeableWeight,
  CONTAINER_TYPES,
  CUSTOMS_REGIMES,
  type DimensionLine,
  expectedServiceLine,
  type FreightSpec,
  hasPrecision,
  incotermApplicability,
  isValidServiceCombination,
  LOCAL_EQUIPMENT_TYPES,
  PACKAGE_TYPES,
  type QuoteService,
  TRUCK_TYPES,
  volumetricWeightMilliKg,
  toMilli,
} from './logistics';
import { type Currency, isCurrency, MAX_AMOUNT_MINOR, MAX_QUANTITY_MILLI, QUANTITY_SCALE } from './money';
import { priceQuote, usableRate } from './pricing';

/**
 * Centralised domain validation for quotations (pure, UI-independent).
 *
 * Two levels:
 * - `draft`: a quote may be stored incomplete, but whatever IS present must be
 *   coherent (valid enums and combinations, positive counts, non-negative
 *   measures, consistent currencies and totals).
 * - `issue`: before sending to a client or converting to a shipment, the
 *   information the service needs must be complete.
 *
 * Input may come from storage or the sync server, so every field is checked
 * defensively (never trusted to match its TypeScript type).
 */
export type ValidationLevel = 'draft' | 'issue';

export interface ValidationIssue {
  /** Dotted path, e.g. "service.freight.containers.0.quantity" or "charges.<id>.quantity". */
  readonly path: string;
  readonly message: string;
  readonly severity: 'error' | 'warning';
}

export type QuoteDomainInput = Pick<
  Quote,
  'mode' | 'currency' | 'costItems' | 'salePriceMinor' | 'details' | 'service' | 'exchangeRate'
>;

const MAX_MEASURE = 10_000_000; // kg / CBM / km upper bound for sanity
const MAX_DIMENSION_CM = 100_000;
const MAX_COUNT = 1_000_000;
const MAX_LINES = 50;
const MAX_TEXT = 500;

class Collector {
  readonly issues: ValidationIssue[] = [];
  error(path: string, message: string): void {
    this.issues.push({ path, message, severity: 'error' });
  }
  warn(path: string, message: string): void {
    this.issues.push({ path, message, severity: 'warning' });
  }
}

type Rec = Record<string, unknown>;
const isObject = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Positive whole count (containers, units, pieces, packages). */
function count(c: Collector, path: string, value: unknown, label: string, required: boolean): void {
  if (value === null || value === undefined) {
    if (required) c.error(path, `Indique ${label}.`);
    return;
  }
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) c.error(path, `${cap(label)} debe ser un entero mayor que cero.`);
  else if (value > MAX_COUNT) c.error(path, `${cap(label)} excede el máximo permitido.`);
}

/** Non-negative measure with at most 3 decimals (weights, volumes, distances). */
function measure(c: Collector, path: string, value: unknown, label: string, required: boolean, max = MAX_MEASURE): void {
  if (value === null || value === undefined) {
    if (required) c.error(path, `Indique ${label}.`);
    return;
  }
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) c.error(path, `${cap(label)} no puede ser negativo.`);
  else if (!hasPrecision(value, 3)) c.error(path, `${cap(label)} admite hasta tres decimales.`);
  else if (value > max) c.error(path, `${cap(label)} excede el máximo permitido.`);
}

function text(c: Collector, path: string, value: unknown, label: string, required: boolean): void {
  if (typeof value !== 'string') {
    c.error(path, `${cap(label)} no es válido.`);
    return;
  }
  if (value.length > MAX_TEXT) c.error(path, `${cap(label)}: máximo ${MAX_TEXT} caracteres.`);
  if (required && !value.trim()) c.error(path, `Indique ${label}.`);
}

function oneOf(c: Collector, path: string, value: unknown, allowed: readonly string[], label: string, required: boolean): void {
  if (value === null || value === undefined) {
    if (required) c.error(path, `Seleccione ${label}.`);
    return;
  }
  if (typeof value !== 'string' || !allowed.includes(value)) c.error(path, `${cap(label)} no es válido para este servicio.`);
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function dimensions(c: Collector, path: string, value: unknown): value is DimensionLine[] {
  if (!Array.isArray(value)) {
    c.error(path, 'Las dimensiones no son válidas.');
    return false;
  }
  if (value.length > MAX_LINES) c.error(path, `Máximo ${MAX_LINES} líneas de dimensiones.`);
  value.forEach((d: unknown, i) => {
    const p = `${path}.${i}`;
    if (!isObject(d)) return c.error(p, 'Línea de dimensiones no válida.');
    count(c, `${p}.quantity`, d.quantity, 'la cantidad de piezas', true);
    for (const k of ['lengthCm', 'widthCm', 'heightCm'] as const) {
      measure(c, `${p}.${k}`, d[k], 'cada dimensión', true, MAX_DIMENSION_CM);
      if (d[k] === 0) c.error(`${p}.${k}`, 'Las dimensiones deben ser mayores que cero.');
    }
  });
  return true;
}

function packages(c: Collector, path: string, value: unknown, strict: boolean): void {
  if (!isObject(value)) return c.error(path, 'Indique bultos y tipo de embalaje.');
  count(c, `${path}.quantity`, value.quantity, 'la cantidad de bultos', strict);
  oneOf(c, `${path}.type`, value.type, PACKAGE_TYPES, 'el tipo de bulto', strict);
}

function validateFreight(c: Collector, f: Rec, strict: boolean): void {
  const p = 'service.freight';
  if (!isValidServiceCombination(f.mode, f.service)) {
    c.error(`${p}.service`, 'La combinación de modalidad y tipo de servicio no es válida.');
    return; // the rest of the shape is undefined for an invalid combination
  }
  text(c, `${p}.description`, f.description, 'la descripción de la carga', strict);
  const spec = f as unknown as FreightSpec;

  switch (spec.mode) {
    case 'sea':
      if (spec.service === 'fcl') {
        if (!Array.isArray(f.containers)) {
          c.error(`${p}.containers`, 'Los contenedores no son válidos.');
        } else {
          if (strict && f.containers.length === 0) c.error(`${p}.containers`, 'Agregue al menos un contenedor.');
          if (f.containers.length > MAX_LINES) c.error(`${p}.containers`, `Máximo ${MAX_LINES} tipos de contenedor.`);
          f.containers.forEach((k: unknown, i) => {
            const kp = `${p}.containers.${i}`;
            if (!isObject(k)) return c.error(kp, 'Contenedor no válido.');
            oneOf(c, `${kp}.type`, k.type, CONTAINER_TYPES, 'el tipo de contenedor', true);
            count(c, `${kp}.quantity`, k.quantity, 'la cantidad de contenedores', true);
            text(c, `${kp}.note`, k.note ?? '', 'la nota del contenedor', strict && k.type === 'OTHER');
          });
        }
        measure(c, `${p}.cargoWeightKg`, f.cargoWeightKg, 'el peso de la carga', strict);
        if (f.freeDays !== null && f.freeDays !== undefined) {
          if (typeof f.freeDays !== 'number' || !Number.isInteger(f.freeDays) || f.freeDays < 0 || f.freeDays > 365) {
            c.error(`${p}.freeDays`, 'Los días libres deben ser un entero entre 0 y 365.');
          }
        }
      } else {
        packages(c, `${p}.packages`, f.packages, strict);
        measure(c, `${p}.grossWeightKg`, f.grossWeightKg, 'el peso bruto', strict);
        measure(c, `${p}.volumeCbm`, f.volumeCbm, 'el volumen (CBM)', strict);
        dimensions(c, `${p}.dimensions`, f.dimensions);
        measure(c, `${p}.chargeableWm`, f.chargeableWm, 'el W/M cobrable', false);
        if (f.chargeableWm === 0) c.error(`${p}.chargeableWm`, 'El W/M cobrable debe ser mayor que cero.');
      }
      break;
    case 'land':
      if (spec.service === 'ftl') {
        oneOf(c, `${p}.equipment`, f.equipment, TRUCK_TYPES, 'el tipo de equipo terrestre', strict);
        text(c, `${p}.equipmentNote`, f.equipmentNote ?? '', 'la descripción del equipo', strict && f.equipment === 'other');
        count(c, `${p}.units`, f.units, 'el número de unidades', strict);
        measure(c, `${p}.cargoWeightKg`, f.cargoWeightKg, 'el peso de la carga', strict);
      } else {
        packages(c, `${p}.packages`, f.packages, strict);
        measure(c, `${p}.grossWeightKg`, f.grossWeightKg, 'el peso bruto', strict);
        measure(c, `${p}.volumeCbm`, f.volumeCbm, 'el volumen (CBM)', strict);
        dimensions(c, `${p}.dimensions`, f.dimensions);
      }
      break;
    case 'air': {
      count(c, `${p}.pieces`, f.pieces, 'la cantidad de piezas', strict);
      measure(c, `${p}.grossWeightKg`, f.grossWeightKg, 'el peso bruto', strict);
      const dimsOk = dimensions(c, `${p}.dimensions`, f.dimensions);
      if (f.volumetricFactor !== null && f.volumetricFactor !== undefined) {
        if (typeof f.volumetricFactor !== 'number' || !Number.isInteger(f.volumetricFactor) || f.volumetricFactor <= 0 || f.volumetricFactor > 100_000) {
          c.error(`${p}.volumetricFactor`, 'El factor volumétrico debe ser un entero positivo (cm³ por kg).');
        }
      }
      measure(c, `${p}.chargeableWeightKg`, f.chargeableWeightKg, 'el peso cobrable', false);
      if (c.issues.some((i) => i.severity === 'error' && i.path.startsWith(p))) break;
      const air = spec;
      if (dimsOk && air.dimensions.length > 0 && air.volumetricFactor === null && air.chargeableWeightKg === null) {
        if (strict) c.error(`${p}.volumetricFactor`, 'Indique el factor volumétrico del transportista o un peso cobrable explícito.');
      }
      if (strict && air.dimensions.length === 0 && air.chargeableWeightKg === null) {
        c.error(`${p}.chargeableWeightKg`, 'Indique dimensiones con factor volumétrico, o un peso cobrable explícito.');
      }
      if (air.chargeableWeightKg !== null && air.grossWeightKg !== null && air.chargeableWeightKg < air.grossWeightKg) {
        c.error(`${p}.chargeableWeightKg`, 'El peso cobrable no puede ser menor que el peso bruto.');
      }
      const volumetric = volumetricWeightMilliKg(air.dimensions, air.volumetricFactor);
      if (air.chargeableWeightKg !== null && volumetric !== null && toMilli(air.chargeableWeightKg) < volumetric) {
        c.warn(`${p}.chargeableWeightKg`, 'El peso cobrable explícito es menor que el peso volumétrico calculado.');
      }
      const pieceSum = air.dimensions.reduce((s, d) => s + d.quantity, 0);
      if (air.pieces !== null && air.dimensions.length > 0 && pieceSum !== air.pieces) {
        c.warn(`${p}.dimensions`, `Las dimensiones suman ${pieceSum} piezas y se declararon ${air.pieces}.`);
      }
      if (strict && !airChargeableWeight(air) && !c.issues.some((i) => i.severity === 'error' && i.path.startsWith(p))) {
        c.error(`${p}.chargeableWeightKg`, 'No se puede determinar el peso cobrable.');
      }
      break;
    }
    case 'local':
      oneOf(c, `${p}.equipment`, f.equipment, LOCAL_EQUIPMENT_TYPES, 'el tipo de equipo local', strict);
      text(c, `${p}.equipmentNote`, f.equipmentNote ?? '', 'la descripción del equipo', strict && f.equipment === 'other');
      count(c, `${p}.units`, f.units, 'el número de unidades', strict);
      measure(c, `${p}.distanceKm`, f.distanceKm, 'la distancia estimada', false);
      break;
  }
}

function validateService(c: Collector, q: QuoteDomainInput, strict: boolean): void {
  const raw: unknown = q.service;
  if (raw === undefined || raw === null) {
    if (strict) c.warn('service', 'Tipo de servicio sin especificar (cotización sin especificación estructurada).');
    return;
  }
  if (!isObject(raw)) return c.error('service', 'La especificación del servicio no es válida.');
  const { freight, customs } = raw;
  if ((freight === null || freight === undefined) && (customs === null || customs === undefined)) {
    return c.error('service', 'Indique un servicio de transporte, de aduana o ambos.');
  }
  if (freight !== null && freight !== undefined) {
    if (!isObject(freight)) c.error('service.freight', 'La especificación del transporte no es válida.');
    else validateFreight(c, freight, strict);
  }
  if (customs !== null && customs !== undefined) {
    if (!isObject(customs)) c.error('service.customs', 'La especificación aduanal no es válida.');
    else {
      oneOf(c, 'service.customs.regime', customs.regime, CUSTOMS_REGIMES, 'el régimen aduanero', strict);
      text(c, 'service.customs.description', customs.description ?? '', 'el detalle aduanal', false);
    }
  }
  if (c.issues.some((i) => i.severity === 'error' && i.path.startsWith('service'))) return;
  const expected = expectedServiceLine(raw as unknown as QuoteService);
  if (expected && q.mode !== expected) {
    c.error('mode', expected === 'customs'
      ? 'Una cotización solo de aduana debe tener la línea de servicio "Aduana".'
      : 'La modalidad no coincide con la especificación del transporte.');
  }
}

function validateIncoterm(c: Collector, q: QuoteDomainInput, strict: boolean): void {
  const d = q.details;
  const incoterm: unknown = d?.incoterm ?? null;
  if (incoterm !== null) {
    if (typeof incoterm !== 'string' || !(INCOTERMS as readonly string[]).includes(incoterm)) {
      return c.error('details.incoterm', 'Incoterm no reconocido.');
    }
    const fit = incotermApplicability(q.mode, incoterm);
    if (fit === 'not_applicable') c.error('details.incoterm', 'Los Incoterms no aplican al transporte local.');
    if (fit === 'sea_only') c.error('details.incoterm', `${incoterm} es exclusivo de transporte marítimo; use FCA, CPT, CIP, DAP, DPU, DDP o EXW.`);
    const freight = isObject(q.service) ? (q.service.freight as FreightSpec | null) : null;
    if (fit === 'ok' && freight?.mode === 'sea' && ['FAS', 'FOB', 'CFR', 'CIF'].includes(incoterm)) {
      c.warn('details.incoterm', `Para carga contenerizada, la ICC recomienda FCA/CPT/CIP en lugar de ${incoterm}.`);
    }
    return;
  }
  const international = q.mode === 'sea' || q.mode === 'air' || q.mode === 'land';
  const op = d?.operationType ?? null;
  if (strict && international && (op === 'import' || op === 'export')) {
    c.error('details.incoterm', 'Indique el Incoterm de la operación internacional.');
  }
}

function validateExchangeRate(c: Collector, q: QuoteDomainInput, foreign: readonly Currency[]): void {
  const rate: unknown = q.exchangeRate;
  if (rate !== null && rate !== undefined) {
    if (!isObject(rate)) return c.error('exchangeRate', 'La tasa de cambio no es válida.');
    if (!isCurrency(rate.from) || !isCurrency(rate.to) || rate.from === rate.to) {
      c.error('exchangeRate', 'La tasa de cambio debe indicar dos monedas distintas (USD y NIO).');
    }
    if (typeof rate.rateMicros !== 'number' || !Number.isSafeInteger(rate.rateMicros) || rate.rateMicros <= 0) {
      c.error('exchangeRate.rateMicros', 'La tasa de cambio debe ser mayor que cero.');
    }
    if (typeof rate.effectiveDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(rate.effectiveDate)) {
      c.error('exchangeRate.effectiveDate', 'Indique la fecha de la tasa de cambio (AAAA-MM-DD).');
    }
    if (typeof rate.source !== 'string' || !rate.source.trim() || rate.source.length > 80) {
      c.error('exchangeRate.source', 'Indique la fuente de la tasa de cambio.');
    }
  }
  for (const cur of foreign) {
    if (!usableRate(q.exchangeRate, cur, q.currency)) {
      c.error('exchangeRate', `Hay cargos en ${cur}: registre la tasa USD/NIO con fecha y fuente, o use una sola moneda.`);
    }
  }
}

function validateCharge(c: Collector, item: CostItem, index: number): void {
  const id = typeof item?.id === 'string' && item.id ? item.id : String(index);
  const p = `charges.${id}`;
  if (!isObject(item)) return c.error(p, 'Cargo no válido.');
  if (typeof item.label !== 'string' || !item.label.trim()) c.error(`${p}.label`, 'Describa el concepto.');
  if (item.category !== undefined && !CHARGE_CATEGORIES.includes(item.category)) c.error(`${p}.category`, 'Seleccione una categoría.');
  if (item.currency !== undefined && !isCurrency(item.currency)) c.error(`${p}.currency`, 'Moneda no válida.');
  if (item.conceptId !== undefined && item.conceptId !== null && (typeof item.conceptId !== 'string' || !CONCEPT_ID_PATTERN.test(item.conceptId))) {
    c.error(`${p}.conceptId`, 'Identificador de concepto no válido.');
  }
  const money = (v: unknown) => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && v <= MAX_AMOUNT_MINOR;
  if (!money(item.amountMinor)) c.error(`${p}.cost`, 'El costo no es válido.');
  if (item.saleMinor !== undefined && !money(item.saleMinor)) c.error(`${p}.sale`, 'El precio de venta no es válido.');

  const unitFields = [item.unit, item.quantityMilli, item.unitCostMinor];
  if (unitFields.every((v) => v === undefined)) return; // legacy line: fixed × 1
  if (unitFields.some((v) => v === undefined)) return c.error(p, 'Cargo incompleto: faltan unidad, cantidad o precio unitario.');
  if (!isBillingUnit(item.unit)) return c.error(`${p}.unit`, 'Unidad de cobro no válida.');
  const q = item.quantityMilli;
  if (typeof q !== 'number' || !Number.isSafeInteger(q) || q <= 0 || q > MAX_QUANTITY_MILLI) {
    return c.error(`${p}.quantity`, 'La cantidad debe ser mayor que cero.');
  }
  const rule = BILLING_UNIT_RULES[item.unit];
  if (rule.decimals === 0 && q % QUANTITY_SCALE !== 0) c.error(`${p}.quantity`, `La unidad "${rule.label}" requiere una cantidad entera.`);
  if (item.unit === 'fixed' && q !== QUANTITY_SCALE) c.error(`${p}.quantity`, 'Un cargo fijo tiene cantidad 1.');
  if (!money(item.unitCostMinor)) c.error(`${p}.cost`, 'El costo unitario no es válido.');
  if (item.unitSaleMinor !== undefined && !money(item.unitSaleMinor)) c.error(`${p}.sale`, 'El precio unitario de venta no es válido.');
}

/** Whether a billing unit makes sense for the declared service (warnings only: units are never forced). */
function unitFitWarnings(c: Collector, q: QuoteDomainInput): void {
  const freight = isObject(q.service) && isObject(q.service.freight) ? (q.service.freight as unknown as FreightSpec) : null;
  for (const item of q.costItems) {
    if (!isObject(item) || !isBillingUnit(item.unit)) continue;
    const p = `charges.${item.id}.unit`;
    if (item.unit === 'container' && !(freight?.mode === 'sea' && freight.service === 'fcl')) {
      c.warn(p, 'Cobro por contenedor en un servicio que no es FCL.');
    }
    if (item.unit === 'wm' && !(freight && (freight.service === 'lcl' || freight.service === 'ltl'))) {
      c.warn(p, 'Cobro por W/M en un servicio que no es carga consolidada (LCL/LTL).');
    }
  }
}

export function validateQuoteDomain(q: QuoteDomainInput, level: ValidationLevel): ValidationIssue[] {
  const c = new Collector();
  const strict = level === 'issue';

  if (!isServiceLine(q.mode)) c.error('mode', 'Seleccione una línea de servicio.');
  if (!isCurrency(q.currency)) c.error('currency', 'Seleccione una moneda.');
  validateService(c, q, strict);
  if (isServiceLine(q.mode)) validateIncoterm(c, q, strict);

  if (!Array.isArray(q.costItems)) {
    c.error('charges', 'Los cargos no son válidos.');
    return c.issues;
  }
  if (q.costItems.length > 100) c.error('charges', 'Máximo 100 cargos.');
  q.costItems.forEach((item, i) => validateCharge(c, item, i));
  const chargesOk = !c.issues.some((i) => i.severity === 'error' && i.path.startsWith('charges'));
  if (!chargesOk || !isCurrency(q.currency)) return c.issues;

  const foreign = [...new Set(q.costItems.map((i) => i.currency ?? q.currency).filter((cur) => cur !== q.currency))];
  validateExchangeRate(c, q, foreign);

  let pricing: ReturnType<typeof priceQuote> | null = null;
  try {
    pricing = priceQuote(q);
  } catch {
    c.error('charges', 'Los montos exceden el máximo permitido.');
  }
  if (pricing) {
    for (const id of pricing.inconsistentLineIds) {
      c.error(`charges.${id}`, 'Los totales del cargo no coinciden con cantidad × precio unitario.');
    }
    if (strict) {
      if (q.costItems.length === 0) c.error('charges', 'Agregue al menos un cargo.');
      else if (pricing.total && pricing.total.salePrice.amountMinor <= 0) c.error('charges', 'El precio de venta total debe ser mayor que cero.');
    }
  }

  // Customs-only work must not carry an international freight charge.
  const customsOnly = q.mode === 'customs' || (isObject(q.service) && !q.service.freight && !!q.service.customs);
  if (strict && customsOnly) {
    for (const item of q.costItems) {
      if (item.category === 'freight') c.error(`charges.${item.id}.category`, 'Una cotización solo de aduana no incluye flete internacional.');
    }
  }
  unitFitWarnings(c, q);
  return c.issues;
}

export function errorsOf(issues: readonly ValidationIssue[]): ValidationIssue[] {
  return issues.filter((i) => i.severity === 'error');
}

/** Stricter check applied before commercial issuance and before conversion to shipment. */
export function validateForIssue(q: QuoteDomainInput): { ok: boolean; errors: ValidationIssue[]; warnings: ValidationIssue[] } {
  const issues = validateQuoteDomain(q, 'issue');
  const errors = errorsOf(issues);
  return { ok: errors.length === 0, errors, warnings: issues.filter((i) => i.severity === 'warning') };
}

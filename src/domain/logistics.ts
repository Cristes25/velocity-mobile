import type { BillingUnit } from './charges';
import { type ServiceLine, SERVICE_LINE_LABEL, type TransportMode } from './entities';
import { divRoundHalfAwayFromZero, formatQuantity, QUANTITY_SCALE } from './money';

/**
 * Logistics domain (Phase 2): transportation mode → service type → equipment
 * → cargo specification. Pure data and pure functions; no UI, storage or I/O.
 *
 * Measures are plain numbers with at most 3 decimals (kg, CBM, cm, km);
 * counts are positive integers. Every computation that feeds a charge
 * quantity is done in exact integer arithmetic on thousandths.
 */

// ---------- service types per mode ----------

export type SeaService = 'fcl' | 'lcl';
export type LandService = 'ftl' | 'ltl';
export type AirService = 'general' | 'express' | 'consolidated';
export type LocalService = 'dedicated' | 'consolidated';
export type ServiceType = SeaService | LandService | AirService | LocalService;

export const SERVICE_TYPES: { readonly [M in TransportMode]: readonly ServiceType[] } = {
  sea: ['fcl', 'lcl'],
  land: ['ftl', 'ltl'],
  air: ['general', 'express', 'consolidated'],
  local: ['dedicated', 'consolidated'],
};

const SERVICE_TYPE_LABELS: { readonly [M in TransportMode]: Readonly<Partial<Record<ServiceType, string>>> } = {
  sea: { fcl: 'FCL · Contenedor completo', lcl: 'LCL · Carga consolidada' },
  land: { ftl: 'FTL · Camión completo', ltl: 'LTL · Carga parcial' },
  air: { general: 'Carga general', express: 'Express', consolidated: 'Consolidado' },
  local: { dedicated: 'Dedicado', consolidated: 'Consolidado' },
};

export function serviceTypeLabel(mode: TransportMode, service: ServiceType): string {
  return SERVICE_TYPE_LABELS[mode][service] ?? service;
}

export function isValidServiceCombination(mode: unknown, service: unknown): boolean {
  return (
    typeof mode === 'string' &&
    mode in SERVICE_TYPES &&
    (SERVICE_TYPES[mode as TransportMode] as readonly unknown[]).includes(service)
  );
}

// ---------- equipment ----------

export const CONTAINER_TYPES = ['20GP', '40GP', '40HC', '20RF', '40RF', 'OT', 'FR', 'OTHER'] as const;
export type ContainerType = (typeof CONTAINER_TYPES)[number];
export const CONTAINER_TYPE_LABEL: Record<ContainerType, string> = {
  '20GP': "20' GP",
  '40GP': "40' GP",
  '40HC': "40' HC",
  '20RF': "20' Reefer",
  '40RF': "40' Reefer",
  OT: 'Open Top',
  FR: 'Flat Rack',
  OTHER: 'Otro',
};

/** Ground (FTL) equipment. Generic categories only: no carrier catalog or rates. */
export const TRUCK_TYPES = ['trailer_48', 'trailer_53', 'reefer_trailer', 'flatbed', 'lowboy', 'box_truck', 'other'] as const;
export type TruckType = (typeof TRUCK_TYPES)[number];
export const TRUCK_TYPE_LABEL: Record<TruckType, string> = {
  trailer_48: 'Rastra 48 pies',
  trailer_53: 'Rastra 53 pies',
  reefer_trailer: 'Rastra refrigerada',
  flatbed: 'Plataforma',
  lowboy: 'Cama baja',
  box_truck: 'Camión furgón',
  other: 'Otro',
};

/** Local (urban / last-mile) equipment. */
export const LOCAL_EQUIPMENT_TYPES = ['pickup', 'panel', 'box_truck', 'trailer', 'other'] as const;
export type LocalEquipmentType = (typeof LOCAL_EQUIPMENT_TYPES)[number];
export const LOCAL_EQUIPMENT_LABEL: Record<LocalEquipmentType, string> = {
  pickup: 'Pickup',
  panel: 'Panel',
  box_truck: 'Camión',
  trailer: 'Rastra',
  other: 'Otro',
};

export const PACKAGE_TYPES = ['pallet', 'box', 'bag', 'drum', 'crate', 'bundle', 'piece', 'other'] as const;
export type PackageType = (typeof PACKAGE_TYPES)[number];
export const PACKAGE_TYPE_LABEL: Record<PackageType, string> = {
  pallet: 'pallets',
  box: 'cajas',
  bag: 'sacos',
  drum: 'tambores',
  crate: 'huacales',
  bundle: 'bultos',
  piece: 'piezas',
  other: 'otros',
};

// ---------- specifications ----------

/** One group of identical pieces: quantity × length × width × height (cm). */
export interface DimensionLine {
  readonly quantity: number;
  readonly lengthCm: number;
  readonly widthCm: number;
  readonly heightCm: number;
}

export interface ContainerLine {
  readonly type: ContainerType;
  readonly quantity: number;
  /** Required when type = OTHER (e.g. "45' HC", "ISO tank"). */
  readonly note: string;
}

export interface PackageCount {
  readonly quantity: number | null;
  readonly type: PackageType | null;
}

export interface SeaFclSpec {
  readonly mode: 'sea';
  readonly service: 'fcl';
  /** Several container types may be combined in one quotation. */
  readonly containers: readonly ContainerLine[];
  readonly cargoWeightKg: number | null;
  readonly freeDays: number | null;
  readonly description: string;
}

export interface SeaLclSpec {
  readonly mode: 'sea';
  readonly service: 'lcl';
  readonly packages: PackageCount;
  readonly grossWeightKg: number | null;
  readonly volumeCbm: number | null;
  readonly dimensions: readonly DimensionLine[];
  /** Explicit chargeable W/M agreed with the carrier; overrides the computed suggestion. */
  readonly chargeableWm: number | null;
  readonly description: string;
}

export interface LandFtlSpec {
  readonly mode: 'land';
  readonly service: 'ftl';
  readonly equipment: TruckType | null;
  readonly equipmentNote: string;
  readonly units: number | null;
  readonly cargoWeightKg: number | null;
  readonly description: string;
}

export interface LandLtlSpec {
  readonly mode: 'land';
  readonly service: 'ltl';
  readonly packages: PackageCount;
  readonly grossWeightKg: number | null;
  readonly volumeCbm: number | null;
  readonly dimensions: readonly DimensionLine[];
  readonly description: string;
}

export interface AirSpec {
  readonly mode: 'air';
  readonly service: AirService;
  readonly pieces: number | null;
  readonly grossWeightKg: number | null;
  readonly dimensions: readonly DimensionLine[];
  /**
   * Volumetric divisor in cm³ per kg chosen for THIS quote (carrier/service
   * specific, e.g. 6000 or 5000). Never defaulted by the app.
   */
  readonly volumetricFactor: number | null;
  /** Explicit chargeable weight (carrier rounding/minimums); overrides the computed value. */
  readonly chargeableWeightKg: number | null;
  readonly description: string;
}

export interface LocalSpec {
  readonly mode: 'local';
  readonly service: LocalService;
  readonly equipment: LocalEquipmentType | null;
  readonly equipmentNote: string;
  readonly units: number | null;
  readonly distanceKm: number | null;
  readonly description: string;
}

export type FreightSpec = SeaFclSpec | SeaLclSpec | LandFtlSpec | LandLtlSpec | AirSpec | LocalSpec;

export type CustomsRegime = 'import' | 'export' | 'transit';
export const CUSTOMS_REGIMES: readonly CustomsRegime[] = ['import', 'export', 'transit'];
export const CUSTOMS_REGIME_LABEL: Record<CustomsRegime, string> = {
  import: 'Importación',
  export: 'Exportación',
  transit: 'Tránsito',
};

export interface CustomsSpec {
  readonly regime: CustomsRegime | null;
  readonly description: string;
}

/**
 * What is being quoted:
 * - freight only:             { freight: spec, customs: null }
 * - customs brokerage only:   { freight: null, customs: spec }   (Quote.mode = 'customs')
 * - freight + customs:        { freight: spec, customs: spec }   (Quote.mode = freight mode)
 */
export interface QuoteService {
  readonly freight: FreightSpec | null;
  readonly customs: CustomsSpec | null;
}

/** The service line a quote must declare for a given service. */
export function expectedServiceLine(service: QuoteService): ServiceLine | null {
  if (service.freight) return service.freight.mode;
  if (service.customs) return 'customs';
  return null;
}

export function emptyFreightSpec(mode: TransportMode, service: ServiceType): FreightSpec | null {
  if (!isValidServiceCombination(mode, service)) return null;
  const packages: PackageCount = { quantity: null, type: null };
  switch (mode) {
    case 'sea':
      return service === 'fcl'
        ? { mode, service: 'fcl', containers: [], cargoWeightKg: null, freeDays: null, description: '' }
        : { mode, service: 'lcl', packages, grossWeightKg: null, volumeCbm: null, dimensions: [], chargeableWm: null, description: '' };
    case 'land':
      return service === 'ftl'
        ? { mode, service: 'ftl', equipment: null, equipmentNote: '', units: null, cargoWeightKg: null, description: '' }
        : { mode, service: 'ltl', packages, grossWeightKg: null, volumeCbm: null, dimensions: [], description: '' };
    case 'air':
      return {
        mode,
        service: service as AirService,
        pieces: null,
        grossWeightKg: null,
        dimensions: [],
        volumetricFactor: null,
        chargeableWeightKg: null,
        description: '',
      };
    case 'local':
      return { mode, service: service as LocalService, equipment: null, equipmentNote: '', units: null, distanceKm: null, description: '' };
  }
}

// ---------- Incoterms 2020 applicability ----------

/** Rules usable for sea and inland waterway transport only. */
export const SEA_ONLY_INCOTERMS = ['FAS', 'FOB', 'CFR', 'CIF'] as const;
/** Rules usable for any mode or modes of transport. */
export const ANY_MODE_INCOTERMS = ['EXW', 'FCA', 'CPT', 'CIP', 'DAP', 'DPU', 'DDP'] as const;

/**
 * Whether an Incoterm can be used on a quote's service line:
 * - sea: all eleven rules;
 * - air / land: only the "any mode" rules;
 * - local: not applicable (domestic movement, no international sale);
 * - customs only: any rule (it describes the underlying sale for valuation).
 */
export function incotermApplicability(line: ServiceLine, incoterm: string): 'ok' | 'sea_only' | 'not_applicable' | 'unknown' {
  const seaOnly = (SEA_ONLY_INCOTERMS as readonly string[]).includes(incoterm);
  const anyMode = (ANY_MODE_INCOTERMS as readonly string[]).includes(incoterm);
  if (!seaOnly && !anyMode) return 'unknown';
  if (line === 'local') return 'not_applicable';
  if (seaOnly && (line === 'air' || line === 'land')) return 'sea_only';
  return 'ok';
}

// ---------- measures ----------

/** Exact conversion of a validated measure (≤ 3 decimals) to thousandths. */
export function toMilli(value: number): number {
  return Math.round(value * QUANTITY_SCALE);
}

export function fromMilli(milli: number): number {
  return milli / QUANTITY_SCALE;
}

/** True when the number is finite and has at most `decimals` decimals. */
export function hasPrecision(value: number, decimals: 0 | 1 | 2 | 3): boolean {
  if (!Number.isFinite(value)) return false;
  const scaled = value * 10 ** decimals;
  return Math.abs(scaled - Math.round(scaled)) < 1e-6;
}


/** Σ qty × L × W × H with each length in thousandths of cm → result in (milli-cm)³ units. */
function sumDimensionProducts(dimensions: readonly DimensionLine[]): bigint {
  let total = BigInt(0);
  for (const d of dimensions) {
    total += BigInt(Math.round(d.quantity)) * BigInt(toMilli(d.lengthCm)) * BigInt(toMilli(d.widthCm)) * BigInt(toMilli(d.heightCm));
  }
  return total;
}

/** Total volume of the dimension lines in CBM, thousandths (1 m³ = 1e6 cm³). */
export function dimensionsVolumeMilliCbm(dimensions: readonly DimensionLine[]): number | null {
  if (dimensions.length === 0) return null;
  // (milli-cm)³ = 1e9 · cm³ ; milli-CBM = cm³ / 1e6 · 1e3 → divide by 1e12.
  return Number(divRoundHalfAwayFromZero(sumDimensionProducts(dimensions), BigInt(1e12)));
}

/**
 * Air volumetric weight in kg thousandths:
 *   Σ (qty × L × W × H cm) ÷ factor (cm³/kg).
 * Returns null without dimensions or without a factor: the app never assumes one.
 */
export function volumetricWeightMilliKg(dimensions: readonly DimensionLine[], factor: number | null): number | null {
  if (dimensions.length === 0 || factor === null || !Number.isInteger(factor) || factor <= 0) return null;
  // (milli-cm)³ = 1e9 · cm³ ; milli-kg = cm³ / factor · 1e3 → divide by 1e6 · factor.
  return Number(divRoundHalfAwayFromZero(sumDimensionProducts(dimensions), BigInt(1e6) * BigInt(factor)));
}

export interface Determined {
  /** Thousandths. */
  readonly milli: number;
  readonly basis: 'explicit' | 'computed';
}

/**
 * Air chargeable weight: the explicit value when given; otherwise
 * max(gross, volumetric) when both are known. Null when it cannot be
 * determined honestly (e.g. dimensions present but no factor).
 */
export function airChargeableWeight(spec: AirSpec): Determined | null {
  if (spec.chargeableWeightKg !== null) return { milli: toMilli(spec.chargeableWeightKg), basis: 'explicit' };
  if (spec.grossWeightKg === null) return null;
  const volumetric = volumetricWeightMilliKg(spec.dimensions, spec.volumetricFactor);
  if (volumetric === null) return null;
  return { milli: Math.max(toMilli(spec.grossWeightKg), volumetric), basis: 'computed' };
}

/**
 * Selected W/M convention (documented in docs/LOGISTICS_DOMAIN.md): 1 W/M =
 * 1 CBM or 1,000 kg, whichever is greater. Carriers may apply other ratios or
 * minimums, so an explicit `chargeableWm` always takes precedence.
 */
export const WM_KG_PER_CBM = 1000;

export function suggestedWmMilli(volumeCbm: number | null, grossWeightKg: number | null, kgPerCbm = WM_KG_PER_CBM): number | null {
  if (volumeCbm === null || grossWeightKg === null || !Number.isInteger(kgPerCbm) || kgPerCbm <= 0) return null;
  const byWeight = Number(divRoundHalfAwayFromZero(BigInt(toMilli(grossWeightKg)), BigInt(kgPerCbm)));
  return Math.max(toMilli(volumeCbm), byWeight);
}

export function lclChargeableWm(spec: SeaLclSpec): Determined | null {
  if (spec.chargeableWm !== null) return { milli: toMilli(spec.chargeableWm), basis: 'explicit' };
  const milli = suggestedWmMilli(spec.volumeCbm, spec.grossWeightKg);
  return milli === null ? null : { milli, basis: 'computed' };
}

export function totalContainers(spec: SeaFclSpec): number {
  return spec.containers.reduce((sum, c) => sum + c.quantity, 0);
}

/** "2 × 40' HC + 1 × 20' GP" */
export function containerSummary(containers: readonly ContainerLine[]): string {
  return containers
    .map((c) => `${c.quantity} × ${c.type === 'OTHER' && c.note ? c.note : CONTAINER_TYPE_LABEL[c.type]}`)
    .join(' + ');
}

/**
 * Suggested quantity (thousandths) for a charge billed in `unit`, derived from
 * the cargo specification. The Quote Builder may prefill with it; the user
 * keeps the final word. Null when the spec does not determine it.
 */
export function suggestedChargeQuantity(unit: BillingUnit, freight: FreightSpec | null): number | null {
  if (unit === 'fixed' || unit === 'shipment') return QUANTITY_SCALE;
  if (!freight) return null;
  const whole = (n: number | null) => (n === null ? null : n * QUANTITY_SCALE);
  switch (unit) {
    case 'container':
      return freight.mode === 'sea' && freight.service === 'fcl' && freight.containers.length > 0
        ? totalContainers(freight) * QUANTITY_SCALE
        : null;
    case 'transport_unit':
      return freight.mode === 'land' && freight.service === 'ftl'
        ? whole(freight.units)
        : freight.mode === 'local'
          ? whole(freight.units)
          : null;
    case 'kg':
      if (freight.mode === 'air') return airChargeableWeight(freight)?.milli ?? null;
      if ('grossWeightKg' in freight && freight.grossWeightKg !== null) return toMilli(freight.grossWeightKg);
      if ('cargoWeightKg' in freight && freight.cargoWeightKg !== null) return toMilli(freight.cargoWeightKg);
      return null;
    case 'cbm':
      if ('volumeCbm' in freight && freight.volumeCbm !== null) return toMilli(freight.volumeCbm);
      return 'dimensions' in freight ? dimensionsVolumeMilliCbm(freight.dimensions) : null;
    case 'wm':
      return freight.mode === 'sea' && freight.service === 'lcl' ? (lclChargeableWm(freight)?.milli ?? null) : null;
    case 'pallet':
    case 'package':
      if ('packages' in freight) return whole(freight.packages.quantity);
      if (freight.mode === 'air') return whole(freight.pieces);
      return null;
    case 'day':
      return freight.mode === 'sea' && freight.service === 'fcl' ? whole(freight.freeDays) : null;
  }
}

// ---------- presentation helpers (pure; used by commercial export and view models) ----------

/** "Marítimo · FCL · Contenedor completo", "Aduana", "Aéreo · Express + Aduana". */
export function serviceSummaryLabel(line: ServiceLine, service: QuoteService | null | undefined): string {
  const freight = service?.freight ?? null;
  const base =
    freight && isValidServiceCombination(freight.mode, freight.service)
      ? `${SERVICE_LINE_LABEL[freight.mode]} · ${serviceTypeLabel(freight.mode, freight.service)}`
      : SERVICE_LINE_LABEL[line];
  return freight && service?.customs ? `${base} + Aduana` : base;
}

function num(value: number | null, unit: string): string | null {
  if (value === null) return null;
  return `${formatQuantity(toMilli(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')} ${unit}`;
}

function dims(lines: readonly DimensionLine[]): string | null {
  if (lines.length === 0) return null;
  return lines.map((d) => `${d.quantity} × ${d.lengthCm}×${d.widthCm}×${d.heightCm} cm`).join('; ');
}

function packages(p: PackageCount): string | null {
  if (p.quantity === null) return null;
  return `${p.quantity}${p.type ? ` ${PACKAGE_TYPE_LABEL[p.type]}` : ''}`;
}

function equipment(label: string | null, note: string, units: number | null): string | null {
  const name = label === 'Otro' && note ? note : label;
  if (!name) return null;
  return units === null ? name : `${units} × ${name}`;
}

/**
 * Client-facing specification rows for a structured service. Empty values are
 * omitted. Internal data (costs, notes) is never part of a spec.
 */
export function serviceSpecRows(service: QuoteService): { label: string; value: string }[] {
  const rows: { label: string; value: string | null }[] = [];
  const f = service.freight;
  if (f) {
    rows.push({ label: 'Servicio', value: serviceSummaryLabel(f.mode, service) });
    rows.push({ label: 'Mercancía', value: f.description.trim() || null });
    switch (f.mode) {
      case 'sea':
        if (f.service === 'fcl') {
          rows.push({ label: 'Contenedores', value: f.containers.length ? containerSummary(f.containers) : null });
          rows.push({ label: 'Peso de la carga', value: num(f.cargoWeightKg, 'kg') });
          rows.push({ label: 'Días libres en destino', value: f.freeDays === null ? null : `${f.freeDays} días` });
        } else {
          rows.push({ label: 'Bultos', value: packages(f.packages) });
          rows.push({ label: 'Peso bruto', value: num(f.grossWeightKg, 'kg') });
          rows.push({ label: 'Volumen', value: num(f.volumeCbm, 'CBM') });
          rows.push({ label: 'Dimensiones', value: dims(f.dimensions) });
          const wm = lclChargeableWm(f);
          rows.push({ label: 'W/M cobrable', value: wm ? `${formatQuantity(wm.milli)} W/M` : null });
        }
        break;
      case 'land':
        if (f.service === 'ftl') {
          rows.push({ label: 'Equipo', value: equipment(f.equipment ? TRUCK_TYPE_LABEL[f.equipment] : null, f.equipmentNote, f.units) });
          rows.push({ label: 'Peso de la carga', value: num(f.cargoWeightKg, 'kg') });
        } else {
          rows.push({ label: 'Bultos', value: packages(f.packages) });
          rows.push({ label: 'Peso bruto', value: num(f.grossWeightKg, 'kg') });
          rows.push({ label: 'Volumen', value: num(f.volumeCbm, 'CBM') });
          rows.push({ label: 'Dimensiones', value: dims(f.dimensions) });
        }
        break;
      case 'air': {
        rows.push({ label: 'Piezas', value: f.pieces === null ? null : String(f.pieces) });
        rows.push({ label: 'Peso bruto', value: num(f.grossWeightKg, 'kg') });
        rows.push({ label: 'Dimensiones', value: dims(f.dimensions) });
        const chargeable = airChargeableWeight(f);
        rows.push({ label: 'Peso cobrable', value: chargeable ? `${formatQuantity(chargeable.milli)} kg` : null });
        break;
      }
      case 'local':
        rows.push({ label: 'Equipo', value: equipment(f.equipment ? LOCAL_EQUIPMENT_LABEL[f.equipment] : null, f.equipmentNote, f.units) });
        rows.push({ label: 'Distancia estimada', value: num(f.distanceKm, 'km') });
        break;
    }
  }
  if (service.customs) {
    rows.push({
      label: 'Servicio aduanal',
      value: service.customs.regime ? `Agenciamiento aduanero · ${CUSTOMS_REGIME_LABEL[service.customs.regime]}` : 'Agenciamiento aduanero',
    });
    rows.push({ label: 'Detalle aduanal', value: service.customs.description.trim() || null });
  }
  return rows.filter((r): r is { label: string; value: string } => r.value !== null);
}

import { conceptById } from './charge-catalog';
import type { ChargeCategory, ServiceLine } from './entities';
import {
  CONTAINER_TYPES,
  type ContainerType,
  CUSTOMS_REGIMES,
  type CustomsRegime,
  type CustomsSpec,
  type FreightSpec,
  isValidServiceCombination,
  LOCAL_EQUIPMENT_TYPES,
  PACKAGE_TYPES,
  type PackageType,
  type QuoteService,
  SERVICE_TYPES,
  type ServiceType,
  TRUCK_TYPES,
} from './logistics';

/**
 * Editable form of the structured service specification (Phase 3 Quote
 * Builder). Every value is kept as typed (strings) so nothing is lost while the
 * user edits; `parseServiceForm` turns it into a typed QuoteService, and the
 * central domain validation (quote-validation.ts) decides what is acceptable.
 *
 * One form holds the fields of EVERY service type: switching FCL → LCL and
 * back keeps what was typed until the user confirms that incompatible fields
 * may be cleared (see incompatibleFields).
 */
export interface ContainerRow {
  readonly id: string;
  readonly type: ContainerType;
  readonly quantity: string;
  readonly note: string;
}

export interface DimensionRow {
  readonly id: string;
  readonly quantity: string;
  readonly length: string;
  readonly width: string;
  readonly height: string;
}

export interface ServiceForm {
  readonly serviceType: ServiceType | '';
  readonly containers: readonly ContainerRow[];
  readonly packageQuantity: string;
  readonly packageType: PackageType | '';
  /** Cargo weight (FCL/FTL) or gross weight (LCL/LTL/air), kg. */
  readonly weightKg: string;
  readonly volumeCbm: string;
  readonly dimensions: readonly DimensionRow[];
  readonly chargeableWm: string;
  readonly freeDays: string;
  /** Truck type (FTL) or local equipment type (local). */
  readonly equipment: string;
  readonly equipmentNote: string;
  readonly units: string;
  readonly pieces: string;
  readonly volumetricFactor: string;
  readonly chargeableWeightKg: string;
  readonly distanceKm: string;
  readonly description: string;
  readonly includeCustoms: boolean;
  readonly customsRegime: CustomsRegime | '';
  readonly customsDescription: string;
}

export type ServiceFieldKey = Exclude<keyof ServiceForm, 'serviceType' | 'includeCustoms'>;

export const EMPTY_SERVICE_FORM: ServiceForm = {
  serviceType: '',
  containers: [],
  packageQuantity: '',
  packageType: '',
  weightKg: '',
  volumeCbm: '',
  dimensions: [],
  chargeableWm: '',
  freeDays: '',
  equipment: '',
  equipmentNote: '',
  units: '',
  pieces: '',
  volumetricFactor: '',
  chargeableWeightKg: '',
  distanceKm: '',
  description: '',
  includeCustoms: false,
  customsRegime: '',
  customsDescription: '',
};

export const SERVICE_FIELD_LABEL: Record<ServiceFieldKey, string> = {
  containers: 'Contenedores',
  packageQuantity: 'Cantidad de bultos',
  packageType: 'Tipo de bulto',
  weightKg: 'Peso',
  volumeCbm: 'Volumen (CBM)',
  dimensions: 'Dimensiones',
  chargeableWm: 'W/M cobrable',
  freeDays: 'Días libres',
  equipment: 'Equipo',
  equipmentNote: 'Descripción del equipo',
  units: 'Unidades',
  pieces: 'Piezas',
  volumetricFactor: 'Factor volumétrico',
  chargeableWeightKg: 'Peso cobrable',
  distanceKm: 'Distancia estimada',
  description: 'Descripción de la carga',
  customsRegime: 'Régimen aduanero',
  customsDescription: 'Detalle aduanal',
};

const FREIGHT_FIELDS: Record<string, readonly ServiceFieldKey[]> = {
  'sea:fcl': ['containers', 'weightKg', 'freeDays', 'description'],
  'sea:lcl': ['packageQuantity', 'packageType', 'weightKg', 'volumeCbm', 'dimensions', 'chargeableWm', 'description'],
  'land:ftl': ['equipment', 'equipmentNote', 'units', 'weightKg', 'description'],
  'land:ltl': ['packageQuantity', 'packageType', 'weightKg', 'volumeCbm', 'dimensions', 'description'],
  air: ['pieces', 'weightKg', 'dimensions', 'volumetricFactor', 'chargeableWeightKg', 'description'],
  local: ['equipment', 'equipmentNote', 'units', 'distanceKm', 'description'],
};

/** Freight fields shown for a mode + service type (empty until a service type is chosen). */
export function freightFields(mode: ServiceLine, serviceType: ServiceType | ''): readonly ServiceFieldKey[] {
  if (mode === 'customs' || !serviceType || !isValidServiceCombination(mode, serviceType)) return [];
  return FREIGHT_FIELDS[`${mode}:${serviceType}`] ?? FREIGHT_FIELDS[mode] ?? [];
}

/** Service types offered for a service line (none for customs-only). */
export function serviceTypesFor(mode: ServiceLine): readonly ServiceType[] {
  return mode === 'customs' ? [] : SERVICE_TYPES[mode];
}

function equipmentCatalog(mode: ServiceLine, serviceType: ServiceType | ''): readonly string[] {
  if (mode === 'land' && serviceType === 'ftl') return TRUCK_TYPES;
  if (mode === 'local') return LOCAL_EQUIPMENT_TYPES;
  return [];
}

/**
 * Fields a selection can use: those of the service type, or — while the type
 * is not chosen yet — those of ANY type of the mode, so a value is only
 * reported as lost when no service of the target mode could use it.
 */
function possibleFields(mode: ServiceLine, serviceType: ServiceType | ''): readonly ServiceFieldKey[] {
  if (serviceType) return freightFields(mode, serviceType);
  const all = new Set<ServiceFieldKey>();
  for (const t of serviceTypesFor(mode)) for (const k of freightFields(mode, t)) all.add(k);
  return [...all];
}

function hasValue(form: ServiceForm, key: ServiceFieldKey): boolean {
  const v = form[key];
  return Array.isArray(v) ? v.length > 0 : typeof v === 'string' && v.trim() !== '';
}

/**
 * Fields holding data that the target mode/service would not use. The editor
 * asks before clearing them; until then nothing is discarded. Equipment is
 * also incompatible when the value is not in the target equipment catalog
 * (e.g. a truck type when moving from FTL to local distribution).
 */
export function incompatibleFields(
  form: ServiceForm,
  fromMode: ServiceLine,
  toMode: ServiceLine,
  toServiceType: ServiceType | '',
): ServiceFieldKey[] {
  const current = possibleFields(fromMode, form.serviceType);
  const target = new Set(possibleFields(toMode, toServiceType));
  const lost = current.filter((k) => hasValue(form, k) && !target.has(k));
  const catalog = toServiceType ? equipmentCatalog(toMode, toServiceType) : serviceTypesFor(toMode).flatMap((t) => equipmentCatalog(toMode, t));
  if (target.has('equipment') && current.includes('equipment') && form.equipment && !catalog.includes(form.equipment)) {
    lost.push('equipment');
  }
  return lost;
}

export function clearFields(form: ServiceForm, keys: readonly ServiceFieldKey[]): ServiceForm {
  const next: Record<string, unknown> = { ...form };
  for (const k of keys) next[k] = EMPTY_SERVICE_FORM[k];
  return next as unknown as ServiceForm;
}

/** Service type valid for the target line, or '' when the current one no longer applies. */
export function keepServiceType(mode: ServiceLine, serviceType: ServiceType | ''): ServiceType | '' {
  return serviceType && mode !== 'customs' && isValidServiceCombination(mode, serviceType) ? serviceType : '';
}

// ---------- conversion ----------

const num = (n: number | null | undefined) => (n === null || n === undefined ? '' : String(n));

/** Builds the editable form from a stored specification (lossless round trip). */
export function serviceFormFromService(service: QuoteService | null | undefined, newId: () => string): ServiceForm {
  const f = service?.freight ?? null;
  const c = service?.customs ?? null;
  const base: ServiceForm = {
    ...EMPTY_SERVICE_FORM,
    includeCustoms: c !== null,
    customsRegime: c?.regime ?? '',
    customsDescription: c?.description ?? '',
  };
  if (!f) return base;
  const dims = (d: readonly { quantity: number; lengthCm: number; widthCm: number; heightCm: number }[]): DimensionRow[] =>
    d.map((x) => ({ id: newId(), quantity: num(x.quantity), length: num(x.lengthCm), width: num(x.widthCm), height: num(x.heightCm) }));
  const common = { ...base, serviceType: f.service, description: f.description };
  switch (f.mode) {
    case 'sea':
      return f.service === 'fcl'
        ? {
            ...common,
            containers: f.containers.map((k) => ({ id: newId(), type: k.type, quantity: num(k.quantity), note: k.note })),
            weightKg: num(f.cargoWeightKg),
            freeDays: num(f.freeDays),
          }
        : {
            ...common,
            packageQuantity: num(f.packages.quantity),
            packageType: f.packages.type ?? '',
            weightKg: num(f.grossWeightKg),
            volumeCbm: num(f.volumeCbm),
            dimensions: dims(f.dimensions),
            chargeableWm: num(f.chargeableWm),
          };
    case 'land':
      return f.service === 'ftl'
        ? { ...common, equipment: f.equipment ?? '', equipmentNote: f.equipmentNote, units: num(f.units), weightKg: num(f.cargoWeightKg) }
        : {
            ...common,
            packageQuantity: num(f.packages.quantity),
            packageType: f.packages.type ?? '',
            weightKg: num(f.grossWeightKg),
            volumeCbm: num(f.volumeCbm),
            dimensions: dims(f.dimensions),
          };
    case 'air':
      return {
        ...common,
        pieces: num(f.pieces),
        weightKg: num(f.grossWeightKg),
        dimensions: dims(f.dimensions),
        volumetricFactor: num(f.volumetricFactor),
        chargeableWeightKg: num(f.chargeableWeightKg),
      };
    case 'local':
      return { ...common, equipment: f.equipment ?? '', equipmentNote: f.equipmentNote, units: num(f.units), distanceKm: num(f.distanceKm) };
  }
}

/** Form field errors, keyed by field ("weightKg") or row ("containers.<rowId>.quantity"). */
export type ServiceFormErrors = Record<string, string>;

const INTEGER = /^\d{1,9}$/;
const DECIMAL = /^\d{1,9}(\.\d{1,3})?$/;

function parseNumber(raw: string, integer: boolean, key: string, errors: ServiceFormErrors): number | null {
  const v = raw.trim().replace(',', '.');
  if (!v) return null;
  if (!(integer ? INTEGER : DECIMAL).test(v)) {
    errors[key] = integer ? 'Use un número entero.' : 'Use un número con hasta 3 decimales.';
    return null;
  }
  return Number(v);
}

function oneOf<T extends string>(value: string, allowed: readonly T[]): T | null {
  return (allowed as readonly string[]).includes(value) ? (value as T) : null;
}

/**
 * Typed QuoteService from the form for the quote's service line. Returns
 * `service: null` when nothing is specified (legacy behaviour: no inferred
 * service). Format errors are returned per field; domain rules (required
 * fields at issue time, W/M, chargeable weight…) stay in quote-validation.ts.
 */
export function parseServiceForm(form: ServiceForm, mode: ServiceLine): { service: QuoteService | null; errors: ServiceFormErrors } {
  const errors: ServiceFormErrors = {};
  const customsFilled = form.customsRegime !== '' || form.customsDescription.trim() !== '';
  const customs: CustomsSpec | null =
    mode === 'customs' ? (customsFilled ? { regime: form.customsRegime || null, description: form.customsDescription.trim() } : null)
    : form.includeCustoms ? { regime: form.customsRegime || null, description: form.customsDescription.trim() }
    : null;
  if (mode === 'customs' || !form.serviceType) {
    if (mode !== 'customs' && form.serviceType === '' && !customs) return { service: null, errors };
    return { service: customs ? { freight: null, customs } : null, errors };
  }
  if (!isValidServiceCombination(mode, form.serviceType)) {
    errors.serviceType = 'Seleccione un tipo de servicio válido para la modalidad.';
    return { service: customs ? { freight: null, customs } : null, errors };
  }
  const n = (key: ServiceFieldKey, integer: boolean) => parseNumber(form[key] as string, integer, key, errors);
  const dims = () =>
    form.dimensions.map((d) => ({
      quantity: parseNumber(d.quantity, true, `dimensions.${d.id}.quantity`, errors) ?? 0,
      lengthCm: parseNumber(d.length, false, `dimensions.${d.id}.length`, errors) ?? 0,
      widthCm: parseNumber(d.width, false, `dimensions.${d.id}.width`, errors) ?? 0,
      heightCm: parseNumber(d.height, false, `dimensions.${d.id}.height`, errors) ?? 0,
    }));
  const packages = () => ({ quantity: n('packageQuantity', true), type: oneOf(form.packageType, PACKAGE_TYPES) });
  const description = form.description.trim();
  let freight: FreightSpec;
  switch (mode) {
    case 'sea':
      freight =
        form.serviceType === 'fcl'
          ? {
              mode,
              service: 'fcl',
              containers: form.containers.map((k) => ({
                type: oneOf(k.type, CONTAINER_TYPES) ?? 'OTHER',
                quantity: parseNumber(k.quantity, true, `containers.${k.id}.quantity`, errors) ?? 0,
                note: k.note.trim(),
              })),
              cargoWeightKg: n('weightKg', false),
              freeDays: n('freeDays', true),
              description,
            }
          : {
              mode,
              service: 'lcl',
              packages: packages(),
              grossWeightKg: n('weightKg', false),
              volumeCbm: n('volumeCbm', false),
              dimensions: dims(),
              chargeableWm: n('chargeableWm', false),
              description,
            };
      break;
    case 'land':
      freight =
        form.serviceType === 'ftl'
          ? {
              mode,
              service: 'ftl',
              equipment: oneOf(form.equipment, TRUCK_TYPES),
              equipmentNote: form.equipmentNote.trim(),
              units: n('units', true),
              cargoWeightKg: n('weightKg', false),
              description,
            }
          : {
              mode,
              service: 'ltl',
              packages: packages(),
              grossWeightKg: n('weightKg', false),
              volumeCbm: n('volumeCbm', false),
              dimensions: dims(),
              description,
            };
      break;
    case 'air':
      freight = {
        mode,
        service: form.serviceType as 'general' | 'express' | 'consolidated',
        pieces: n('pieces', true),
        grossWeightKg: n('weightKg', false),
        dimensions: dims(),
        volumetricFactor: n('volumetricFactor', true),
        chargeableWeightKg: n('chargeableWeightKg', false),
        description,
      };
      break;
    case 'local':
      freight = {
        mode,
        service: form.serviceType as 'dedicated' | 'consolidated',
        equipment: oneOf(form.equipment, LOCAL_EQUIPMENT_TYPES),
        equipmentNote: form.equipmentNote.trim(),
        units: n('units', true),
        distanceKm: n('distanceKm', false),
        description,
      };
      break;
  }
  return { service: { freight, customs }, errors };
}

const DOMAIN_TO_FORM: Record<string, ServiceFieldKey | 'serviceType'> = {
  service: 'serviceType',
  cargoWeightKg: 'weightKg',
  grossWeightKg: 'weightKg',
  volumeCbm: 'volumeCbm',
  chargeableWm: 'chargeableWm',
  freeDays: 'freeDays',
  equipment: 'equipment',
  equipmentNote: 'equipmentNote',
  units: 'units',
  pieces: 'pieces',
  volumetricFactor: 'volumetricFactor',
  chargeableWeightKg: 'chargeableWeightKg',
  distanceKm: 'distanceKm',
  description: 'description',
  containers: 'containers',
  dimensions: 'dimensions',
  packages: 'packageQuantity',
};

const DIM_KEY: Record<string, keyof DimensionRow> = { quantity: 'quantity', lengthCm: 'length', widthCm: 'width', heightCm: 'height' };

/** Maps a domain issue path ("service.freight.containers.0.quantity") to a form key. */
export function formKeyForPath(path: string, form: ServiceForm): string {
  const parts = path.split('.');
  if (parts[1] === 'customs') return parts[2] === 'description' ? 'customsDescription' : 'customsRegime';
  if (parts[1] !== 'freight' || parts.length < 3) return 'serviceType';
  const field = parts[2]!;
  if (field === 'packages') return parts[3] === 'type' ? 'packageType' : 'packageQuantity';
  if ((field === 'containers' || field === 'dimensions') && parts[3] !== undefined) {
    const rows = field === 'containers' ? form.containers : form.dimensions;
    const row = rows[Number(parts[3])];
    if (!row) return field;
    if (parts[4] === undefined) return `${field}.${row.id}`;
    return `${field}.${row.id}.${field === 'dimensions' ? (DIM_KEY[parts[4]] ?? parts[4]) : parts[4]}`;
  }
  return DOMAIN_TO_FORM[field] ?? 'serviceType';
}

// ---------- defensive normalization of stored drafts ----------

const s = (v: unknown, max = 500) => (typeof v === 'string' ? v.slice(0, max) : '');

/** Accepts a stored/synced form object of unknown shape; never throws. */
export function normalizeServiceForm(raw: unknown, newId: () => string): ServiceForm | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const rows = (v: unknown) => (Array.isArray(v) ? v.slice(0, 50).filter((x): x is Record<string, unknown> => !!x && typeof x === 'object') : []);
  const allTypes = Object.values(SERVICE_TYPES).flat() as string[];
  return {
    serviceType: allTypes.includes(s(r.serviceType)) ? (r.serviceType as ServiceType) : '',
    containers: rows(r.containers).map((k) => ({
      id: s(k.id, 64) || newId(),
      type: oneOf(s(k.type), CONTAINER_TYPES) ?? '20GP',
      quantity: s(k.quantity, 12),
      note: s(k.note, 120),
    })),
    packageQuantity: s(r.packageQuantity, 12),
    packageType: oneOf(s(r.packageType), PACKAGE_TYPES) ?? '',
    weightKg: s(r.weightKg, 16),
    volumeCbm: s(r.volumeCbm, 16),
    dimensions: rows(r.dimensions).map((d) => ({
      id: s(d.id, 64) || newId(),
      quantity: s(d.quantity, 12),
      length: s(d.length, 16),
      width: s(d.width, 16),
      height: s(d.height, 16),
    })),
    chargeableWm: s(r.chargeableWm, 16),
    freeDays: s(r.freeDays, 6),
    equipment: s(r.equipment, 32),
    equipmentNote: s(r.equipmentNote, 120),
    units: s(r.units, 12),
    pieces: s(r.pieces, 12),
    volumetricFactor: s(r.volumetricFactor, 12),
    chargeableWeightKg: s(r.chargeableWeightKg, 16),
    distanceKm: s(r.distanceKm, 16),
    description: s(r.description),
    includeCustoms: r.includeCustoms === true,
    customsRegime: oneOf(s(r.customsRegime), CUSTOMS_REGIMES) ?? '',
    customsDescription: s(r.customsDescription),
  };
}

/** Category suggested when a charge is added from a section (keeps the catalog in charge of labels). */
export function defaultCategoryFor(mode: ServiceLine): ChargeCategory {
  return mode === 'customs' ? 'customs' : 'freight';
}

/** Catalog concept label, if the id is known. */
export function conceptLabel(id: string | null | undefined): string | null {
  return conceptById(id)?.label ?? null;
}

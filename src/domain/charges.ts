/**
 * Billing units for quotation charges. Each line chooses its own unit; there
 * is no requirement that all charges of a quote share one.
 *
 * `decimals` is the precision accepted for the QUANTITY (0 = whole units).
 * `fixed` is a lump sum: its quantity is always exactly 1.
 */
export type BillingUnit =
  | 'fixed'
  | 'shipment'
  | 'container'
  | 'transport_unit'
  | 'kg'
  | 'cbm'
  | 'wm'
  | 'pallet'
  | 'package'
  | 'day';

export const BILLING_UNITS: readonly BillingUnit[] = [
  'fixed',
  'shipment',
  'container',
  'transport_unit',
  'kg',
  'cbm',
  'wm',
  'pallet',
  'package',
  'day',
];

interface UnitRule {
  readonly label: string;
  /** Short label used after a quantity, e.g. "2.5 kg". */
  readonly short: string;
  readonly decimals: 0 | 3;
}

export const BILLING_UNIT_RULES: Record<BillingUnit, UnitRule> = {
  fixed: { label: 'Cargo fijo', short: 'cargo fijo', decimals: 0 },
  shipment: { label: 'Por embarque', short: 'embarque(s)', decimals: 0 },
  container: { label: 'Por contenedor', short: 'contenedor(es)', decimals: 0 },
  transport_unit: { label: 'Por unidad de transporte', short: 'unidad(es)', decimals: 0 },
  kg: { label: 'Por kilogramo', short: 'kg', decimals: 3 },
  cbm: { label: 'Por metro cúbico (CBM)', short: 'CBM', decimals: 3 },
  wm: { label: 'Por W/M', short: 'W/M', decimals: 3 },
  pallet: { label: 'Por pallet', short: 'pallet(s)', decimals: 0 },
  package: { label: 'Por bulto', short: 'bulto(s)', decimals: 0 },
  day: { label: 'Por día', short: 'día(s)', decimals: 0 },
};

export function isBillingUnit(value: unknown): value is BillingUnit {
  return typeof value === 'string' && (BILLING_UNITS as readonly string[]).includes(value);
}

/** Catalog concept ids are opaque references; only their shape is checked. */
export const CONCEPT_ID_PATTERN = /^[a-z0-9][a-z0-9._-]{0,47}$/;

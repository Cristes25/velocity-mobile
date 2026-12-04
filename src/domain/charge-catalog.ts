import type { BillingUnit } from './charges';
import { CHARGE_CATEGORIES, type ChargeCategory, type ServiceLine } from './entities';
import type { ServiceType } from './logistics';

/**
 * Standardized logistics charge catalog (Phase 3).
 *
 * - Local, bundled, offline: no network and no storage needed.
 * - Concepts only: there are NO prices, supplier costs, tariffs, tax rates or
 *   percentages here. It is a vocabulary, not a rate database.
 * - Ids are stable and must never be reused for a different meaning. A charge
 *   stores its own commercial description (`label`), so renaming or removing a
 *   catalog entry never changes historical quotations.
 * - Unit suggestions are hints; the user can always pick another unit.
 */
export interface CatalogConcept {
  readonly id: string;
  readonly category: ChargeCategory;
  readonly label: string;
  /** Units offered first, in order of relevance. The first one is the default suggestion. */
  readonly units: readonly BillingUnit[];
  /** Service lines where the concept is typical. Absent = relevant everywhere. */
  readonly modes?: readonly ServiceLine[];
  /** Service types where the concept is typical (more specific than modes). */
  readonly services?: readonly ServiceType[];
  /** Suggested unit by service type, then by service line. */
  readonly unitByService?: Partial<Record<ServiceType, BillingUnit>>;
  readonly unitByMode?: Partial<Record<ServiceLine, BillingUnit>>;
}

/** Suffix of the per-category "Otro — rubro personalizado" entry. */
export const CUSTOM_SUFFIX = 'custom';
export const CUSTOM_CONCEPT_LABEL = 'Otro — rubro personalizado';

export function customConceptId(category: ChargeCategory): string {
  return `${category}.${CUSTOM_SUFFIX}`;
}

const SHIP_OR_FIXED: readonly BillingUnit[] = ['shipment', 'fixed'];

const CONCEPTS: readonly CatalogConcept[] = [
  // ---------- Flete ----------
  { id: 'freight.ocean', category: 'freight', label: 'Flete marítimo', modes: ['sea'], units: ['container', 'wm', 'cbm', 'shipment'], unitByService: { fcl: 'container', lcl: 'wm' } },
  { id: 'freight.air', category: 'freight', label: 'Flete aéreo', modes: ['air'], units: ['kg', 'shipment'] },
  { id: 'freight.road', category: 'freight', label: 'Flete terrestre', modes: ['land'], units: ['transport_unit', 'shipment', 'pallet', 'kg', 'cbm'], unitByService: { ftl: 'transport_unit', ltl: 'pallet' } },
  { id: 'freight.local', category: 'freight', label: 'Flete local', modes: ['local'], units: ['transport_unit', 'shipment', 'package', 'pallet'], unitByService: { dedicated: 'transport_unit', consolidated: 'package' } },

  // ---------- Cargos de origen ----------
  { id: 'origin.thc', category: 'origin', label: 'Origin THC', modes: ['sea'], units: ['container', 'wm'], unitByService: { lcl: 'wm' } },
  { id: 'origin.pickup', category: 'origin', label: 'Recolección de mercancía', units: ['shipment', 'transport_unit', 'kg'] },
  { id: 'origin.export_docs', category: 'origin', label: 'Documentación de exportación', units: SHIP_OR_FIXED },
  { id: 'origin.export_clearance', category: 'origin', label: 'Despacho aduanal de exportación', units: SHIP_OR_FIXED },
  { id: 'origin.handling', category: 'origin', label: 'Manipulación de carga', units: ['shipment', 'kg', 'wm', 'cbm', 'pallet'], unitByMode: { air: 'kg' }, unitByService: { lcl: 'wm' } },
  { id: 'origin.consolidation', category: 'origin', label: 'Consolidación', modes: ['sea', 'air', 'land'], services: ['lcl', 'consolidated', 'ltl'], units: ['cbm', 'wm', 'kg', 'shipment'], unitByMode: { air: 'kg' } },
  { id: 'origin.receiving', category: 'origin', label: 'Recepción de mercancía', units: ['shipment', 'package', 'pallet'] },
  { id: 'origin.vgm', category: 'origin', label: 'VGM', modes: ['sea'], services: ['fcl'], units: ['container', 'shipment'] },
  { id: 'origin.bl', category: 'origin', label: 'Emisión de BL', modes: ['sea'], units: SHIP_OR_FIXED },
  { id: 'origin.awb', category: 'origin', label: 'Emisión de AWB', modes: ['air'], units: SHIP_OR_FIXED },
  { id: 'origin.waybill', category: 'origin', label: 'Emisión de carta porte', modes: ['land'], units: SHIP_OR_FIXED },
  { id: 'origin.seals', category: 'origin', label: 'Sellos de contenedor', modes: ['sea'], services: ['fcl'], units: ['container'] },

  // ---------- Cargos de destino ----------
  { id: 'destination.thc', category: 'destination', label: 'Destination THC', modes: ['sea'], units: ['container', 'wm'], unitByService: { lcl: 'wm' } },
  { id: 'destination.deconsolidation', category: 'destination', label: 'Desconsolidación', modes: ['sea', 'air', 'land'], services: ['lcl', 'consolidated', 'ltl'], units: ['cbm', 'wm', 'kg', 'shipment'], unitByMode: { air: 'kg' } },
  { id: 'destination.handling', category: 'destination', label: 'Handling', units: ['shipment', 'kg', 'wm', 'pallet'], unitByMode: { air: 'kg' }, unitByService: { lcl: 'wm' } },
  { id: 'destination.doc_release', category: 'destination', label: 'Liberación documental', units: SHIP_OR_FIXED },
  { id: 'destination.delivery_order', category: 'destination', label: 'Emisión de D/O', modes: ['sea'], units: SHIP_OR_FIXED },
  { id: 'destination.terminal_handling', category: 'destination', label: 'Manipulación en terminal', modes: ['sea'], units: ['container', 'wm', 'shipment'], unitByService: { lcl: 'wm' } },
  { id: 'destination.receiving', category: 'destination', label: 'Recepción de carga', units: ['shipment', 'package', 'pallet'] },
  { id: 'destination.port', category: 'destination', label: 'Gastos portuarios', modes: ['sea'], units: ['shipment', 'container'] },
  { id: 'destination.airport', category: 'destination', label: 'Gastos aeroportuarios', modes: ['air'], units: ['kg', 'shipment'] },

  // ---------- Agenciamiento aduanal ----------
  { id: 'customs.agency_fee', category: 'customs', label: 'Honorarios de agencia', units: SHIP_OR_FIXED },
  { id: 'customs.declaration', category: 'customs', label: 'Elaboración de declaración aduanera', units: SHIP_OR_FIXED },
  { id: 'customs.permits', category: 'customs', label: 'Gestión de permisos', units: SHIP_OR_FIXED },
  { id: 'customs.procedures', category: 'customs', label: 'Trámites aduanales', units: SHIP_OR_FIXED },
  { id: 'customs.inspection', category: 'customs', label: 'Inspección aduanera', units: ['shipment', 'container'] },
  { id: 'customs.classification', category: 'customs', label: 'Clasificación arancelaria', units: SHIP_OR_FIXED },
  { id: 'customs.documents', category: 'customs', label: 'Gestión documental', units: SHIP_OR_FIXED },

  // ---------- Transporte interno ----------
  { id: 'local.port_to_warehouse', category: 'local_transport', label: 'Traslado puerto-bodega', modes: ['sea'], units: ['transport_unit', 'container', 'shipment'], unitByService: { fcl: 'container' } },
  { id: 'local.airport_to_warehouse', category: 'local_transport', label: 'Traslado aeropuerto-bodega', modes: ['air'], units: ['transport_unit', 'shipment', 'kg'] },
  { id: 'local.final_delivery', category: 'local_transport', label: 'Entrega final', units: ['transport_unit', 'shipment', 'package'] },
  { id: 'local.container_pickup', category: 'local_transport', label: 'Retiro de contenedor', modes: ['sea'], services: ['fcl'], units: ['container'] },
  { id: 'local.container_return', category: 'local_transport', label: 'Devolución de contenedor', modes: ['sea'], services: ['fcl'], units: ['container'] },
  { id: 'local.dedicated', category: 'local_transport', label: 'Transporte dedicado', units: ['transport_unit', 'shipment'] },
  { id: 'local.consolidated', category: 'local_transport', label: 'Transporte consolidado', units: ['package', 'pallet', 'kg', 'cbm'] },

  // ---------- Almacenaje ----------
  { id: 'storage.bonded', category: 'storage', label: 'Almacenaje fiscal', units: ['day', 'cbm', 'pallet', 'kg'] },
  { id: 'storage.general', category: 'storage', label: 'Almacenaje general', units: ['day', 'cbm', 'pallet', 'kg'] },
  { id: 'storage.loading', category: 'storage', label: 'Carga y descarga', units: ['shipment', 'pallet', 'transport_unit', 'container'] },
  { id: 'storage.forklift', category: 'storage', label: 'Montacargas', units: ['shipment', 'day', 'pallet'] },
  { id: 'storage.handling', category: 'storage', label: 'Manipulación en bodega', units: ['pallet', 'package', 'cbm', 'kg'] },
  { id: 'storage.in_out', category: 'storage', label: 'Recepción y despacho de mercancía', units: ['shipment', 'pallet', 'package'] },

  // ---------- Recargos ----------
  { id: 'surcharge.baf', category: 'surcharge', label: 'BAF', modes: ['sea'], units: ['container', 'wm'], unitByService: { lcl: 'wm' } },
  { id: 'surcharge.caf', category: 'surcharge', label: 'CAF', modes: ['sea'], units: ['container', 'wm'], unitByService: { lcl: 'wm' } },
  { id: 'surcharge.pss', category: 'surcharge', label: 'PSS', modes: ['sea'], units: ['container', 'wm'], unitByService: { lcl: 'wm' } },
  { id: 'surcharge.gri', category: 'surcharge', label: 'GRI', modes: ['sea'], units: ['container', 'wm'], unitByService: { lcl: 'wm' } },
  { id: 'surcharge.fsc', category: 'surcharge', label: 'FSC', modes: ['air'], units: ['kg', 'shipment'] },
  { id: 'surcharge.isps', category: 'surcharge', label: 'ISPS', modes: ['sea'], units: ['container', 'shipment'] },
  { id: 'surcharge.dangerous', category: 'surcharge', label: 'Recargo por mercancía peligrosa', units: ['shipment', 'container', 'kg'] },
  { id: 'surcharge.overweight', category: 'surcharge', label: 'Recargo por sobrepeso', units: ['container', 'transport_unit', 'shipment'], unitByMode: { land: 'transport_unit', local: 'transport_unit', air: 'shipment' } },
  { id: 'surcharge.peak_season', category: 'surcharge', label: 'Recargo por temporada alta', units: ['container', 'kg', 'wm', 'shipment'], unitByMode: { air: 'kg' }, unitByService: { lcl: 'wm' } },

  // ---------- Seguros ----------
  { id: 'insurance.cargo', category: 'insurance', label: 'Seguro de mercancía', units: SHIP_OR_FIXED },
  { id: 'insurance.premium', category: 'insurance', label: 'Prima de seguro', units: SHIP_OR_FIXED },

  // ---------- Impuestos y derechos (concepts only: the app never computes taxes) ----------
  { id: 'taxes.dai', category: 'taxes', label: 'DAI', units: ['fixed'] },
  { id: 'taxes.iva', category: 'taxes', label: 'IVA', units: ['fixed'] },
  { id: 'taxes.isc', category: 'taxes', label: 'ISC', units: ['fixed'] },
  { id: 'taxes.fees', category: 'taxes', label: 'Tasas aplicables', units: ['fixed', 'shipment'] },

  // ---------- Cargos adicionales ----------
  { id: 'other.demurrage', category: 'other', label: 'Demurrage', modes: ['sea'], services: ['fcl'], units: ['day', 'container'] },
  { id: 'other.detention', category: 'other', label: 'Detention', modes: ['sea'], services: ['fcl'], units: ['day', 'container'] },
  { id: 'other.layover', category: 'other', label: 'Estadía', modes: ['land', 'local'], units: ['day', 'transport_unit'] },
  { id: 'other.custody', category: 'other', label: 'Custodia', units: ['shipment', 'day', 'transport_unit'] },
  { id: 'other.extra_inspection', category: 'other', label: 'Inspección extraordinaria', units: SHIP_OR_FIXED },
  { id: 'other.special_services', category: 'other', label: 'Servicios especiales', units: SHIP_OR_FIXED },
  { id: 'other.admin', category: 'other', label: 'Gastos administrativos', units: ['fixed', 'shipment'] },
];

const CUSTOM: readonly CatalogConcept[] = CHARGE_CATEGORIES.map((category) => ({
  id: customConceptId(category),
  category,
  label: CUSTOM_CONCEPT_LABEL,
  units: ['fixed', 'shipment'],
}));

export const CHARGE_CATALOG: readonly CatalogConcept[] = [...CONCEPTS, ...CUSTOM];

const BY_ID = new Map(CHARGE_CATALOG.map((c) => [c.id, c]));

export function conceptById(id: string | null | undefined): CatalogConcept | null {
  return id ? (BY_ID.get(id) ?? null) : null;
}

export function isCustomConcept(id: string | null | undefined): boolean {
  return !!id && id.endsWith(`.${CUSTOM_SUFFIX}`);
}

/** Context used to prioritize concepts and units. */
export interface CatalogContext {
  readonly mode: ServiceLine;
  readonly serviceType: ServiceType | null;
}

/**
 * 2 = typical for this service type, 1 = typical for this mode (or universal),
 * 0 = belongs to another mode (still selectable for multimodal operations).
 */
export function relevance(concept: CatalogConcept, ctx: CatalogContext): 0 | 1 | 2 {
  if (concept.services && ctx.serviceType && concept.services.includes(ctx.serviceType)) return 2;
  if (concept.unitByService && ctx.serviceType && concept.unitByService[ctx.serviceType] && (!concept.modes || concept.modes.includes(ctx.mode))) return 2;
  if (!concept.modes) return 1;
  if (concept.modes.includes(ctx.mode)) return concept.services && ctx.serviceType ? 1 : 2;
  // Customs-only work uses the customs, tax and additional catalog without a freight mode.
  return 0;
}

export interface ConceptOption {
  readonly concept: CatalogConcept;
  readonly relevant: boolean;
  readonly suggestedUnit: BillingUnit;
}

function normalize(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

/**
 * Concepts of one category, most relevant first; catalog order is kept within
 * each relevance level and the custom entry always comes last. `query` filters
 * by accent-insensitive substring.
 */
export function conceptsFor(category: ChargeCategory, ctx: CatalogContext, query = ''): ConceptOption[] {
  const q = normalize(query);
  return CHARGE_CATALOG.filter((c) => c.category === category && (!q || normalize(c.label).includes(q) || isCustomConcept(c.id)))
    .map((concept, index) => ({ concept, index, score: isCustomConcept(concept.id) ? -1 : relevance(concept, ctx) }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map(({ concept, score }) => ({ concept, relevant: score !== 0, suggestedUnit: suggestedUnit(concept, ctx) }));
}

/** Searches every category (used by the concept picker's global search). */
export function searchConcepts(query: string, ctx: CatalogContext): ConceptOption[] {
  const q = normalize(query);
  if (!q) return [];
  return CHARGE_CATALOG.filter((c) => !isCustomConcept(c.id) && normalize(c.label).includes(q))
    .map((concept) => ({ concept, relevant: relevance(concept, ctx) !== 0, suggestedUnit: suggestedUnit(concept, ctx) }))
    .sort((a, b) => Number(b.relevant) - Number(a.relevant));
}

/** Suggested billing unit for a concept in context (a hint, never enforced). */
export function suggestedUnit(concept: CatalogConcept, ctx: CatalogContext): BillingUnit {
  return (ctx.serviceType ? concept.unitByService?.[ctx.serviceType] : undefined) ?? concept.unitByMode?.[ctx.mode] ?? concept.units[0] ?? 'fixed';
}

/**
 * Units to offer for a charge: the concept's units first (suggested one at the
 * top), then every other billing unit so the user can always override.
 */
export function unitOptions(concept: CatalogConcept | null, ctx: CatalogContext, all: readonly BillingUnit[]): { unit: BillingUnit; suggested: boolean }[] {
  if (!concept) return all.map((unit) => ({ unit, suggested: false }));
  const first = suggestedUnit(concept, ctx);
  const ordered = [first, ...concept.units.filter((u) => u !== first), ...all.filter((u) => u !== first && !concept.units.includes(u))];
  return ordered.map((unit) => ({ unit, suggested: unit === first }));
}

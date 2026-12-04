import {
  CHARGE_CATALOG,
  conceptById,
  conceptsFor,
  CUSTOM_CONCEPT_LABEL,
  customConceptId,
  isCustomConcept,
  searchConcepts,
  suggestedUnit,
  unitOptions,
} from '../charge-catalog';
import { BILLING_UNITS, CONCEPT_ID_PATTERN, isBillingUnit } from '../charges';
import { CHARGE_CATEGORIES } from '../entities';

const unitOf = (id: string, mode: Parameters<typeof suggestedUnit>[1]['mode'], serviceType: Parameters<typeof suggestedUnit>[1]['serviceType']) =>
  suggestedUnit(conceptById(id)!, { mode, serviceType });

describe('standard charge catalog', () => {
  it('has unique, stable, well-formed ids and valid units', () => {
    const ids = CHARGE_CATALOG.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const c of CHARGE_CATALOG) {
      expect(c.id).toMatch(CONCEPT_ID_PATTERN);
      expect(c.id.startsWith(`${c.category}.`) || c.id.startsWith('local.')).toBe(true);
      expect(c.units.length).toBeGreaterThan(0);
      expect(c.units.every(isBillingUnit)).toBe(true);
    }
  });

  it('contains no prices, costs, rates or percentages', () => {
    for (const c of CHARGE_CATALOG) {
      const keys = Object.keys(c);
      expect(keys.some((k) => /price|cost|rate|amount|tariff|percent|minor/i.test(k))).toBe(false);
    }
    expect(JSON.stringify(CHARGE_CATALOG)).not.toMatch(/\d+\.\d+|%/);
  });

  it('offers "Otro — rubro personalizado" in every category', () => {
    for (const category of CHARGE_CATEGORIES) {
      const custom = conceptById(customConceptId(category));
      expect(custom).toMatchObject({ category, label: CUSTOM_CONCEPT_LABEL });
      expect(isCustomConcept(custom!.id)).toBe(true);
    }
  });

  it('includes the required concepts per category', () => {
    const labels = (category: (typeof CHARGE_CATEGORIES)[number]) => CHARGE_CATALOG.filter((c) => c.category === category).map((c) => c.label);
    expect(labels('freight')).toEqual(expect.arrayContaining(['Flete marítimo', 'Flete aéreo', 'Flete terrestre', 'Flete local']));
    expect(labels('origin')).toEqual(expect.arrayContaining(['Origin THC', 'VGM', 'Emisión de BL', 'Emisión de AWB', 'Emisión de carta porte', 'Sellos de contenedor']));
    expect(labels('destination')).toEqual(expect.arrayContaining(['Destination THC', 'Desconsolidación', 'Emisión de D/O', 'Gastos aeroportuarios']));
    expect(labels('customs')).toEqual(expect.arrayContaining(['Honorarios de agencia', 'Clasificación arancelaria', 'Gestión documental']));
    expect(labels('local_transport')).toEqual(expect.arrayContaining(['Traslado puerto-bodega', 'Retiro de contenedor', 'Transporte consolidado']));
    expect(labels('storage')).toEqual(expect.arrayContaining(['Almacenaje fiscal', 'Montacargas']));
    expect(labels('surcharge')).toEqual(expect.arrayContaining(['BAF', 'CAF', 'PSS', 'GRI', 'FSC', 'ISPS', 'Recargo por temporada alta']));
    expect(labels('insurance')).toEqual(expect.arrayContaining(['Seguro de mercancía', 'Prima de seguro']));
    expect(labels('taxes')).toEqual(expect.arrayContaining(['DAI', 'IVA', 'ISC', 'Tasas aplicables']));
    expect(labels('other')).toEqual(expect.arrayContaining(['Demurrage', 'Detention', 'Estadía', 'Gastos administrativos']));
  });
});

describe('suggested units', () => {
  it('follows the service: FCL per container, LCL per W/M, air per kg', () => {
    expect(unitOf('freight.ocean', 'sea', 'fcl')).toBe('container');
    expect(unitOf('origin.thc', 'sea', 'fcl')).toBe('container');
    expect(unitOf('origin.bl', 'sea', 'fcl')).toBe('shipment');
    expect(unitOf('other.detention', 'sea', 'fcl')).toBe('day');
    expect(unitOf('freight.ocean', 'sea', 'lcl')).toBe('wm');
    expect(unitOf('origin.consolidation', 'sea', 'lcl')).toBe('cbm');
    expect(unitOf('origin.export_docs', 'sea', 'lcl')).toBe('shipment');
    expect(unitOf('freight.air', 'air', 'general')).toBe('kg');
    expect(unitOf('surcharge.fsc', 'air', 'express')).toBe('kg');
    expect(unitOf('origin.awb', 'air', 'consolidated')).toBe('shipment');
    expect(unitOf('freight.road', 'land', 'ftl')).toBe('transport_unit');
    expect(unitOf('freight.road', 'land', 'ltl')).toBe('pallet');
  });

  it('lists the suggestion first and still offers every unit', () => {
    const options = unitOptions(conceptById('freight.ocean'), { mode: 'sea', serviceType: 'lcl' }, BILLING_UNITS);
    expect(options[0]).toEqual({ unit: 'wm', suggested: true });
    expect(options.map((o) => o.unit).sort()).toEqual([...BILLING_UNITS].sort());
    expect(options.filter((o) => o.suggested)).toHaveLength(1);
  });
});

describe('relevance ordering', () => {
  it('puts concepts of the current mode first but keeps the others for multimodal work', () => {
    const sea = conceptsFor('freight', { mode: 'sea', serviceType: 'fcl' });
    expect(sea[0]!.concept.id).toBe('freight.ocean');
    expect(sea.find((o) => o.concept.id === 'freight.air')).toMatchObject({ relevant: false });
    expect(sea[sea.length - 1]!.concept.id).toBe('freight.custom');

    const air = conceptsFor('origin', { mode: 'air', serviceType: 'general' });
    const awb = air.findIndex((o) => o.concept.id === 'origin.awb');
    const bl = air.findIndex((o) => o.concept.id === 'origin.bl');
    expect(awb).toBeLessThan(bl);
    expect(air[bl]!.relevant).toBe(false);
  });

  it('prioritizes service-specific concepts (FCL demurrage) over generic ones', () => {
    const fcl = conceptsFor('other', { mode: 'sea', serviceType: 'fcl' }).map((o) => o.concept.id);
    expect(fcl.indexOf('other.demurrage')).toBeLessThan(fcl.indexOf('other.custody'));
  });

  it('serves customs-only quotes with the customs vocabulary', () => {
    const customs = conceptsFor('customs', { mode: 'customs', serviceType: null });
    expect(customs.every((o) => o.relevant)).toBe(true);
    expect(conceptsFor('freight', { mode: 'customs', serviceType: null }).filter((o) => o.relevant).map((o) => o.concept.id)).toEqual([
      'freight.custom',
    ]);
  });

  it('searches every category without accents or case', () => {
    const hits = searchConcepts('emision', { mode: 'sea', serviceType: 'fcl' }).map((o) => o.concept.id);
    expect(hits).toEqual(expect.arrayContaining(['origin.bl', 'origin.awb', 'destination.delivery_order']));
    expect(hits[0]).toBe('origin.bl'); // relevant to sea first
    expect(searchConcepts('', { mode: 'sea', serviceType: null })).toEqual([]);
    expect(searchConcepts('ALMACENAJE', { mode: 'land', serviceType: 'ftl' })).toHaveLength(2);
  });

  it('returns null for unknown or removed ids (historical descriptions live on the charge)', () => {
    expect(conceptById('freight.teleport')).toBeNull();
    expect(conceptById(null)).toBeNull();
  });
});

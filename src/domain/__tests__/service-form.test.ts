import type { QuoteService } from '../logistics';
import { normalizeDraft, quoteToDraft, validateQuoteDraft, type QuoteDraft } from '../quote-rules';
import { EMPTY_DETAILS_DRAFT } from '../quote-rules';
import {
  clearFields,
  EMPTY_SERVICE_FORM,
  formKeyForPath,
  freightFields,
  incompatibleFields,
  keepServiceType,
  normalizeServiceForm,
  parseServiceForm,
  type ServiceForm,
  serviceFormFromService,
  serviceTypesFor,
} from '../service-form';
import type { Quote } from '../entities';

let n = 0;
const id = () => `row-${++n}`;

describe('dependent selectors', () => {
  it('offers the service types of each mode', () => {
    expect(serviceTypesFor('sea')).toEqual(['fcl', 'lcl']);
    expect(serviceTypesFor('land')).toEqual(['ftl', 'ltl']);
    expect(serviceTypesFor('air')).toEqual(['general', 'express', 'consolidated']);
    expect(serviceTypesFor('local')).toEqual(['dedicated', 'consolidated']);
    expect(serviceTypesFor('customs')).toEqual([]);
  });

  it('shows only the fields that apply', () => {
    expect(freightFields('sea', 'fcl')).toEqual(['containers', 'weightKg', 'freeDays', 'description']);
    expect(freightFields('sea', 'lcl')).toContain('chargeableWm');
    expect(freightFields('sea', 'lcl')).not.toContain('containers');
    expect(freightFields('air', 'express')).toEqual(expect.arrayContaining(['pieces', 'volumetricFactor', 'chargeableWeightKg']));
    expect(freightFields('land', 'ftl')).toEqual(expect.arrayContaining(['equipment', 'units']));
    expect(freightFields('sea', '')).toEqual([]);
    expect(freightFields('customs', '')).toEqual([]);
    expect(freightFields('sea', 'ftl')).toEqual([]); // invalid combination
  });

  it('keeps the service type only while it remains valid for the mode', () => {
    expect(keepServiceType('air', 'consolidated')).toBe('consolidated');
    expect(keepServiceType('local', 'consolidated')).toBe('consolidated');
    expect(keepServiceType('land', 'fcl')).toBe('');
    expect(keepServiceType('customs', 'fcl')).toBe('');
  });
});

describe('incompatible fields (no silent data loss)', () => {
  const fcl: ServiceForm = {
    ...EMPTY_SERVICE_FORM,
    serviceType: 'fcl',
    containers: [{ id: 'k1', type: '40HC', quantity: '2', note: '' }],
    weightKg: '18000',
    freeDays: '14',
    description: 'Repuestos',
  };

  it('lists typed fields that the target service does not use', () => {
    expect(incompatibleFields(fcl, 'sea', 'sea', 'lcl')).toEqual(['containers', 'freeDays']);
    expect(incompatibleFields(fcl, 'sea', 'customs', '')).toEqual(['containers', 'weightKg', 'freeDays', 'description']);
    expect(incompatibleFields(fcl, 'sea', 'sea', 'fcl')).toEqual([]);
  });

  it('while the target type is not chosen, keeps what any service of that mode could use', () => {
    const lcl: ServiceForm = { ...EMPTY_SERVICE_FORM, serviceType: 'lcl', weightKg: '900', volumeCbm: '3', chargeableWm: '3' };
    expect(incompatibleFields(lcl, 'sea', 'air', '')).toEqual(['volumeCbm', 'chargeableWm']);
    expect(incompatibleFields(lcl, 'sea', 'land', '')).toEqual(['chargeableWm']);
  });

  it('ignores empty fields', () => {
    expect(incompatibleFields({ ...EMPTY_SERVICE_FORM, serviceType: 'fcl' }, 'sea', 'air', 'general')).toEqual([]);
  });

  it('flags equipment that is not in the target catalog', () => {
    const ftl: ServiceForm = { ...EMPTY_SERVICE_FORM, serviceType: 'ftl', equipment: 'flatbed', units: '1' };
    expect(incompatibleFields(ftl, 'land', 'local', 'dedicated')).toEqual(['equipment']);
    expect(incompatibleFields({ ...ftl, equipment: 'box_truck' }, 'land', 'local', 'dedicated')).toEqual([]);
  });

  it('clears only the confirmed fields', () => {
    const cleared = clearFields(fcl, ['containers', 'freeDays']);
    expect(cleared.containers).toEqual([]);
    expect(cleared.freeDays).toBe('');
    expect(cleared.weightKg).toBe('18000');
    expect(cleared.description).toBe('Repuestos');
  });
});

describe('form ⇄ typed service', () => {
  const services: QuoteService[] = [
    {
      freight: { mode: 'sea', service: 'fcl', containers: [{ type: '40HC', quantity: 2, note: '' }, { type: 'OTHER', quantity: 1, note: "45' HC" }], cargoWeightKg: 18000.5, freeDays: 14, description: 'Repuestos' },
      customs: null,
    },
    {
      freight: { mode: 'sea', service: 'lcl', packages: { quantity: 6, type: 'pallet' }, grossWeightKg: 1200, volumeCbm: 4.25, dimensions: [{ quantity: 6, lengthCm: 120, widthCm: 100, heightCm: 110 }], chargeableWm: null, description: 'Textiles' },
      customs: { regime: 'import', description: 'Póliza definitiva' },
    },
    {
      freight: { mode: 'air', service: 'express', pieces: 3, grossWeightKg: 45.5, dimensions: [], volumetricFactor: null, chargeableWeightKg: 60, description: 'Muestras' },
      customs: null,
    },
    { freight: { mode: 'land', service: 'ftl', equipment: 'other', equipmentNote: 'Rastra 40 pies', units: 2, cargoWeightKg: 20000, description: '' }, customs: null },
    { freight: { mode: 'local', service: 'dedicated', equipment: 'panel', equipmentNote: '', units: 1, distanceKm: 32.5, description: '' }, customs: null },
    { freight: null, customs: { regime: 'export', description: 'DUA de exportación' } },
  ];

  it.each(services.map((s) => [s.freight?.mode ?? 'customs', s] as const))('round-trips a %s specification losslessly', (mode, service) => {
    const form = serviceFormFromService(service, id);
    const back = parseServiceForm(form, mode);
    expect(back.errors).toEqual({});
    expect(back.service).toEqual(service);
  });

  it('keeps "not specified" for legacy quotes (no inferred service)', () => {
    const form = serviceFormFromService(null, id);
    expect(parseServiceForm(form, 'sea')).toEqual({ service: null, errors: {} });
    expect(parseServiceForm(form, 'customs')).toEqual({ service: null, errors: {} });
  });

  it('reports format errors per field and per row', () => {
    const form: ServiceForm = {
      ...EMPTY_SERVICE_FORM,
      serviceType: 'lcl',
      weightKg: '12,5',
      volumeCbm: 'tres',
      dimensions: [{ id: 'd1', quantity: '2.5', length: '100', width: '80', height: '' }],
    };
    const { service, errors } = parseServiceForm(form, 'sea');
    expect(errors).toEqual({ volumeCbm: expect.any(String), 'dimensions.d1.quantity': 'Use un número entero.' });
    expect(service?.freight).toMatchObject({ grossWeightKg: 12.5 }); // decimal comma accepted
  });

  it('maps domain issue paths back to form fields and rows', () => {
    const form: ServiceForm = {
      ...EMPTY_SERVICE_FORM,
      containers: [{ id: 'k1', type: '20GP', quantity: '1', note: '' }, { id: 'k2', type: 'OTHER', quantity: '', note: '' }],
      dimensions: [{ id: 'd1', quantity: '1', length: '', width: '', height: '' }],
    };
    expect(formKeyForPath('service.freight.containers.1.quantity', form)).toBe('containers.k2.quantity');
    expect(formKeyForPath('service.freight.dimensions.0.lengthCm', form)).toBe('dimensions.d1.length');
    expect(formKeyForPath('service.freight.cargoWeightKg', form)).toBe('weightKg');
    expect(formKeyForPath('service.freight.packages.type', form)).toBe('packageType');
    expect(formKeyForPath('service.customs.regime', form)).toBe('customsRegime');
    expect(formKeyForPath('service.freight.service', form)).toBe('serviceType');
  });

  it('normalizes stored drafts defensively', () => {
    expect(normalizeServiceForm(null, id)).toBeNull();
    const f = normalizeServiceForm({ serviceType: 'warp', containers: [{ type: '99ZZ', quantity: 3 }, 'x'], includeCustoms: 'yes', weightKg: 5 }, id)!;
    expect(f.serviceType).toBe('');
    expect(f.containers).toHaveLength(1);
    expect(f.containers[0]!.type).toBe('20GP');
    expect(f.includeCustoms).toBe(false);
    expect(f.weightKg).toBe('');
  });
});

describe('Quote Builder draft validation', () => {
  const base: QuoteDraft = {
    customerName: 'Cliente Demo',
    origin: 'Shanghái',
    destination: 'Corinto',
    mode: 'sea',
    currency: 'USD',
    charges: [{ id: 'c1', category: 'freight', label: 'Flete marítimo', cost: '1000', sale: '1200', unit: 'container', quantity: '2', conceptId: 'freight.ocean' }],
    details: { ...EMPTY_DETAILS_DRAFT, issueDate: '2026-12-04', validUntil: '2026-12-19' },
    notes: '',
    serviceForm: { ...EMPTY_SERVICE_FORM, serviceType: 'fcl', containers: [{ id: 'k1', type: '40HC', quantity: '2', note: '' }] },
  };

  it('uses the service form and stores the typed spec', () => {
    const r = validateQuoteDraft(base);
    if (!r.ok) throw new Error(JSON.stringify(r.errors));
    expect(r.value.service?.freight).toMatchObject({ mode: 'sea', service: 'fcl', containers: [{ type: '40HC', quantity: 2 }] });
    expect(r.value.salePriceMinor).toBe(240_000);
  });

  it('keys domain errors by form row', () => {
    const r = validateQuoteDraft({ ...base, serviceForm: { ...base.serviceForm!, containers: [{ id: 'k9', type: '40HC', quantity: '0', note: '' }] } });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.serviceErrors?.['containers.k9.quantity']).toMatch(/mayor que cero/);
  });

  it('builds the USD/NIO rate from the typed form, as published', () => {
    const withNio = {
      ...base,
      charges: [...base.charges, { id: 'n', category: 'customs' as const, label: 'Trámite', cost: '1000', sale: '3662.43', currency: 'NIO' as const }],
    };
    const missing = validateQuoteDraft(withNio);
    expect(missing.ok).toBe(false);
    const bad = validateQuoteDraft({ ...withNio, rateForm: { rate: '36,6243', date: '', source: '' } });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(Object.keys(bad.errors.rateErrors ?? {}).sort()).toEqual(['date', 'source']);
    const ok = validateQuoteDraft({ ...withNio, rateForm: { rate: '36.6243', date: '2026-12-01', source: 'Tasa sintética de prueba' } });
    if (!ok.ok) throw new Error(JSON.stringify(ok.errors));
    expect(ok.value.exchangeRate).toEqual({ from: 'USD', to: 'NIO', rateMicros: 36_624_300, effectiveDate: '2026-12-01', source: 'Tasa sintética de prueba' });
    // C$ 3,662.43 / 36.6243 = US$ 100.00
    expect(ok.value.salePriceMinor).toBe(240_000 + 10_000);
  });

  it('keeps legacy quotes editable without inventing a service', () => {
    const legacy = {
      id: 'q1', reference: 'COT-1', customerName: 'Cliente', origin: 'A', destination: 'B', mode: 'land', currency: 'USD',
      salePriceMinor: 50_000, costItems: [{ id: 'x', label: 'Flete', amountMinor: 35_000 }], status: 'draft', notes: '',
      createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', isDemoData: true, version: 1, syncedVersion: 1,
    } as Quote;
    const { draft } = quoteToDraft(legacy, id);
    expect(draft.serviceForm?.serviceType).toBe('');
    const r = validateQuoteDraft(draft);
    if (!r.ok) throw new Error(JSON.stringify(r.errors));
    expect(r.value.service).toBeNull();
    expect(r.value.salePriceMinor).toBe(50_000);
  });

  it('restores Builder forms from an encrypted draft payload', () => {
    const restored = normalizeDraft(JSON.parse(JSON.stringify({ ...base, rateForm: { rate: '36.6', date: '2026-12-01', source: 'Prueba' } })), id)!;
    expect(restored.draft.serviceForm?.containers[0]).toMatchObject({ id: 'k1', type: '40HC', quantity: '2' });
    expect(restored.draft.rateForm).toEqual({ rate: '36.6', date: '2026-12-01', source: 'Prueba' });
    expect(restored.draft.charges[0]).toMatchObject({ unit: 'container', quantity: '2', conceptId: 'freight.ocean' });
  });
});

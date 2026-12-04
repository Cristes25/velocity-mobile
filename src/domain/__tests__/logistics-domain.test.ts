import { EMPTY_QUOTE_DETAILS, type CostItem, type ServiceLine } from '../entities';
import {
  airChargeableWeight,
  type AirSpec,
  containerSummary,
  dimensionsVolumeMilliCbm,
  emptyFreightSpec,
  type FreightSpec,
  incotermApplicability,
  isValidServiceCombination,
  lclChargeableWm,
  type QuoteService,
  type SeaFclSpec,
  type SeaLclSpec,
  serviceSpecRows,
  serviceSummaryLabel,
  suggestedChargeQuantity,
  suggestedWmMilli,
  volumetricWeightMilliKg,
} from '../logistics';
import { type QuoteDomainInput, validateForIssue, validateQuoteDomain, type ValidationIssue } from '../quote-validation';

/** Synthetic charge: fixed × 1 in pricing model v2. */
const fixed = (id: string, cost: number, sale: number, extra: Partial<CostItem> = {}): CostItem => ({
  id,
  label: 'Concepto sintético',
  category: 'freight',
  unit: 'fixed',
  quantityMilli: 1000,
  unitCostMinor: cost,
  unitSaleMinor: sale,
  amountMinor: cost,
  saleMinor: sale,
  ...extra,
});

function quote(mode: ServiceLine, service: QuoteService | null, over: Partial<QuoteDomainInput> = {}): QuoteDomainInput {
  return {
    mode,
    currency: 'USD',
    costItems: [fixed('c1', 100000, 125000)],
    salePriceMinor: 125000,
    details: EMPTY_QUOTE_DETAILS,
    service,
    exchangeRate: null,
    ...over,
  };
}

const freightOnly = (f: FreightSpec): QuoteService => ({ freight: f, customs: null });
const errors = (issues: ValidationIssue[]) => issues.filter((i) => i.severity === 'error');
const paths = (issues: ValidationIssue[]) => errors(issues).map((i) => i.path);

const FCL: SeaFclSpec = {
  mode: 'sea',
  service: 'fcl',
  containers: [
    { type: '40HC', quantity: 2, note: '' },
    { type: '20GP', quantity: 1, note: '' },
  ],
  cargoWeightKg: 31500.5,
  freeDays: 14,
  description: 'Mercancía general sintética',
};

const LCL: SeaLclSpec = {
  mode: 'sea',
  service: 'lcl',
  packages: { quantity: 12, type: 'pallet' },
  grossWeightKg: 2400,
  volumeCbm: 3.2,
  dimensions: [],
  chargeableWm: null,
  description: 'Repuestos sintéticos',
};

const AIR: AirSpec = {
  mode: 'air',
  service: 'general',
  pieces: 3,
  grossWeightKg: 100,
  dimensions: [{ quantity: 3, lengthCm: 100, widthCm: 80, heightCm: 60 }],
  volumetricFactor: 6000,
  chargeableWeightKg: null,
  description: 'Muestras sintéticas',
};

const SEA_EXPORT = { ...EMPTY_QUOTE_DETAILS, operationType: 'export' as const, incoterm: 'FCA' as const };

describe('service type combinations', () => {
  it('accepts only the service types of each mode', () => {
    expect(isValidServiceCombination('sea', 'fcl')).toBe(true);
    expect(isValidServiceCombination('sea', 'lcl')).toBe(true);
    expect(isValidServiceCombination('land', 'ftl')).toBe(true);
    expect(isValidServiceCombination('land', 'ltl')).toBe(true);
    for (const s of ['general', 'express', 'consolidated']) expect(isValidServiceCombination('air', s)).toBe(true);
    for (const s of ['dedicated', 'consolidated']) expect(isValidServiceCombination('local', s)).toBe(true);
    expect(isValidServiceCombination('sea', 'ftl')).toBe(false);
    expect(isValidServiceCombination('air', 'fcl')).toBe(false);
    expect(isValidServiceCombination('land', 'dedicated')).toBe(false);
    expect(isValidServiceCombination('customs', 'fcl')).toBe(false);
    expect(emptyFreightSpec('sea', 'ltl')).toBeNull();
  });

  it('rejects an invalid combination stored in a quote', () => {
    const bad = { ...FCL, mode: 'sea', service: 'ftl' } as unknown as FreightSpec;
    expect(paths(validateQuoteDomain(quote('sea', freightOnly(bad)), 'draft'))).toContain('service.freight.service');
  });

  it('requires the quote service line to match the freight mode', () => {
    expect(paths(validateQuoteDomain(quote('air', freightOnly(FCL)), 'draft'))).toContain('mode');
  });
});

describe('maritime FCL', () => {
  it('validates a complete quotation with several container types', () => {
    const result = validateForIssue(quote('sea', freightOnly(FCL), { details: SEA_EXPORT }));
    expect(result.errors).toEqual([]);
    expect(containerSummary(FCL.containers)).toBe("2 × 40' HC + 1 × 20' GP");
    expect(suggestedChargeQuantity('container', FCL)).toBe(3000);
    expect(suggestedChargeQuantity('day', FCL)).toBe(14000);
  });

  it('lets a draft stay incomplete but demands the essentials before issuance', () => {
    const empty = emptyFreightSpec('sea', 'fcl')!;
    expect(errors(validateQuoteDomain(quote('sea', freightOnly(empty)), 'draft'))).toEqual([]);
    expect(paths(validateQuoteDomain(quote('sea', freightOnly(empty)), 'issue'))).toEqual(
      expect.arrayContaining(['service.freight.containers', 'service.freight.cargoWeightKg', 'service.freight.description']),
    );
  });

  it('rejects non-positive container counts, unknown types and undescribed "Other" equipment', () => {
    const spec: SeaFclSpec = {
      ...FCL,
      containers: [
        { type: '40HC', quantity: 0, note: '' },
        { type: 'XX' as never, quantity: 1, note: '' },
        { type: 'OTHER', quantity: 1, note: '' },
      ],
    };
    const draft = paths(validateQuoteDomain(quote('sea', freightOnly(spec)), 'draft'));
    expect(draft).toEqual(expect.arrayContaining(['service.freight.containers.0.quantity', 'service.freight.containers.1.type']));
    expect(draft).not.toContain('service.freight.containers.2.note'); // optional while drafting
    expect(paths(validateQuoteDomain(quote('sea', freightOnly(spec)), 'issue'))).toContain('service.freight.containers.2.note');
  });

  it('rejects negative weights and out-of-range free days', () => {
    const spec = { ...FCL, cargoWeightKg: -1, freeDays: 400 };
    expect(paths(validateQuoteDomain(quote('sea', freightOnly(spec)), 'draft'))).toEqual(
      expect.arrayContaining(['service.freight.cargoWeightKg', 'service.freight.freeDays']),
    );
  });
});

describe('maritime LCL and W/M', () => {
  it('suggests W/M with the documented 1 CBM = 1,000 kg convention, never overriding an explicit value', () => {
    expect(suggestedWmMilli(3.2, 2400)).toBe(3200); // volume governs
    expect(suggestedWmMilli(3.2, 4500)).toBe(4500); // weight governs: 4.5 t
    expect(lclChargeableWm(LCL)).toEqual({ milli: 3200, basis: 'computed' });
    expect(lclChargeableWm({ ...LCL, chargeableWm: 5 })).toEqual({ milli: 5000, basis: 'explicit' });
    expect(suggestedWmMilli(3.2, null)).toBeNull();
    expect(suggestedChargeQuantity('wm', LCL)).toBe(3200);
  });

  it('computes volume from dimension lines exactly', () => {
    expect(dimensionsVolumeMilliCbm([{ quantity: 4, lengthCm: 120, widthCm: 100, heightCm: 150 }])).toBe(7200);
    expect(dimensionsVolumeMilliCbm([])).toBeNull();
  });

  it('requires packages, weight and volume before issuance and rejects negative or zero measures', () => {
    expect(validateForIssue(quote('sea', freightOnly(LCL))).errors).toEqual([]);
    const incomplete: SeaLclSpec = { ...LCL, packages: { quantity: null, type: null }, grossWeightKg: null, volumeCbm: null };
    expect(paths(validateQuoteDomain(quote('sea', freightOnly(incomplete)), 'issue'))).toEqual(
      expect.arrayContaining(['service.freight.packages.quantity', 'service.freight.packages.type', 'service.freight.grossWeightKg', 'service.freight.volumeCbm']),
    );
    const negative: SeaLclSpec = { ...LCL, volumeCbm: -0.5, dimensions: [{ quantity: 1, lengthCm: 0, widthCm: 10, heightCm: 10 }], chargeableWm: 0 };
    expect(paths(validateQuoteDomain(quote('sea', freightOnly(negative)), 'draft'))).toEqual(
      expect.arrayContaining(['service.freight.volumeCbm', 'service.freight.dimensions.0.lengthCm', 'service.freight.chargeableWm']),
    );
  });

  it('rejects more than three decimals in a measure', () => {
    expect(paths(validateQuoteDomain(quote('sea', freightOnly({ ...LCL, volumeCbm: 1.2345 })), 'draft'))).toContain('service.freight.volumeCbm');
  });
});

describe('ground FTL / LTL', () => {
  const FTL: FreightSpec = { mode: 'land', service: 'ftl', equipment: 'trailer_48', equipmentNote: '', units: 2, cargoWeightKg: 20000, description: 'Café verde sintético' };

  it('validates a full-truck quotation and suggests the unit count', () => {
    expect(validateForIssue(quote('land', freightOnly(FTL))).errors).toEqual([]);
    expect(suggestedChargeQuantity('transport_unit', FTL)).toBe(2000);
  });

  it('only accepts ground equipment types and positive unit counts', () => {
    const container = { ...FTL, equipment: '40HC' } as unknown as FreightSpec;
    const local = { ...FTL, equipment: 'pickup' } as unknown as FreightSpec;
    expect(paths(validateQuoteDomain(quote('land', freightOnly(container)), 'draft'))).toContain('service.freight.equipment');
    expect(paths(validateQuoteDomain(quote('land', freightOnly(local)), 'draft'))).toContain('service.freight.equipment');
    expect(paths(validateQuoteDomain(quote('land', freightOnly({ ...FTL, units: 0 })), 'draft'))).toContain('service.freight.units');
    expect(paths(validateQuoteDomain(quote('land', freightOnly({ ...FTL, units: 1.5 })), 'draft'))).toContain('service.freight.units');
  });

  it('validates LTL cargo', () => {
    const LTL: FreightSpec = {
      mode: 'land',
      service: 'ltl',
      packages: { quantity: 6, type: 'pallet' },
      grossWeightKg: 1800.25,
      volumeCbm: 7.2,
      dimensions: [{ quantity: 6, lengthCm: 120, widthCm: 100, heightCm: 100 }],
      description: 'Carga parcial sintética',
    };
    expect(validateForIssue(quote('land', freightOnly(LTL))).errors).toEqual([]);
    expect(suggestedChargeQuantity('pallet', LTL)).toBe(6000);
    expect(paths(validateQuoteDomain(quote('land', freightOnly({ ...LTL, grossWeightKg: null })), 'issue'))).toContain('service.freight.grossWeightKg');
  });
});

describe('air freight (general, express, consolidated)', () => {
  it('computes volumetric and chargeable weight with the factor chosen for the quote', () => {
    // 3 × 100 × 80 × 60 cm = 1,440,000 cm³ ÷ 6000 = 240 kg; ÷ 5000 = 288 kg.
    expect(volumetricWeightMilliKg(AIR.dimensions, 6000)).toBe(240_000);
    expect(volumetricWeightMilliKg(AIR.dimensions, 5000)).toBe(288_000);
    expect(airChargeableWeight(AIR)).toEqual({ milli: 240_000, basis: 'computed' });
    expect(airChargeableWeight({ ...AIR, grossWeightKg: 300 })).toEqual({ milli: 300_000, basis: 'computed' });
    expect(suggestedChargeQuantity('kg', AIR)).toBe(240_000);
    // 50.5 × 40.2 × 30.1 = 61,106.01 cm³ ÷ 6000 = 10.184335 kg → 10.184 (half away from zero).
    expect(volumetricWeightMilliKg([{ quantity: 1, lengthCm: 50.5, widthCm: 40.2, heightCm: 30.1 }], 6000)).toBe(10_184);
  });

  it('never assumes a volumetric factor', () => {
    const noFactor = { ...AIR, volumetricFactor: null };
    expect(volumetricWeightMilliKg(AIR.dimensions, null)).toBeNull();
    expect(airChargeableWeight(noFactor)).toBeNull();
    expect(errors(validateQuoteDomain(quote('air', freightOnly(noFactor)), 'draft'))).toEqual([]);
    expect(paths(validateQuoteDomain(quote('air', freightOnly(noFactor)), 'issue'))).toContain('service.freight.volumetricFactor');
    // An explicit chargeable weight is an accepted alternative.
    expect(validateForIssue(quote('air', freightOnly({ ...noFactor, chargeableWeightKg: 250 }))).errors).toEqual([]);
  });

  it('validates every air service type and the chargeable weight bounds', () => {
    for (const service of ['general', 'express', 'consolidated'] as const) {
      expect(validateForIssue(quote('air', freightOnly({ ...AIR, service }))).errors).toEqual([]);
    }
    expect(paths(validateQuoteDomain(quote('air', freightOnly({ ...AIR, chargeableWeightKg: 90 })), 'draft'))).toContain('service.freight.chargeableWeightKg');
    const belowVolumetric = validateQuoteDomain(quote('air', freightOnly({ ...AIR, chargeableWeightKg: 200 })), 'draft');
    expect(errors(belowVolumetric)).toEqual([]);
    expect(belowVolumetric.some((i) => i.severity === 'warning' && i.path === 'service.freight.chargeableWeightKg')).toBe(true);
    expect(paths(validateQuoteDomain(quote('air', freightOnly({ ...AIR, volumetricFactor: 0 })), 'draft'))).toContain('service.freight.volumetricFactor');
  });
});

describe('local transport', () => {
  const LOCAL: FreightSpec = { mode: 'local', service: 'dedicated', equipment: 'pickup', equipmentNote: '', units: 1, distanceKm: 35.5, description: 'Reparto sintético' };

  it('validates dedicated and consolidated services', () => {
    expect(validateForIssue(quote('local', freightOnly(LOCAL))).errors).toEqual([]);
    expect(validateForIssue(quote('local', freightOnly({ ...LOCAL, service: 'consolidated', distanceKm: null }))).errors).toEqual([]);
    expect(paths(validateQuoteDomain(quote('local', freightOnly({ ...LOCAL, distanceKm: -3 })), 'draft'))).toContain('service.freight.distanceKm');
    expect(paths(validateQuoteDomain(quote('local', freightOnly({ ...LOCAL, equipment: 'trailer_53' } as unknown as FreightSpec)), 'draft'))).toContain('service.freight.equipment');
  });

  it('rejects Incoterms, which do not apply to local transport', () => {
    const details = { ...EMPTY_QUOTE_DETAILS, incoterm: 'FCA' as const };
    expect(paths(validateQuoteDomain(quote('local', freightOnly(LOCAL), { details }), 'draft'))).toContain('details.incoterm');
  });
});

describe('customs brokerage', () => {
  const customsOnly: QuoteService = { freight: null, customs: { regime: 'import', description: 'Póliza de importación (demo)' } };
  const customsCharge = fixed('c1', 8000, 15000, { category: 'customs' });

  it('creates customs-only quotations with no freight mode or freight charge', () => {
    const q = quote('customs', customsOnly, { costItems: [customsCharge], salePriceMinor: 15000 });
    expect(validateForIssue(q).errors).toEqual([]);
    expect(serviceSummaryLabel('customs', customsOnly)).toBe('Aduana');
    expect(serviceSpecRows(customsOnly)).toEqual([
      { label: 'Servicio aduanal', value: 'Agenciamiento aduanero · Importación' },
      { label: 'Detalle aduanal', value: 'Póliza de importación (demo)' },
    ]);
  });

  it('does not require an Incoterm for customs-only work even for imports', () => {
    const details = { ...EMPTY_QUOTE_DETAILS, operationType: 'import' as const };
    expect(validateForIssue(quote('customs', customsOnly, { costItems: [customsCharge], details })).errors).toEqual([]);
  });

  it('rejects international freight charges and a freight service line on customs-only quotes', () => {
    const withFreight = quote('customs', customsOnly, { costItems: [customsCharge, fixed('c2', 1000, 2000, { category: 'freight' })] });
    expect(paths(validateQuoteDomain(withFreight, 'issue'))).toContain('charges.c2.category');
    expect(paths(validateQuoteDomain(quote('sea', customsOnly), 'draft'))).toContain('mode');
    expect(paths(validateQuoteDomain(quote('customs', freightOnly(FCL)), 'draft'))).toContain('mode');
  });

  it('combines freight forwarding and customs brokerage in one quotation', () => {
    const combined: QuoteService = { freight: FCL, customs: { regime: 'export', description: '' } };
    const q = quote('sea', combined, { details: SEA_EXPORT, costItems: [fixed('c1', 100000, 125000), customsCharge] });
    expect(validateForIssue(q).errors).toEqual([]);
    expect(serviceSummaryLabel('sea', combined)).toBe('Marítimo · FCL · Contenedor completo + Aduana');
  });

  it('requires the customs regime before issuance', () => {
    const noRegime: QuoteService = { freight: null, customs: { regime: null, description: '' } };
    expect(errors(validateQuoteDomain(quote('customs', noRegime, { costItems: [customsCharge] }), 'draft'))).toEqual([]);
    expect(paths(validateQuoteDomain(quote('customs', noRegime, { costItems: [customsCharge] }), 'issue'))).toContain('service.customs.regime');
  });
});

describe('Incoterms 2020 applicability', () => {
  it('distinguishes sea-only rules from rules for any mode', () => {
    expect(incotermApplicability('sea', 'FOB')).toBe('ok');
    expect(incotermApplicability('air', 'FOB')).toBe('sea_only');
    expect(incotermApplicability('land', 'CIF')).toBe('sea_only');
    expect(incotermApplicability('air', 'FCA')).toBe('ok');
    expect(incotermApplicability('local', 'DAP')).toBe('not_applicable');
    expect(incotermApplicability('customs', 'CIF')).toBe('ok');
    expect(incotermApplicability('sea', 'XYZ')).toBe('unknown');
  });

  it('rejects a sea-only rule on an air quote and warns about it on containerised cargo', () => {
    const fob = { ...EMPTY_QUOTE_DETAILS, incoterm: 'FOB' as const };
    expect(paths(validateQuoteDomain(quote('air', freightOnly(AIR), { details: fob }), 'draft'))).toContain('details.incoterm');
    const fcl = validateQuoteDomain(quote('sea', freightOnly(FCL), { details: fob }), 'issue');
    expect(errors(fcl)).toEqual([]);
    expect(fcl.some((i) => i.severity === 'warning' && i.path === 'details.incoterm')).toBe(true);
  });

  it('requires an Incoterm only for international imports/exports, and only at issuance', () => {
    const exportNoIncoterm = { ...EMPTY_QUOTE_DETAILS, operationType: 'export' as const };
    expect(errors(validateQuoteDomain(quote('sea', freightOnly(FCL), { details: exportNoIncoterm }), 'draft'))).toEqual([]);
    expect(paths(validateQuoteDomain(quote('sea', freightOnly(FCL), { details: exportNoIncoterm }), 'issue'))).toContain('details.incoterm');
    const localOp = { ...EMPTY_QUOTE_DETAILS, operationType: 'local' as const };
    expect(validateForIssue(quote('land', freightOnly(FTL_BASIC), { details: localOp })).errors).toEqual([]);
  });
});

const FTL_BASIC: FreightSpec = { mode: 'land', service: 'ftl', equipment: 'flatbed', equipmentNote: '', units: 1, cargoWeightKg: 5000, description: 'Maquinaria sintética' };

describe('legacy quotations', () => {
  it('are never assigned a service type and only get a warning before issuance', () => {
    const legacy = quote('sea', null);
    expect(validateQuoteDomain(legacy, 'draft')).toEqual([]);
    const issue = validateForIssue(legacy);
    expect(issue.ok).toBe(true);
    expect(issue.warnings.map((w) => w.path)).toEqual(['service']);
  });

  it('tolerates malformed synced data without throwing', () => {
    const junk = quote('sea', 'nonsense' as unknown as QuoteService, { costItems: [{ id: 'x' } as unknown as CostItem] });
    expect(() => validateQuoteDomain(junk, 'issue')).not.toThrow();
    expect(paths(validateQuoteDomain(junk, 'issue'))).toEqual(expect.arrayContaining(['service', 'charges.x.label', 'charges.x.cost']));
  });
});

import { toCommercialQuote } from '../commercial-quote';
import { escapeHtml, renderCommercialQuoteHtml } from '../commercial-quote-html';
import { EMPTY_QUOTE_DETAILS, type Quote } from '../entities';

/** Synthetic quote with distinctive internal values so leaks are detectable. */
const quote: Quote = {
  id: 'f2b8c3a4-1111-4111-8111-000000000001',
  reference: 'COT-F2B8C3',
  customerName: 'Importadora Demo <Central> & Cía',
  origin: 'Shanghái',
  destination: 'Managua',
  mode: 'sea',
  currency: 'USD',
  salePriceMinor: 395000,
  costItems: [
    { id: 'l1', category: 'origin', label: 'Manejo en origen', amountMinor: 11111, saleMinor: 25000 },
    { id: 'l2', category: 'freight', label: 'Flete marítimo 1x40HC', amountMinor: 277777, saleMinor: 320000 },
    { id: 'l3', category: 'destination', label: 'Desconsolidación', amountMinor: 33333, saleMinor: 40000 },
    { id: 'l4', category: 'destination', label: 'Seguro básico', amountMinor: 4444, saleMinor: 10000 },
  ],
  status: 'sent',
  notes: 'NOTA-INTERNA-SECRETA proveedor Naviera Demo tarifa neta',
  details: {
    ...EMPTY_QUOTE_DETAILS,
    contactName: 'María Demo',
    salesExecutive: 'Ejecutivo Demo',
    issueDate: '2026-12-04',
    validUntil: '2026-12-31',
    operationType: 'import',
    incoterm: 'FOB',
    paymentTerms: 'collect',
    equipment: '1x40HC',
    commodity: 'Repuestos <script>alert(1)</script>',
    pieces: 120,
    packageType: 'cajas',
    weightKg: 12500.5,
    freeDays: 14,
    terms: 'Línea 1\nLínea "2" con \'comillas\'',
  },
  createdAt: '2026-12-03T10:00:00.000Z',
  updatedAt: '2026-12-03T11:00:00.000Z',
  isDemoData: true,
  version: 7,
  syncedVersion: 5,
};

describe('toCommercialQuote (allow-listed export DTO)', () => {
  const dto = toCommercialQuote(quote, '2026-12-03');

  it('totals equal the sum of sale lines, with per-category subtotals', () => {
    expect(dto.totalMinor).toBe(25000 + 320000 + 40000 + 10000);
    expect(dto.total).toBe('US$ 3,950.00');
    expect(dto.sections.map((s) => [s.title, s.subtotal])).toEqual([
      ['Cargos de origen', 'US$ 250.00'],
      ['Flete', 'US$ 3,200.00'],
      ['Cargos de destino', 'US$ 500.00'],
    ]);
  });

  it('only lists categories that have concepts', () => {
    expect(dto.sections.map((s) => s.title)).not.toContain('Agenciamiento aduanal');
    expect(dto.sections.map((s) => s.title)).not.toContain('Transporte interno');
  });

  it('structurally excludes internal data', () => {
    const json = JSON.stringify(dto);
    for (const leak of [
      '111.11', '2,777.77', '333.33', '44.44', // internal costs
      'NOTA-INTERNA', 'Naviera', // internal notes / supplier
      'version', 'syncedVersion', 'createdAt', 'updatedAt', quote.id, // technical metadata
      'margin', 'markup', 'profit', 'Margen', 'Utilidad', 'amountMinor',
    ]) {
      expect(json).not.toContain(leak);
    }
    expect(Object.keys(dto).sort()).toEqual(
      [
        'code', 'contactName', 'currency', 'currencyLabel', 'customerName', 'exchangeNote', 'exclusions', 'isDemoData', 'issueDate',
        'salesExecutive', 'sections', 'service', 'specs', 'terms', 'total', 'totalMinor', 'totals', 'validUntil',
      ].sort(),
    );
  });

  it('omits empty optional fields instead of printing blanks', () => {
    const minimal = toCommercialQuote({ ...quote, details: undefined }, '2026-12-03');
    expect(minimal.contactName).toBeNull();
    expect(minimal.validUntil).toBeNull();
    expect(minimal.specs).toEqual([]);
    expect(minimal.issueDate).toBe('3 de diciembre de 2026');
    expect(minimal.terms).toContain('Tarifas sujetas');
  });

  it('exports legacy quotes (no per-line sale price) as a single agreed total', () => {
    const legacy = {
      ...quote,
      details: undefined,
      salePriceMinor: 420000,
      costItems: [{ id: 'c1', label: 'Flete aéreo', amountMinor: 250000 }],
    } as Quote;
    const dto2 = toCommercialQuote(legacy, '2026-12-03');
    expect(dto2.totalMinor).toBe(420000);
    expect(dto2.sections).toHaveLength(1);
    expect(JSON.stringify(dto2)).not.toContain('2,500.00');
  });

  it('formats mode-specific specifications', () => {
    expect(dto.specs).toEqual(
      expect.arrayContaining([
        { label: 'Equipo / contenedor', value: '1x40HC' },
        { label: 'Peso bruto', value: '12,500.5 kg' },
        { label: 'Días libres en destino', value: '14 días' },
        { label: 'Piezas', value: '120 cajas' },
      ]),
    );
  });
});

describe('renderCommercialQuoteHtml', () => {
  const html = renderCommercialQuoteHtml(toCommercialQuote(quote, '2026-12-03'));

  it('escapes user-entered text', () => {
    expect(html).not.toContain('<script>');
    expect(html).toContain('Repuestos &lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('Importadora Demo &lt;Central&gt; &amp; Cía');
    expect(html).toContain('Línea 1<br>Línea &quot;2&quot; con &#39;comillas&#39;');
    expect(escapeHtml('`"\'<>&')).toBe('&#96;&quot;&#39;&lt;&gt;&amp;');
  });

  it('loads no external resources and runs no scripts', () => {
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/(src|href)\s*=/i);
    expect(html).not.toMatch(/url\(/i);
    expect(html).not.toMatch(/https?:\/\//i);
    expect(html).toContain("default-src 'none'");
  });

  it('contains the commercial sections and no internal figures', () => {
    for (const part of ['COT-F2B8C3', 'TOTAL COTIZADO', 'US$ 3,950.00', 'Cargos de origen', 'Subtotal', 'Sello', 'Válida hasta el 31 de diciembre de 2026', 'FOB', 'Collect', 'datos sintéticos']) {
      expect(html).toContain(part);
    }
    for (const leak of ['111.11', '2,777.77', 'NOTA-INTERNA', 'Margen', 'Markup', 'Utilidad', 'Costo']) {
      expect(html).not.toContain(leak);
    }
  });
});

describe('toCommercialQuote — Phase 2 model', () => {
  const structured: Quote = {
    ...quote,
    currency: 'USD',
    service: {
      freight: { mode: 'sea', service: 'fcl', containers: [{ type: '40HC', quantity: 2, note: '' }], cargoWeightKg: 28000, freeDays: 14, description: 'Repuestos (demo)' },
      customs: { regime: 'import', description: '' },
    },
    exchangeRate: { from: 'NIO', to: 'USD', rateMicros: 27_304, effectiveDate: '2026-12-01', source: 'Tasa sintética de prueba' },
    costItems: [
      { id: 'f', category: 'freight', label: 'Flete marítimo', unit: 'container', quantityMilli: 2000, unitCostMinor: 138_888, unitSaleMinor: 160_000, amountMinor: 277_776, saleMinor: 320_000, currency: 'USD' },
      { id: 'a', category: 'customs', label: 'Agenciamiento aduanero', unit: 'fixed', quantityMilli: 1000, unitCostMinor: 300_000, unitSaleMinor: 366_200, amountMinor: 300_000, saleMinor: 366_200, currency: 'NIO' },
    ],
  };
  const dto = toCommercialQuote(structured, '2026-12-03');

  it('prints quantity × unit SALE price and converts the other currency with a disclosed rate', () => {
    const lines = dto.sections.flatMap((s) => s.lines);
    expect(lines).toEqual([
      { concept: 'Flete marítimo', unit: 'Contenedor', quantity: '2', unitPrice: 'US$ 1,600.00', amount: 'US$ 3,200.00' },
      // each line keeps its own currency; only the grand total is converted
      { concept: 'Agenciamiento aduanero', unit: 'Cargo fijo', quantity: '1', unitPrice: 'C$ 3,662.00', amount: 'C$ 3,662.00' },
    ]);
    expect(dto.totals.map((t) => t.amount)).toEqual(['US$ 3,200.00', 'C$ 3,662.00']);
    expect(dto.totalMinor).toBe(320_000 + 9_999);
    expect(dto.exchangeNote).toContain('Total en USD');
    expect(dto.exchangeNote).toContain('1 de diciembre de 2026');
    expect(dto.exchangeNote).toContain('Tasa sintética de prueba');
    const json = JSON.stringify(dto);
    for (const leak of ['1,388.88', '2,777.76', '3,000.00', 'unitCost', 'amountMinor']) expect(json).not.toContain(leak);
  });

  it('uses the structured specification and service label', () => {
    expect(dto.service.modeLabel).toBe('Marítimo · FCL · Contenedor completo + Aduana');
    expect(dto.specs).toEqual(
      expect.arrayContaining([
        { label: 'Contenedores', value: "2 × 40' HC" },
        { label: 'Peso de la carga', value: '28,000 kg' },
        { label: 'Servicio aduanal', value: 'Agenciamiento aduanero · Importación' },
      ]),
    );
  });

  it('never adds currencies when the rate is missing', () => {
    const noRate = toCommercialQuote({ ...structured, exchangeRate: null }, '2026-12-03');
    expect(noRate.totalMinor).toBeNull();
    expect(noRate.total).toBe('US$ 3,200.00 + C$ 3,662.00');
    expect(noRate.exchangeNote).toBeNull();
  });

  it('exports customs-only quotations', () => {
    const customs = toCommercialQuote(
      {
        ...quote,
        mode: 'customs',
        details: { ...EMPTY_QUOTE_DETAILS, operationType: 'import' },
        service: { freight: null, customs: { regime: 'import', description: '' } },
        costItems: [{ id: 'c', category: 'customs', label: 'Gestión aduanera', amountMinor: 8000, saleMinor: 15000 }],
      },
      '2026-12-03',
    );
    expect(customs.service.modeLabel).toBe('Aduana');
    expect(customs.total).toBe('US$ 150.00');
    expect(renderCommercialQuoteHtml(customs)).not.toMatch(/<script/i);
  });
});

describe('Phase 4 — commercial document', () => {
  const longText = 'Descripción extensa de mercancía sintética '.repeat(12).trim();
  const many: Quote = {
    ...quote,
    currency: 'USD',
    service: {
      freight: {
        mode: 'sea',
        service: 'fcl',
        containers: [{ type: '40HC', quantity: 2, note: '' }],
        cargoWeightKg: 28000,
        freeDays: 14,
        description: `Repuestos <b>demo</b> ${longText}`,
      },
      customs: null,
    },
    exchangeRate: null,
    costItems: [
      ...Array.from({ length: 30 }, (_, i) => ({
        id: `x${i}`,
        category: 'origin' as const,
        label: `Cargo sintético <i>${i}</i>`,
        unit: 'container' as const,
        quantityMilli: 2000,
        unitCostMinor: 77_701,
        unitSaleMinor: 10_000,
        amountMinor: 155_402,
        saleMinor: 20_000,
        currency: 'USD' as const,
      })),
      { id: 'n', category: 'customs', label: 'Trámite local', unit: 'fixed', quantityMilli: 1000, unitCostMinor: 88_801, unitSaleMinor: 150_000, amountMinor: 88_801, saleMinor: 150_000, currency: 'NIO' },
    ],
  };
  const dto = toCommercialQuote(many, '2026-12-03');
  const html = renderCommercialQuoteHtml(dto);

  it('exposes service type, logistics specs, units, quantities and unit SALE prices only', () => {
    expect(dto.service.transportMode).toBe('Marítimo');
    expect(dto.service.serviceType).toContain('FCL');
    expect(dto.specs).toEqual(expect.arrayContaining([{ label: 'Contenedores', value: "2 × 40' HC" }]));
    const lines = dto.sections.flatMap((s) => s.lines);
    expect(lines).toHaveLength(31);
    expect(lines[0]).toEqual({ concept: 'Cargo sintético <i>0</i>', unit: 'Contenedor', quantity: '2', unitPrice: 'US$ 100.00', amount: 'US$ 200.00' });
    const json = JSON.stringify(dto);
    for (const leak of ['777.01', '1,554.02', '888.01', 'unitCost', 'NOTA-INTERNA', 'Naviera', 'margin', 'profit', 'version', quote.id]) {
      expect(json).not.toContain(leak);
    }
  });

  it('keeps totals separated by currency when no rate is given', () => {
    expect(dto.totals.map((t) => [t.currency, t.amount])).toEqual([
      ['USD', 'US$ 6,000.00'],
      ['NIO', 'C$ 1,500.00'],
    ]);
    expect(dto.totalMinor).toBeNull();
    expect(html).toContain('Por moneda, sin convertir');
    expect(html).toContain('class="cur-totals"');
  });

  it('renders the five charge columns, escapes concept and spec text and lists the exclusions', () => {
    for (const h of ['<th>Concepto</th>', '<th>Unidad</th>', 'Cantidad', 'Precio unitario', 'Total']) expect(html).toContain(h);
    expect(html).toContain('Cargo sintético &lt;i&gt;29&lt;/i&gt;');
    expect(html).toContain('Repuestos &lt;b&gt;demo&lt;/b&gt;');
    expect(html).not.toMatch(/<i>[0-9]|<b>demo/); // the brand mark uses empty <i></i>
    expect(html).toContain('No incluye:');
    for (const x of dto.exclusions) expect(html).toContain(escapeHtml(x));
    for (const leak of ['777.01', '888.01', 'Costo', 'Margen', 'Utilidad', 'Markup']) expect(html).not.toContain(leak);
  });

  it('is laid out for long content on several A4 pages without clipping', () => {
    expect(html).toContain('@page');
    expect(html).toContain('table-header-group'); // column headers repeat on each page
    expect(html).toMatch(/break-inside:\s*avoid/);
    expect(html).toMatch(/overflow-wrap:\s*anywhere/);
    expect(html).toContain(escapeHtml(longText.slice(0, 40)));
    expect(html).not.toMatch(/(src|href)\s*=|https?:\/\/|url\(/i);
  });
});

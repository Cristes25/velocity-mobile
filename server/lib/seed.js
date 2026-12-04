'use strict';
/** Synthetic demonstration records (COP3655). No real customers, rates or documents. */

function seedDemoData(record) {
  const now = Date.now();
  const iso = (minutesAgo) => new Date(now - minutesAgo * 60_000).toISOString();
  const day = (offsetDays) => new Date(now + offsetDays * 86_400_000).toISOString().slice(0, 10);
  // Synthetic Quote Studio data: [category, concept, costMinor, saleMinor]. Sale total = sum of line sales.
  const quotes = [
    {
      id: 'DEMO-Q-0001', customerName: 'Distribuidora Demo Norte', origin: 'Managua', destination: 'Miami', mode: 'air', currency: 'USD', status: 'accepted',
      lines: [['origin', 'Manejo y documentación en origen', 30000, 45000], ['freight', 'Flete aéreo general', 250000, 310000], ['destination', 'Entrega en destino', 20000, 30000], ['other', 'Seguro de carga', 15000, 25000]],
      details: { contactName: 'Contacto Demo A', salesExecutive: 'Ejecutivo Demo', operationType: 'export', incoterm: 'FCA', paymentTerms: 'prepaid', transitTime: '2 a 3 días', commodity: 'Textiles (demo)', pieces: 12, packageType: 'cajas', weightKg: 380, volumeM3: 2.1, dimensions: '12 × 60×40×40 cm' },
      // Volumetric factor chosen for this synthetic quote only; the app never assumes one.
      service: { freight: { mode: 'air', service: 'general', pieces: 12, grossWeightKg: 380, dimensions: [{ quantity: 12, lengthCm: 60, widthCm: 40, heightCm: 40 }], volumetricFactor: 6000, chargeableWeightKg: null, description: 'Textiles (demo)' }, customs: null },
    },
    {
      id: 'DEMO-Q-0002', customerName: 'Cooperativa Demo Café', origin: 'Matagalpa', destination: 'Puerto Corinto', mode: 'land', currency: 'NIO', status: 'sent',
      lines: [['local_transport', 'Transporte terrestre rastra 48 pies', 1200000, 1550000], ['origin', 'Estiba en origen', 150000, 220000]],
      details: { contactName: 'Contacto Demo B', salesExecutive: 'Ejecutivo Demo', operationType: 'local', paymentTerms: 'prepaid', equipment: 'Rastra 48 pies', transitTime: '1 día', commodity: 'Café verde en sacos (demo)', pieces: 275, packageType: 'sacos', weightKg: 18975 },
      service: { freight: { mode: 'land', service: 'ftl', equipment: 'trailer_48', equipmentNote: '', units: 1, cargoWeightKg: 18975, description: 'Café verde en sacos (demo)' }, customs: null },
    },
    {
      id: 'DEMO-Q-0003', customerName: 'Comercial Demo Pacífico', origin: 'Puerto Corinto', destination: 'Houston', mode: 'sea', currency: 'USD', status: 'draft',
      lines: [['freight', 'Flete marítimo 1x40HC', 290000, 335000], ['origin', 'Documentación de exportación', 25000, 40000], ['destination', 'Gastos portuarios en destino', 40000, 55000], ['customs', 'Trámite aduanero de exportación', 18000, 30000]],
      details: { contactName: 'Contacto Demo C', salesExecutive: 'Ejecutivo Demo', operationType: 'export', incoterm: 'FOB', paymentTerms: 'collect', equipment: '1x40HC', transitTime: '6 a 8 días', commodity: 'Productos agrícolas procesados (demo)', pieces: 20, packageType: 'pallets', weightKg: 14200, volumeM3: 58, freeDays: 14 },
      // Combined freight forwarding + customs brokerage.
      service: { freight: { mode: 'sea', service: 'fcl', containers: [{ type: '40HC', quantity: 1, note: '' }], cargoWeightKg: 14200, freeDays: 14, description: 'Productos agrícolas procesados (demo)' }, customs: { regime: 'export', description: 'Trámite de exportación (demo)' } },
    },
  ];
  const BLANK = { contactName: '', salesExecutive: '', issueDate: '', validUntil: '', operationType: null, incoterm: null, paymentTerms: null, equipment: '', transitTime: '', commodity: '', pieces: null, packageType: '', weightKg: null, volumeM3: null, dimensions: '', freeDays: null, terms: '' };
  for (const q of quotes) {
    record('quote', q.id, {
      id: q.id, reference: q.id.replace('DEMO-Q', 'COT-DEMO'), customerName: q.customerName, origin: q.origin, destination: q.destination,
      mode: q.mode, currency: q.currency,
      salePriceMinor: q.lines.reduce((sum, l) => sum + l[3], 0),
      costItems: q.lines.map(([category, label, amountMinor, saleMinor], i) => ({ id: `${q.id}-c${i}`, category, label, amountMinor, saleMinor })),
      details: { ...BLANK, ...q.details, issueDate: day(-1), validUntil: day(14) },
      service: q.service ?? null,
      status: q.status, notes: 'Dato sintético de demostración (nota interna).', createdAt: iso(600), updatedAt: iso(120), isDemoData: true,
    });
  }
  const shipments = [
    ['DEMO-S-0001', 'DEMO-Q-0001', 'Distribuidora Demo Norte', 'Managua', 'Miami', 'air', 'in_transit'],
    ['DEMO-S-0002', null, 'Ferretería Demo León', 'León', 'Managua', 'local', 'incident'],
    ['DEMO-S-0003', null, 'Agroexport Demo', 'Chinandega', 'San José', 'land', 'at_customs'],
  ];
  for (const [id, quoteId, customerName, origin, destination, mode, status] of shipments) {
    record('shipment', id, {
      id, reference: id.replace('DEMO-S', 'ENV-DEMO'), quoteId, customerName, origin, destination, mode, status,
      events: [
        { id: `${id}-e0`, status: 'pending', note: 'Registrado (demo)', occurredAt: iso(300) },
        { id: `${id}-e1`, status, note: 'Actualización sintética', occurredAt: iso(90) },
      ],
      evidence: [], updatedAt: iso(90), isDemoData: true,
    });
  }
}

module.exports = { seedDemoData };

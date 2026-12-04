/// <reference types="node" />
import type { AddressInfo } from 'node:net';

import { MutableObservable } from '@/core/observable';
import { LocalStore } from '@/data/local-store';
import { InvalidTransitionError, QuoteValidationError } from '@/data/repositories/contracts';
import { LocalQuoteRepository, LocalShipmentRepository } from '@/data/repositories/local-repositories';
import { AuthService } from '@/data/sync/auth-service';
import { SyncEngine } from '@/data/sync/sync-engine';
import { EMPTY_QUOTE_DETAILS, type Quote, type Shipment } from '@/domain/entities';
import type { QuoteService } from '@/domain/logistics';
import { shipmentIdForQuote } from '@/domain/shipment-conversion';
import { calculateQuoteFinancials, priceQuote, quoteFinancials } from '@/domain/pricing';
import { EMPTY_DETAILS_DRAFT, type QuoteDraft, validateQuoteDraft, type ValidQuoteInput } from '@/domain/quote-rules';
import { runMigrations } from '@/infrastructure/db/migrations';
import type { ConnectivityState } from '@/infrastructure/network/connectivity-service';
import { HttpClient } from '@/infrastructure/network/http-client';
import { SessionStore } from '@/infrastructure/security/session-store';
import type { SecureKeyValue } from '@/infrastructure/storage/secure-kv';
import { nodeFetch } from '@/test-support/node-fetch';
import { createNodeSqlite, NodeAesGcmCipher } from '@/test-support/node-sqlite';

/* eslint-disable @typescript-eslint/no-require-imports */
const { createServer } = require('../../../server/sync-server.js');
const { hashPassword } = require('../../../server/lib/auth.js');
/* eslint-enable @typescript-eslint/no-require-imports */

const FAST = { N: 1024, r: 8, p: 1, keyLen: 64 };
const PASSWORD = 'contraseña-sintética-1';

let n = 0;
const newId = () => `20000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
const clock = { now: () => new Date().toISOString() };

const memoryKv = (): SecureKeyValue => {
  const map = new Map<string, string>();
  return {
    getItem: async (k) => map.get(k) ?? null,
    setItem: async (k, v) => void map.set(k, v),
    deleteItem: async (k) => void map.delete(k),
  };
};

async function device() {
  const db = createNodeSqlite();
  await runMigrations(db);
  const local = new LocalStore(db, new NodeAesGcmCipher(), clock, newId);
  return { db, local, quotes: new LocalQuoteRepository(local), shipments: new LocalShipmentRepository(local) };
}

const FCL_SERVICE: QuoteService = {
  freight: {
    mode: 'sea',
    service: 'fcl',
    containers: [
      { type: '40HC', quantity: 2, note: '' },
      { type: 'FR', quantity: 1, note: '' },
    ],
    cargoWeightKg: 41000,
    freeDays: 14,
    description: 'Maquinaria sintética',
  },
  customs: { regime: 'import', description: 'Importación definitiva (demo)' },
};

const RATE = { from: 'NIO' as const, to: 'USD' as const, rateMicros: 27_304, effectiveDate: '2026-12-01', source: 'Tasa sintética de prueba' };

const seaDraft: QuoteDraft = {
  customerName: 'Importadora Sintética',
  origin: 'Shanghái',
  destination: 'Managua',
  mode: 'sea',
  currency: 'USD',
  details: { ...EMPTY_DETAILS_DRAFT, operationType: 'import', incoterm: 'FCA' },
  notes: '',
  service: FCL_SERVICE,
  exchangeRate: RATE,
  charges: [
    { id: 'f', category: 'freight', label: 'Flete marítimo', cost: '1500', sale: '1850', unit: 'container', quantity: '3' },
    { id: 'k', category: 'destination', label: 'Manejo por kg', cost: '0.04', sale: '0.05', unit: 'kg', quantity: '41000' },
    { id: 'a', category: 'customs', label: 'Agenciamiento', cost: '3000', sale: '3662', currency: 'NIO' },
  ],
};

function valid(draft: QuoteDraft): ValidQuoteInput {
  const r = validateQuoteDraft(draft);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.value;
}

/** A quote exactly as the app stored it before Phase 2 (no service, no unit fields). */
const legacyInput = {
  details: EMPTY_QUOTE_DETAILS,
  customerName: 'Cliente histórico sintético',
  origin: 'Managua',
  destination: 'León',
  mode: 'land' as const,
  currency: 'NIO' as const,
  salePriceMinor: 150_000,
  costItems: [{ id: 'c1', label: 'Transporte', amountMinor: 100_000 }],
  notes: '',
};

describe('Phase 2 persistence (encrypted SQLite + outbox)', () => {
  it('reads records stored before Phase 2 without rewriting them or changing their results', async () => {
    const { db, local, quotes } = await device();
    const created = await quotes.create(legacyInput);
    const before = db.raw.prepare('SELECT payload FROM quotes').all();
    const outboxBefore = db.raw.prepare('SELECT payload FROM sync_outbox').all();

    const loaded = (await quotes.getById(created.id))!;
    await quotes.list();
    expect(loaded.service).toBeNull(); // not inferred
    expect(quoteFinancials(loaded)).toEqual(
      calculateQuoteFinancials([{ amountMinor: 100_000, currency: 'NIO' }], { amountMinor: 150_000, currency: 'NIO' }),
    );
    // Reading is side-effect free: ciphertext rows and the pending operation are untouched.
    expect(db.raw.prepare('SELECT payload FROM quotes').all()).toEqual(before);
    expect(db.raw.prepare('SELECT payload FROM sync_outbox').all()).toEqual(outboxBefore);
    expect((await local.listOperations()).items[0]!.payload).not.toHaveProperty('service');
  });

  it('stores the structured service, unit pricing and exchange rate only as ciphertext', async () => {
    const { db, local, quotes } = await device();
    const created = await quotes.create(valid(seaDraft));
    const dump = JSON.stringify(db.raw.prepare('SELECT payload FROM quotes UNION ALL SELECT payload FROM sync_outbox').all());
    for (const secret of ['40HC', 'Maquinaria', 'container', 'Tasa sintética', 'Agenciamiento']) expect(dump).not.toContain(secret);

    const loaded = (await quotes.getById(created.id))!;
    expect(loaded.service).toEqual(FCL_SERVICE);
    expect(loaded.exchangeRate).toEqual(RATE);
    expect(loaded.costItems.map((c) => [c.unit, c.quantityMilli, c.currency])).toEqual([
      ['container', 3000, 'USD'],
      ['kg', 41_000_000, 'USD'],
      ['fixed', 1000, 'NIO'],
    ]);
    const [op] = (await local.listOperations()).items;
    expect((op!.payload as Quote).service).toEqual(FCL_SERVICE);
    const pricing = priceQuote(loaded);
    // 3 × 1,850 + 41,000 × 0.05 + C$ 3,662 × 0.027304 → 5,550.00 + 2,050.00 + 99.99
    expect(pricing.total!.salePrice.amountMinor).toBe(555_000 + 205_000 + 9_999);
    expect(pricing.byCurrency.map((c) => c.currency)).toEqual(['USD', 'NIO']);
  });

  it('blocks issuance of an incomplete structured quote without writing anything', async () => {
    const { local, quotes } = await device();
    const incomplete = { ...FCL_SERVICE, freight: { ...FCL_SERVICE.freight!, description: '', containers: [] } } as QuoteService;
    const created = await quotes.create(valid({ ...seaDraft, service: incomplete }));
    const opsBefore = (await local.operationCounts()).pending;

    const attempt = quotes.changeStatus(created.id, 'sent');
    await expect(attempt).rejects.toBeInstanceOf(QuoteValidationError);
    await expect(quotes.changeStatus(created.id, 'sent')).rejects.toBeInstanceOf(InvalidTransitionError); // existing screens show it
    expect((await quotes.getById(created.id))!.status).toBe('draft');
    expect((await local.operationCounts()).pending).toBe(opsBefore);

    await quotes.update(created.id, valid(seaDraft));
    expect((await quotes.changeStatus(created.id, 'sent')).status).toBe('sent');
  });

  it('runs customs-only work end to end, including conversion to a shipment', async () => {
    const { quotes, shipments } = await device();
    const customs = await quotes.create(
      valid({
        ...seaDraft,
        mode: 'customs',
        details: EMPTY_DETAILS_DRAFT,
        service: { freight: null, customs: { regime: 'import', description: '' } },
        exchangeRate: null,
        charges: [{ id: 'c', category: 'customs', label: 'Gestión aduanera', cost: '120', sale: '200' }],
      }),
    );
    await quotes.changeStatus(customs.id, 'sent');
    await quotes.changeStatus(customs.id, 'accepted');
    const shipment = await shipments.createFromQuote(customs.id);
    expect(shipment.mode).toBe('customs');
  });

  it('re-validates before converting to a shipment (data may arrive by sync)', async () => {
    const { local, shipments } = await device();
    // An accepted quote whose spec lost its required description on another device.
    const broken = await local.commit<Quote>('quote', null, () => ({
      ...valid(seaDraft),
      service: { ...FCL_SERVICE, freight: { ...FCL_SERVICE.freight!, description: '' } } as QuoteService,
      id: newId(),
      reference: 'COT-SYNC01',
      status: 'accepted',
      createdAt: clock.now(),
      updatedAt: clock.now(),
      isDemoData: true,
      version: 1,
      syncedVersion: 0,
    }));
    await expect(shipments.createFromQuote(broken.id)).rejects.toBeInstanceOf(QuoteValidationError);
  });
});

async function acceptedQuote(quotes: LocalQuoteRepository, draft: QuoteDraft = seaDraft): Promise<Quote> {
  const created = await quotes.create(
    valid({ ...draft, notes: 'Coordinar cita de descarga (nota operativa demo)', details: { ...draft.details, commodity: 'Maquinaria sintética', transitTime: '28 días' } }),
  );
  await quotes.changeStatus(created.id, 'sent');
  return quotes.changeStatus(created.id, 'accepted');
}

describe('Phase 4 quotation → shipment conversion', () => {
  it('transfers the logistics specification and the commercial reference, never costs', async () => {
    const { db, quotes, shipments } = await device();
    const quote = await acceptedQuote(quotes);
    const s = await shipments.createFromQuote(quote.id);

    expect(s.id).toBe(shipmentIdForQuote(quote.id));
    expect(s.reference).toBe(quote.reference.replace('COT-', 'ENV-'));
    expect(s).toMatchObject({ quoteId: quote.id, mode: 'sea', origin: 'Shanghái', destination: 'Managua', status: 'pending' });
    expect(s.logistics).toMatchObject({
      quoteReference: quote.reference,
      service: FCL_SERVICE,
      incoterm: 'FCA',
      operationType: 'import',
      commodity: 'Maquinaria sintética',
      transitTime: '28 días',
      notes: 'Coordinar cita de descarga (nota operativa demo)',
    });
    expect(s.logistics!.specs).toEqual(expect.arrayContaining([{ label: 'Contenedores', value: "2 × 40' HC + 1 × Flat Rack" }]));
    const json = JSON.stringify(s);
    for (const leak of ['amountMinor', 'saleMinor', 'unitCost', 'margin', 'profit', 'exchangeRate', 'costItems']) expect(json).not.toContain(leak);
    // Stored encrypted like every other record.
    expect(JSON.stringify(db.raw.prepare('SELECT payload FROM shipments').all())).not.toContain('Maquinaria');
  });

  it('creates exactly one shipment and one sync operation for repeated or concurrent taps', async () => {
    const { local, quotes, shipments } = await device();
    const quote = await acceptedQuote(quotes);
    const opsBefore = (await local.listOperations()).items.length;

    const [a, b, c] = await Promise.all([shipments.createFromQuote(quote.id), shipments.createFromQuote(quote.id), shipments.createFromQuote(quote.id)]);
    const again = await shipments.createFromQuote(quote.id); // a later tap, after the first finished
    expect(new Set([a.id, b.id, c.id, again.id]).size).toBe(1);
    expect((await shipments.list()).filter((s) => s.quoteId === quote.id)).toHaveLength(1);
    const ops = (await local.listOperations()).items.slice(opsBefore);
    expect(ops.filter((o) => o.entity === 'shipment')).toHaveLength(1);
  });

  it('finds shipments created before Phase 4 (random id, no snapshot) instead of duplicating them', async () => {
    const { local, quotes, shipments } = await device();
    const quote = await acceptedQuote(quotes);
    const legacyId = newId();
    await local.commit<Shipment>('shipment', legacyId, () => ({
      id: legacyId,
      reference: 'ENV-LEGACY',
      quoteId: quote.id,
      customerName: quote.customerName,
      origin: quote.origin,
      destination: quote.destination,
      mode: quote.mode,
      status: 'pending',
      events: [],
      evidence: [],
      version: 1,
      syncedVersion: 0,
      updatedAt: clock.now(),
      isDemoData: true,
    }));
    const s = await shipments.createFromQuote(quote.id);
    expect(s.id).toBe(legacyId);
    expect(s.logistics).toBeUndefined(); // not invented after the fact
    expect(await shipments.list()).toHaveLength(1);
  });

  it('still refuses quotations that are not accepted', async () => {
    const { quotes, shipments } = await device();
    const draft = await quotes.create(valid(seaDraft));
    await expect(shipments.createFromQuote(draft.id)).rejects.toBeInstanceOf(InvalidTransitionError);
    expect(await shipments.list()).toHaveLength(0);
  });
});

describe('Phase 2 synchronization against the demo server', () => {
  let demo: ReturnType<typeof createServer>;
  let base: string;

  async function syncedDevice() {
    const d = await device();
    const http = new HttpClient(base, nodeFetch);
    const session = new SessionStore(memoryKv());
    const connectivity = new MutableObservable<ConnectivityState>({ isConnected: true, type: 'WIFI' });
    const engine = new SyncEngine(d.local, http, session, connectivity, () => () => undefined);
    const login = await new AuthService(http, session).login('ana.demo', PASSWORD);
    if (!login.ok) throw new Error(login.message);
    return { ...d, http, engine, connectivity };
  }

  beforeEach(async () => {
    const users = [{ id: 'u-ana', username: 'ana.demo', displayName: 'Ana Demo', orgId: 'demo', password: await hashPassword(PASSWORD, FAST) }];
    demo = createServer({ seed: false, users, scryptParams: FAST });
    await new Promise<void>((r) => demo.server.listen(0, '127.0.0.1', () => r()));
    base = `http://127.0.0.1:${(demo.server.address() as AddressInfo).port}`;
  });
  afterEach(async () => {
    await new Promise((r) => demo.server.close(r));
  });

  it('serializes the new fields through push and pull with identical financial results on another device', async () => {
    const a = await syncedDevice();
    a.connectivity.set({ isConnected: false, type: 'NONE' });
    const created = await a.quotes.create(valid(seaDraft)); // created offline
    a.connectivity.set({ isConnected: true, type: 'WIFI' });
    await a.engine.run();
    expect((await a.local.operationCounts()).pending).toBe(0);

    const remote = demo.store.state.entities[`quote:${created.id}`];
    expect(remote.data.service).toEqual(FCL_SERVICE);
    expect(remote.data.exchangeRate).toEqual(RATE);
    expect(remote.data.costItems[1]).toMatchObject({ unit: 'kg', quantityMilli: 41_000_000, unitCostMinor: 4 });

    const b = await syncedDevice();
    await b.engine.run();
    const pulled = (await b.quotes.getById(created.id))!;
    const original = (await a.quotes.getById(created.id))!;
    expect(pulled.service).toEqual(original.service);
    expect(pulled.costItems).toEqual(original.costItems);
    expect(quoteFinancials(pulled)).toEqual(quoteFinancials(original));
    a.engine.stop();
    b.engine.stop();
  });

  it('still synchronizes operations queued by the previous app version', async () => {
    const a = await syncedDevice();
    a.connectivity.set({ isConnected: false, type: 'NONE' });
    const legacy = await a.quotes.create(legacyInput); // payload without any Phase 2 field
    a.connectivity.set({ isConnected: true, type: 'WIFI' });
    await a.engine.run();
    expect((await a.local.operationCounts()).pending).toBe(0);
    expect(demo.store.state.entities[`quote:${legacy.id}`].data).not.toHaveProperty('service');
    a.engine.stop();
  });

  it('keeps the structured service through a conflict resolved in favour of the local copy', async () => {
    const a = await syncedDevice();
    const created = await a.quotes.create(valid({ ...seaDraft, service: null, exchangeRate: null, charges: seaDraft.charges.slice(0, 2) }));
    await a.engine.run();
    expect(demo.control.touch('quote', created.id)).toBe(2); // edited elsewhere
    await a.quotes.update(created.id, valid(seaDraft)); // local edit adds the service spec
    await a.engine.run();
    const [conflict] = (await a.local.listOperations()).items;
    expect(conflict!.status).toBe('conflict');
    expect(await a.engine.resolveConflict(conflict!.id, 'keep-local')).toBe(true);
    await a.engine.run();
    const remote = demo.store.state.entities[`quote:${created.id}`];
    expect(remote.version).toBe(3);
    expect(remote.data.service).toEqual(FCL_SERVICE);
    a.engine.stop();
  });

  it('synchronizes the shipment snapshot to another device and treats a retried conversion as the same record', async () => {
    const a = await syncedDevice();
    const quote = await acceptedQuote(a.quotes);
    a.connectivity.set({ isConnected: false, type: 'NONE' });
    const shipment = await a.shipments.createFromQuote(quote.id); // converted offline
    a.connectivity.set({ isConnected: true, type: 'WIFI' });
    await a.engine.run();
    await a.engine.run(); // a second run must not push anything new
    expect((await a.local.operationCounts()).pending).toBe(0);
    const remote = demo.store.state.entities[`shipment:${shipment.id}`];
    expect(remote.version).toBe(1);
    expect(remote.data.logistics.service).toEqual(FCL_SERVICE);

    const b = await syncedDevice();
    await b.engine.run();
    const pulled = (await b.shipments.getById(shipment.id))!;
    expect(pulled.logistics).toEqual(shipment.logistics);
    // Converting on device B after the pull returns the synced record: no second shipment.
    expect((await b.shipments.createFromQuote(quote.id)).id).toBe(shipment.id);
    expect(Object.keys(demo.store.state.entities).filter((k) => k.startsWith('shipment:'))).toHaveLength(1);
    a.engine.stop();
    b.engine.stop();
  });

  it('turns a simultaneous conversion on two devices into a conflict, never a duplicate', async () => {
    const a = await syncedDevice();
    const quote = await acceptedQuote(a.quotes);
    await a.engine.run();
    const b = await syncedDevice();
    await b.engine.run(); // B has the accepted quote, neither has a shipment
    await a.shipments.createFromQuote(quote.id);
    await b.shipments.createFromQuote(quote.id);
    await a.engine.run();
    await b.engine.run();
    expect(Object.keys(demo.store.state.entities).filter((k) => k.startsWith('shipment:'))).toHaveLength(1);
    const ops = (await b.local.listOperations()).items.filter((o) => o.entity === 'shipment');
    expect(ops.map((o) => o.status)).toEqual(['conflict']); // shown in the sync center, not discarded
    a.engine.stop();
    b.engine.stop();
  });

  it('rejects structurally malformed Phase 2 payloads at the server boundary', async () => {
    const a = await syncedDevice();
    // Raw calls use their own login; the device token stays in its SecureStore.
    const login = await nodeFetch(`${base}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'ana.demo', password: PASSWORD }),
    });
    const { token: raw } = JSON.parse(await login.text());
    const push = (payload: Record<string, unknown>) =>
      nodeFetch(`${base}/sync/push`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${raw}`, 'Idempotency-Key': 'op-bad-1' },
        body: JSON.stringify({ opId: 'op-bad-1', entity: 'quote', entityId: 'q-bad', baseVersion: 0, payload: { id: 'q-bad', ...payload } }),
      });
    expect((await push({ service: [] })).status).toBe(400);
    expect((await push({ mode: 'teleport' })).status).toBe(400);
    expect((await push({ service: { freight: { containers: new Array(51).fill({}) } } })).status).toBe(400);
    expect((await push({ costItems: ['x'] })).status).toBe(400);
    expect(demo.store.state.entities['quote:q-bad']).toBeUndefined();

    const pushShipment = (id: string, logistics: unknown) =>
      nodeFetch(`${base}/sync/push`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${raw}`, 'Idempotency-Key': `op-${id}` },
        body: JSON.stringify({ opId: `op-${id}`, entity: 'shipment', entityId: id, baseVersion: 0, payload: { id, logistics } }),
      });
    expect((await pushShipment('s-bad-1', 'texto')).status).toBe(400);
    expect((await pushShipment('s-bad-2', { quoteReference: 'x'.repeat(65), specs: [] })).status).toBe(400);
    expect((await pushShipment('s-bad-3', { quoteReference: 'COT-1', specs: new Array(41).fill({ label: 'a', value: 'b' }) })).status).toBe(400);
    expect((await pushShipment('s-bad-4', { quoteReference: 'COT-1', specs: ['x'] })).status).toBe(400);
    expect(Object.keys(demo.store.state.entities).some((k) => k.startsWith('shipment:s-bad'))).toBe(false);
    a.engine.stop();
  });
});

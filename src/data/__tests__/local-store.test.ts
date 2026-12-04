import { EMPTY_QUOTE_DETAILS } from '@/domain/entities';
import { EMPTY_DETAILS_DRAFT } from '@/domain/quote-rules';
import { LocalStore } from '@/data/local-store';
import { LocalQuoteRepository, LocalShipmentRepository } from '@/data/repositories/local-repositories';
import { InvalidTransitionError } from '@/data/repositories/contracts';
import { verifyOrInitKey } from '@/infrastructure/db/database';
import { runMigrations } from '@/infrastructure/db/migrations';
import { StorageSecurityError } from '@/infrastructure/security/storage-security-error';
import { createNodeSqlite, NodeAesGcmCipher } from '@/test-support/node-sqlite';

let counter = 0;
const newId = () => `00000000-0000-4000-8000-${String(++counter).padStart(12, '0')}`;
const clock = { now: () => new Date(Date.UTC(2026, 11, 3, 12, 0, counter)).toISOString() };

const input = {
  details: EMPTY_QUOTE_DETAILS,
  customerName: 'Café Señorío Matagalpa',
  origin: 'Matagalpa',
  destination: 'Puerto Corinto',
  mode: 'land' as const,
  currency: 'NIO' as const,
  salePriceMinor: 150000,
  costItems: [{ id: 'c1', label: 'Transporte', amountMinor: 100000 }],
  notes: 'Entrega en bodega',
};

async function setup() {
  const db = createNodeSqlite();
  await runMigrations(db);
  const cipher = new NodeAesGcmCipher();
  const local = new LocalStore(db, cipher, clock, newId);
  return { db, cipher, local, quotes: new LocalQuoteRepository(local), shipments: new LocalShipmentRepository(local) };
}

describe('LocalStore (SQLite + AES-GCM)', () => {
  it('stores commercial data only as ciphertext', async () => {
    const { db, quotes } = await setup();
    await quotes.create(input);
    const rows = db.raw.prepare('SELECT * FROM quotes UNION ALL SELECT id, 0, 0, created_at, payload FROM sync_outbox').all();
    const dump = JSON.stringify(rows);
    for (const secret of ['Señorío', 'Se\\u00f1or', 'Matagalpa', 'Corinto', '150000', 'Transporte', 'bodega']) {
      expect(dump).not.toContain(secret);
    }
    expect(dump).toContain('v1:');
  });

  it('round-trips data with accents through encryption', async () => {
    const { quotes } = await setup();
    const created = await quotes.create(input);
    const loaded = await quotes.getById(created.id);
    expect(loaded?.customerName).toBe('Café Señorío Matagalpa');
    expect(loaded?.salePriceMinor).toBe(150000);
  });

  it('writes the entity and its outbox operation in one transaction', async () => {
    const { db, local, quotes } = await setup();
    const created = await quotes.create(input);
    const ops = (await local.listOperations()).items;
    expect(ops).toHaveLength(1);
    expect(ops[0]).toMatchObject({ entity: 'quote', entityId: created.id, baseVersion: 0, status: 'pending' });
    expect(ops[0].payload.version).toBe(1);
    expect(db.raw.prepare('SELECT COUNT(*) AS n FROM quotes').get()).toEqual({ n: 1 });
  });

  it('rolls back the entity when the transaction fails (no outbox without entity and vice versa)', async () => {
    const { db, local } = await setup();
    await expect(
      local.commit('quote', null, () => {
        throw new Error('fallo simulado');
      }),
    ).rejects.toThrow('fallo simulado');
    expect(db.raw.prepare('SELECT COUNT(*) AS n FROM quotes').get()).toEqual({ n: 0 });
    expect(db.raw.prepare('SELECT COUNT(*) AS n FROM sync_outbox').get()).toEqual({ n: 0 });
  });

  it('detects tampering and row swaps (authenticated encryption + AAD)', async () => {
    const { db, local, quotes } = await setup();
    const a = await quotes.create(input);
    const b = await quotes.create({ ...input, customerName: 'Otro cliente' });
    const payloadB = (db.raw.prepare('SELECT payload FROM quotes WHERE id = ?').get(b.id) as { payload: string }).payload;
    db.raw.prepare('UPDATE quotes SET payload = ? WHERE id = ?').run(payloadB, a.id);
    const result = await local.listEntities('quote');
    expect(result.corruptIds).toEqual([a.id]);
    expect(result.items.map((q) => q.id)).toEqual([b.id]);
  });

  it('enforces quote status transitions and editing rules', async () => {
    const { quotes, shipments } = await setup();
    const q = await quotes.create(input);
    await expect(quotes.changeStatus(q.id, 'accepted')).rejects.toBeInstanceOf(InvalidTransitionError);
    await quotes.changeStatus(q.id, 'sent');
    await expect(quotes.update(q.id, input)).rejects.toBeInstanceOf(InvalidTransitionError);
    await expect(shipments.createFromQuote(q.id)).rejects.toBeInstanceOf(InvalidTransitionError);
    await quotes.changeStatus(q.id, 'accepted');
    const shipment = await shipments.createFromQuote(q.id);
    expect(shipment.customerName).toBe(input.customerName);
    expect((await shipments.createFromQuote(q.id)).id).toBe(shipment.id); // idempotent
  });

  it('persists encrypted drafts', async () => {
    const { local } = await setup();
    const draft = {
      customerName: input.customerName,
      origin: input.origin,
      destination: input.destination,
      mode: input.mode,
      currency: input.currency,
      charges: [{ id: 'c1', category: 'freight' as const, label: 'Transporte', cost: '1000', sale: '1500' }],
      details: EMPTY_DETAILS_DRAFT,
      notes: '',
    };
    await local.saveDraft('new', draft);
    expect(await local.loadDraft('new')).toEqual(draft);
    await local.clearDraft('new');
    expect(await local.loadDraft('new')).toBeNull();
  });
});

describe('verifyOrInitKey', () => {
  it('creates the key on first launch and detects a lost key afterwards', async () => {
    const db = createNodeSqlite();
    await runMigrations(db);
    const cipher = new NodeAesGcmCipher();
    const first = await verifyOrInitKey(db, async () => null, async () => cipher);
    expect(first.created).toBe(true);
    await expect(verifyOrInitKey(db, async () => null, async () => cipher)).rejects.toMatchObject({ code: 'KEY_LOST' });
    await expect(verifyOrInitKey(db, async () => new NodeAesGcmCipher(), async () => cipher)).rejects.toBeInstanceOf(
      StorageSecurityError,
    );
    expect((await verifyOrInitKey(db, async () => cipher, async () => cipher)).created).toBe(false);
  });
});

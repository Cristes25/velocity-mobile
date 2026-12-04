import type { SqlDatabase } from './sql';

/**
 * Forward-only schema migrations tracked with PRAGMA user_version.
 *
 * Every commercial value (customer, route, prices, cost components, notes,
 * events, evidence metadata, draft contents and outbox snapshots) lives inside
 * `payload`, an AES-256-GCM ciphertext. Only the columns needed for sync
 * bookkeeping stay in clear: id (random UUID), versions, timestamps and
 * outbox status. See docs/ARCHITECTURE.md for the metadata that is visible.
 */
const MIGRATIONS: readonly string[] = [
  // v1
  `
  CREATE TABLE quotes (
    id TEXT PRIMARY KEY NOT NULL,
    version INTEGER NOT NULL,
    synced_version INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL,
    payload TEXT NOT NULL
  );

  CREATE TABLE shipments (
    id TEXT PRIMARY KEY NOT NULL,
    version INTEGER NOT NULL,
    synced_version INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL,
    payload TEXT NOT NULL
  );

  CREATE TABLE sync_outbox (
    id TEXT PRIMARY KEY NOT NULL,
    seq INTEGER NOT NULL,
    entity TEXT NOT NULL CHECK (entity IN ('quote','shipment')),
    entity_id TEXT NOT NULL,
    base_version INTEGER NOT NULL,
    entity_version INTEGER NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL CHECK (status IN ('pending','failed','conflict')),
    last_error TEXT,
    created_at TEXT NOT NULL,
    next_attempt_at TEXT,
    payload TEXT NOT NULL
  );
  CREATE INDEX idx_outbox_seq ON sync_outbox(seq);
  CREATE INDEX idx_outbox_entity ON sync_outbox(entity, entity_id);

  CREATE TABLE drafts (
    id TEXT PRIMARY KEY NOT NULL,
    updated_at TEXT NOT NULL,
    payload TEXT NOT NULL
  );

  CREATE TABLE app_meta (
    key TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL
  );
  `,
];

export const SCHEMA_VERSION = MIGRATIONS.length;

export async function runMigrations(db: SqlDatabase): Promise<void> {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version', []);
  const current = row?.user_version ?? 0;
  if (current > SCHEMA_VERSION) {
    throw new Error('La base de datos local fue creada por una versión más reciente de Velocity.');
  }
  for (let version = current; version < SCHEMA_VERSION; version += 1) {
    await db.withExclusiveTransactionAsync(async (txn) => {
      await txn.execAsync(MIGRATIONS[version]);
      // user_version cannot be bound as a parameter; the value is a trusted integer.
      await txn.execAsync(`PRAGMA user_version = ${version + 1}`);
    });
  }
}

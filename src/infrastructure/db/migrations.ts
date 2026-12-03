import type { SQLiteDatabase } from 'expo-sqlite';

/**
 * Forward-only schema migrations tracked with PRAGMA user_version.
 * Money columns are INTEGER minor units; every synced row carries a version
 * for optimistic conflict detection.
 */
const MIGRATIONS: readonly string[] = [
  // v1 — initial schema
  `
  CREATE TABLE quotes (
    id TEXT PRIMARY KEY NOT NULL,
    reference TEXT NOT NULL,
    customer_name TEXT NOT NULL,
    origin TEXT NOT NULL,
    destination TEXT NOT NULL,
    mode TEXT NOT NULL CHECK (mode IN ('air','sea','land')),
    currency TEXT NOT NULL CHECK (currency IN ('USD','NIO')),
    sale_price_minor INTEGER NOT NULL CHECK (sale_price_minor >= 0),
    status TEXT NOT NULL CHECK (status IN ('draft','sent','accepted','rejected')),
    version INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    is_demo_data INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE quote_cost_items (
    id TEXT PRIMARY KEY NOT NULL,
    quote_id TEXT NOT NULL REFERENCES quotes(id) ON DELETE CASCADE,
    label TEXT NOT NULL,
    amount_minor INTEGER NOT NULL CHECK (amount_minor >= 0),
    position INTEGER NOT NULL
  );
  CREATE INDEX idx_cost_items_quote ON quote_cost_items(quote_id);

  CREATE TABLE shipments (
    id TEXT PRIMARY KEY NOT NULL,
    reference TEXT NOT NULL,
    quote_id TEXT REFERENCES quotes(id) ON DELETE SET NULL,
    origin TEXT NOT NULL,
    destination TEXT NOT NULL,
    mode TEXT NOT NULL CHECK (mode IN ('air','sea','land')),
    status TEXT NOT NULL CHECK (status IN ('pending','in_transit','at_customs','delivered','incident')),
    version INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL,
    is_demo_data INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE shipment_events (
    id TEXT PRIMARY KEY NOT NULL,
    shipment_id TEXT NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
    status TEXT NOT NULL,
    note TEXT,
    occurred_at TEXT NOT NULL
  );
  CREATE INDEX idx_events_shipment ON shipment_events(shipment_id);

  -- Evidence images live inside the encrypted database, never as plain files.
  CREATE TABLE shipment_evidence (
    id TEXT PRIMARY KEY NOT NULL,
    shipment_id TEXT NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
    mime_type TEXT NOT NULL,
    data BLOB NOT NULL,
    captured_at TEXT NOT NULL
  );

  CREATE TABLE exchange_rates (
    id TEXT PRIMARY KEY NOT NULL,
    from_currency TEXT NOT NULL,
    to_currency TEXT NOT NULL,
    rate_micros INTEGER NOT NULL CHECK (rate_micros > 0),
    effective_date TEXT NOT NULL,
    source TEXT NOT NULL
  );

  -- Sync outbox: written in the same transaction as the domain change.
  CREATE TABLE sync_outbox (
    id TEXT PRIMARY KEY NOT NULL,
    entity TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('upsert','delete')),
    payload TEXT NOT NULL,
    base_version INTEGER NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL CHECK (status IN ('pending','in_flight','failed','conflict')),
    last_error TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX idx_outbox_status ON sync_outbox(status, created_at);

  CREATE TABLE app_meta (
    key TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL
  );
  `,
];

export const SCHEMA_VERSION = MIGRATIONS.length;

export async function runMigrations(db: SQLiteDatabase): Promise<void> {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const current = row?.user_version ?? 0;
  if (current > SCHEMA_VERSION) {
    throw new Error('La base de datos local fue creada por una versión más reciente de Velocity.');
  }
  for (let version = current; version < SCHEMA_VERSION; version += 1) {
    await db.withExclusiveTransactionAsync(async (txn) => {
      await txn.execAsync(MIGRATIONS[version]);
      // user_version cannot be bound as a parameter; value is a trusted integer.
      await txn.execAsync(`PRAGMA user_version = ${version + 1}`);
    });
  }
}

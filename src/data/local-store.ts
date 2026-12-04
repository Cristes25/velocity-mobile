import type { Quote, Shipment, SyncEntity, SyncOperation, SyncOperationStatus } from '@/domain/entities';
import type { QuoteDraft } from '@/domain/quote-rules';
import { inTransaction, type SqlDatabase, type SqlExecutor } from '@/infrastructure/db/sql';
import { type Cipher, IntegrityError, openJson, sealJson } from '@/infrastructure/security/data-cipher';

import { ChangeBus } from './change-bus';

export interface Clock {
  now(): string;
}

export type IdGenerator = () => string;

type EntityTable = 'quotes' | 'shipments';
type Entity = Quote | Shipment;

const TABLE: Record<SyncEntity, EntityTable> = { quote: 'quotes', shipment: 'shipments' };

interface EntityRow {
  id: string;
  version: number;
  synced_version: number;
  updated_at: string;
  payload: string;
}

interface OutboxRow {
  id: string;
  entity: SyncEntity;
  entity_id: string;
  base_version: number;
  entity_version: number;
  attempts: number;
  status: SyncOperationStatus;
  last_error: string | null;
  created_at: string;
  next_attempt_at: string | null;
  payload: string;
}

export interface ListResult<T> {
  readonly items: T[];
  /** Rows that failed authenticated decryption: surfaced, never silently dropped. */
  readonly corruptIds: string[];
}

export interface ServerChange {
  readonly entity: SyncEntity;
  readonly id: string;
  readonly version: number;
  readonly data: Entity;
}

/**
 * Protected local store (SQLite + application-level AES-256-GCM).
 * - Every commercial value is sealed with AAD "<table>:<id>" before it reaches SQLite.
 * - A domain change and its outbox operation are written in ONE SQL transaction.
 * - Decrypted payloads are checked against their row (id, version).
 */
export class LocalStore {
  readonly changes = new ChangeBus();

  constructor(
    readonly db: SqlDatabase,
    private readonly cipher: Cipher,
    readonly clock: Clock,
    readonly newId: IdGenerator,
  ) {}

  // ---------- entities ----------

  private async decodeEntity<T extends Entity>(table: EntityTable, row: EntityRow): Promise<T> {
    const value = await openJson<T>(this.cipher, row.payload, `${table}:${row.id}`);
    if (value.id !== row.id || value.version !== row.version) throw new IntegrityError();
    return { ...value, syncedVersion: row.synced_version };
  }

  private async writeEntity(txn: SqlExecutor, table: EntityTable, value: Entity): Promise<void> {
    const payload = await sealJson(this.cipher, value, `${table}:${value.id}`);
    await txn.runAsync(
      `INSERT INTO ${table} (id, version, synced_version, updated_at, payload) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET version = excluded.version, synced_version = excluded.synced_version,
         updated_at = excluded.updated_at, payload = excluded.payload`,
      [value.id, value.version, value.syncedVersion, value.updatedAt, payload],
    );
  }

  async listEntities<T extends Entity>(entity: SyncEntity): Promise<ListResult<T>> {
    const table = TABLE[entity];
    const rows = await this.db.getAllAsync<EntityRow>(`SELECT * FROM ${table} ORDER BY updated_at DESC`, []);
    const items: T[] = [];
    const corruptIds: string[] = [];
    for (const row of rows) {
      try {
        items.push(await this.decodeEntity<T>(table, row));
      } catch (error) {
        if (error instanceof IntegrityError) corruptIds.push(row.id);
        else throw error;
      }
    }
    return { items, corruptIds };
  }

  async getEntity<T extends Entity>(entity: SyncEntity, id: string, executor: SqlExecutor = this.db): Promise<T | null> {
    const table = TABLE[entity];
    const row = await executor.getFirstAsync<EntityRow>(`SELECT * FROM ${table} WHERE id = ?`, [id]);
    return row ? this.decodeEntity<T>(table, row) : null;
  }

  /**
   * Atomic domain write: reads the current entity, lets `change` build the next
   * one, then stores entity + outbox operation in the same transaction.
   */
  async commit<T extends Entity>(
    entity: SyncEntity,
    id: string | null,
    change: (current: T | null, txn: SqlExecutor) => Promise<T> | T,
  ): Promise<T> {
    const table = TABLE[entity];
    const next = await inTransaction(this.db, async (txn) => {
      const current = id ? await this.getEntity<T>(entity, id, txn) : null;
      const value = await change(current, txn);
      await this.writeEntity(txn, table, value);
      await this.insertOperation(txn, {
        id: this.newId(),
        entity,
        entityId: value.id,
        payload: value,
        baseVersion: value.version - 1,
        attempts: 0,
        status: 'pending',
        lastError: null,
        createdAt: this.clock.now(),
        nextAttemptAt: null,
      });
      return value;
    });
    this.changes.notify();
    return next;
  }

  // ---------- outbox ----------

  private async insertOperation(txn: SqlExecutor, op: SyncOperation): Promise<void> {
    const seqRow = await txn.getFirstAsync<{ next: number }>('SELECT COALESCE(MAX(seq), 0) + 1 AS next FROM sync_outbox', []);
    const payload = await sealJson(this.cipher, op.payload, `sync_outbox:${op.id}`);
    await txn.runAsync(
      `INSERT INTO sync_outbox (id, seq, entity, entity_id, base_version, entity_version, attempts, status,
         last_error, created_at, next_attempt_at, payload) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        op.id,
        seqRow?.next ?? 1,
        op.entity,
        op.entityId,
        op.baseVersion,
        op.payload.version,
        op.attempts,
        op.status,
        op.lastError,
        op.createdAt,
        op.nextAttemptAt,
        payload,
      ],
    );
  }

  private async decodeOperation(row: OutboxRow): Promise<SyncOperation> {
    const payload = await openJson<Entity>(this.cipher, row.payload, `sync_outbox:${row.id}`);
    if (payload.id !== row.entity_id || payload.version !== row.entity_version) throw new IntegrityError();
    return {
      id: row.id,
      entity: row.entity,
      entityId: row.entity_id,
      payload,
      baseVersion: row.base_version,
      attempts: row.attempts,
      status: row.status,
      lastError: row.last_error,
      createdAt: row.created_at,
      nextAttemptAt: row.next_attempt_at,
    };
  }

  async listOperations(): Promise<ListResult<SyncOperation>> {
    const rows = await this.db.getAllAsync<OutboxRow>('SELECT * FROM sync_outbox ORDER BY seq', []);
    const items: SyncOperation[] = [];
    const corruptIds: string[] = [];
    for (const row of rows) {
      try {
        items.push(await this.decodeOperation(row));
      } catch (error) {
        if (error instanceof IntegrityError) corruptIds.push(row.id);
        else throw error;
      }
    }
    return { items, corruptIds };
  }

  async operationCounts(): Promise<{ pending: number; failed: number; conflicts: number; oldestPendingAt: string | null }> {
    const row = await this.db.getFirstAsync<{ pending: number | null; failed: number | null; conflicts: number | null; oldest: string | null }>(
      `SELECT SUM(status = 'pending') AS pending, SUM(status = 'failed') AS failed,
              SUM(status = 'conflict') AS conflicts,
              MIN(CASE WHEN status = 'pending' THEN created_at END) AS oldest
         FROM sync_outbox`,
      [],
    );
    return {
      pending: row?.pending ?? 0,
      failed: row?.failed ?? 0,
      conflicts: row?.conflicts ?? 0,
      oldestPendingAt: row?.oldest ?? null,
    };
  }

  /** Updates bookkeeping columns only (no payload change). */
  async updateOperationState(
    id: string,
    patch: { status: SyncOperationStatus; attempts: number; lastError: string | null; nextAttemptAt: string | null },
  ): Promise<void> {
    await this.db.runAsync(
      'UPDATE sync_outbox SET status = ?, attempts = ?, last_error = ?, next_attempt_at = ? WHERE id = ?',
      [patch.status, patch.attempts, patch.lastError, patch.nextAttemptAt, id],
    );
    this.changes.notify();
  }

  /** Server confirmed an operation: drop it and record the synced version, atomically. */
  async acknowledge(op: SyncOperation): Promise<void> {
    const table = TABLE[op.entity];
    await inTransaction(this.db, async (txn) => {
      await txn.runAsync('DELETE FROM sync_outbox WHERE id = ?', [op.id]);
      await txn.runAsync(
        `UPDATE ${table} SET synced_version = MAX(synced_version, ?) WHERE id = ?`,
        [op.payload.version, op.entityId],
      );
    });
    this.changes.notify();
  }

  /** Applies pulled server data; never overwrites entities with local pending/conflicting work. */
  async applyServerChanges(changes: readonly ServerChange[], cursor: number): Promise<number> {
    let applied = 0;
    await inTransaction(this.db, async (txn) => {
      for (const change of changes) {
        const busy = await txn.getFirstAsync<{ n: number }>(
          'SELECT COUNT(*) AS n FROM sync_outbox WHERE entity = ? AND entity_id = ?',
          [change.entity, change.id],
        );
        if ((busy?.n ?? 0) > 0) continue;
        const table = TABLE[change.entity];
        const row = await txn.getFirstAsync<{ version: number }>(`SELECT version FROM ${table} WHERE id = ?`, [change.id]);
        if (row && row.version > change.version) continue;
        await this.writeEntity(txn, table, { ...change.data, version: change.version, syncedVersion: change.version });
        applied += 1;
      }
      await txn.runAsync("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('sync_cursor', ?)", [String(cursor)]);
    });
    if (applied > 0) this.changes.notify();
    return applied;
  }

  async getCursor(): Promise<number> {
    const row = await this.db.getFirstAsync<{ value: string }>("SELECT value FROM app_meta WHERE key = 'sync_cursor'", []);
    const n = row ? Number.parseInt(row.value, 10) : 0;
    return Number.isSafeInteger(n) && n >= 0 ? n : 0;
  }

  /**
   * Conflict resolution. 'use-server' replaces local data with the server copy;
   * 'keep-local' rebases the latest local copy on top of the server version.
   * In both cases all operations of that entity are replaced atomically.
   */
  async resolveConflict(
    entity: SyncEntity,
    entityId: string,
    server: { version: number; data: Entity } | null,
    strategy: 'keep-local' | 'use-server',
    fallback: Entity,
  ): Promise<void> {
    const table = TABLE[entity];
    await inTransaction(this.db, async (txn) => {
      await txn.runAsync('DELETE FROM sync_outbox WHERE entity = ? AND entity_id = ?', [entity, entityId]);
      const serverVersion = server?.version ?? 0;
      if (strategy === 'use-server' && server) {
        await this.writeEntity(txn, table, { ...server.data, version: serverVersion, syncedVersion: serverVersion });
        return;
      }
      let latest: Entity | null = null;
      try {
        latest = await this.getEntity<Entity>(entity, entityId, txn);
      } catch {
        latest = null;
      }
      const rebased = { ...(latest ?? fallback), version: serverVersion + 1, syncedVersion: serverVersion };
      await this.writeEntity(txn, table, rebased);
      await this.insertOperation(txn, {
        id: this.newId(),
        entity,
        entityId,
        payload: rebased,
        baseVersion: serverVersion,
        attempts: 0,
        status: 'pending',
        lastError: null,
        createdAt: this.clock.now(),
        nextAttemptAt: null,
      });
    });
    this.changes.notify();
  }

  // ---------- drafts ----------

  async saveDraft(key: string, draft: QuoteDraft): Promise<void> {
    const payload = await sealJson(this.cipher, draft, `drafts:${key}`);
    await this.db.runAsync(
      'INSERT INTO drafts (id, updated_at, payload) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET updated_at = excluded.updated_at, payload = excluded.payload',
      [key, this.clock.now(), payload],
    );
  }

  async loadDraft<T = QuoteDraft>(key: string): Promise<T | null> {
    const row = await this.db.getFirstAsync<{ payload: string }>('SELECT payload FROM drafts WHERE id = ?', [key]);
    if (!row) return null;
    try {
      return await openJson<T>(this.cipher, row.payload, `drafts:${key}`);
    } catch {
      return null; // an unreadable draft is not fatal; it is replaced on next autosave
    }
  }

  async clearDraft(key: string): Promise<void> {
    await this.db.runAsync('DELETE FROM drafts WHERE id = ?', [key]);
  }

  // ---------- diagnostics ----------

  /** Raw ciphertext sample for the security center (proves rows are not plaintext). */
  async sampleStoredPayload(): Promise<string | null> {
    const row = await this.db.getFirstAsync<{ payload: string }>(
      'SELECT payload FROM quotes UNION ALL SELECT payload FROM shipments LIMIT 1',
      [],
    );
    return row?.payload ?? null;
  }
}

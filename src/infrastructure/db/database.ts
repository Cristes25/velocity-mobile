import { openDatabaseAsync } from 'expo-sqlite';

import { AesGcmCipher, type Cipher, createDataKey, IntegrityError, loadDataKey } from '../security/data-cipher';
import { StorageSecurityError } from '../security/storage-security-error';
import type { SecureKeyValue } from '../storage/secure-kv';
import { runMigrations, SCHEMA_VERSION } from './migrations';
import type { SqlDatabase } from './sql';

const DATABASE_NAME = 'velocity.db';
const KEY_CHECK = 'key_check';
const KEY_CHECK_PLAINTEXT = '"velocity-key-check-v1"';

export interface StorageReport {
  readonly schemaVersion: number;
  readonly keyCreatedThisLaunch: boolean;
  readonly databasePath: string;
}

export interface OpenedStorage {
  readonly db: SqlDatabase & { closeAsync(): Promise<void> };
  readonly cipher: Cipher;
  readonly report: StorageReport;
}

/**
 * Key check: a known value encrypted with the data key and stored in app_meta.
 *  - no key + no check  -> fresh install: create key and check.
 *  - no key + check     -> KEY_LOST (data kept, never deleted here).
 *  - key + bad check    -> KEY_MISMATCH.
 */
export async function verifyOrInitKey(
  db: SqlDatabase,
  loadCipher: () => Promise<Cipher | null>,
  createCipher: () => Promise<Cipher>,
): Promise<{ cipher: Cipher; created: boolean }> {
  const check = await db.getFirstAsync<{ value: string }>('SELECT value FROM app_meta WHERE key = ?', [KEY_CHECK]);
  const existing = await loadCipher();
  if (!existing) {
    if (check) throw new StorageSecurityError('KEY_LOST');
    const cipher = await createCipher();
    const sealed = await cipher.encrypt(KEY_CHECK_PLAINTEXT, `app_meta:${KEY_CHECK}`);
    await db.runAsync('INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)', [KEY_CHECK, sealed]);
    return { cipher, created: true };
  }
  if (check) {
    try {
      if ((await existing.decrypt(check.value, `app_meta:${KEY_CHECK}`)) !== KEY_CHECK_PLAINTEXT) {
        throw new IntegrityError();
      }
    } catch (cause) {
      throw new StorageSecurityError('KEY_MISMATCH', { cause });
    }
  } else {
    const sealed = await existing.encrypt(KEY_CHECK_PLAINTEXT, `app_meta:${KEY_CHECK}`);
    await db.runAsync('INSERT INTO app_meta (key, value) VALUES (?, ?)', [KEY_CHECK, sealed]);
  }
  return { cipher: existing, created: false };
}

/**
 * Opens the local database (plain expo-sqlite: works in Expo Go) and the data
 * cipher. Commercial data is encrypted at the application layer before it
 * reaches SQLite; there is no code path that stores it in plaintext.
 */
export async function openProtectedStorage(kv: SecureKeyValue): Promise<OpenedStorage> {
  const db = await openDatabaseAsync(DATABASE_NAME);
  try {
    await db.execAsync('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');
    await runMigrations(db);
    const { cipher, created } = await verifyOrInitKey(
      db,
      async () => {
        const key = await loadDataKey(kv);
        return key ? new AesGcmCipher(key) : null;
      },
      async () => new AesGcmCipher(await createDataKey(kv)),
    );
    return {
      db,
      cipher,
      report: { schemaVersion: SCHEMA_VERSION, keyCreatedThisLaunch: created, databasePath: db.databasePath },
    };
  } catch (error) {
    try {
      await db.closeAsync();
    } catch {
      // discarding the connection
    }
    throw error;
  }
}

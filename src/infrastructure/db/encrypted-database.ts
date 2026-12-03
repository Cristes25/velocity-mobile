import { File, FileMode } from 'expo-file-system';
import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';

import { createDatabaseKey, readDatabaseKey, toSqlCipherKeyPragma } from '../security/key-store';
import { StorageSecurityError } from '../security/storage-security-error';
import { runMigrations, SCHEMA_VERSION } from './migrations';

const DATABASE_NAME = 'velocity.db';
/** Every plaintext SQLite file starts with this 16-byte header. */
const PLAINTEXT_HEADER = 'SQLite format 3\u0000';

export interface EncryptionReport {
  readonly cipherVersion: string;
  /** true when the file on disk was read and does not carry the plaintext header. */
  readonly fileHeaderEncrypted: boolean | null;
  readonly schemaVersion: number;
  readonly keyCreatedThisLaunch: boolean;
}

export interface EncryptedDatabase {
  readonly db: SQLiteDatabase;
  readonly report: EncryptionReport;
}

async function readCipherVersion(db: SQLiteDatabase): Promise<string | null> {
  // Returns a row only when SQLCipher is compiled into the binary (expo-sqlite docs).
  const row = await db.getFirstAsync<{ cipher_version?: string }>('PRAGMA cipher_version');
  return row?.cipher_version ?? null;
}

async function closeQuietly(db: SQLiteDatabase): Promise<void> {
  try {
    await db.closeAsync();
  } catch {
    // Nothing else to do: the connection is being discarded.
  }
}

/** Without a key: an empty file is new; a readable schema is plaintext; an unreadable one is encrypted. */
async function probeUnkeyed(db: SQLiteDatabase): Promise<'empty' | 'plaintext' | 'encrypted'> {
  try {
    const row = await db.getFirstAsync<{ n: number }>('SELECT count(*) AS n FROM sqlite_master');
    return (row?.n ?? 0) === 0 ? 'empty' : 'plaintext';
  } catch {
    return 'encrypted';
  }
}

function checkFileHeader(databasePath: string): boolean | null {
  try {
    const uri = databasePath.startsWith('file://') ? databasePath : `file://${databasePath}`;
    const file = new File(uri);
    if (!file.exists) return null;
    const handle = file.open(FileMode.ReadOnly);
    try {
      const header = handle.readBytesSync(16);
      if (header.length < 16) return null;
      return String.fromCharCode(...header) !== PLAINTEXT_HEADER;
    } finally {
      handle.close();
    }
  } catch {
    return null;
  }
}

/**
 * Opens the local database with SQLCipher. Fails closed: there is no fallback to
 * an unencrypted database, and an existing database is never deleted here.
 */
export async function openEncryptedDatabase(): Promise<EncryptedDatabase> {
  let db = await openDatabaseAsync(DATABASE_NAME);
  try {
    const cipherVersion = await readCipherVersion(db);
    if (!cipherVersion) throw new StorageSecurityError('ENCRYPTION_UNAVAILABLE');

    let key = await readDatabaseKey();
    let keyCreatedThisLaunch = false;

    if (key === null) {
      const probe = await probeUnkeyed(db);
      if (probe === 'encrypted') throw new StorageSecurityError('KEY_LOST');
      if (probe === 'plaintext') throw new StorageSecurityError('PLAINTEXT_DATABASE_FOUND');
      // Fresh install: discard the probing connection so the key is the first statement.
      await closeQuietly(db);
      key = await createDatabaseKey();
      keyCreatedThisLaunch = true;
      db = await openDatabaseAsync(DATABASE_NAME, { useNewConnection: true });
    }

    await db.execAsync(toSqlCipherKeyPragma(key));
    key = null;

    try {
      await db.getFirstAsync('SELECT count(*) FROM sqlite_master');
    } catch (cause) {
      throw new StorageSecurityError('KEY_MISMATCH', { cause });
    }

    await db.execAsync('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');
    await runMigrations(db);

    return {
      db,
      report: {
        cipherVersion,
        fileHeaderEncrypted: checkFileHeader(db.databasePath),
        schemaVersion: SCHEMA_VERSION,
        keyCreatedThisLaunch,
      },
    };
  } catch (error) {
    await closeQuietly(db);
    throw error;
  }
}

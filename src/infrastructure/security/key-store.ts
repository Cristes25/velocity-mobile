import { getRandomBytesAsync } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

import { StorageSecurityError } from './storage-security-error';

/**
 * Database key management (CLAUDE.md rule 3: KeyStore protection, zero plain-text keys).
 * - 256-bit key from a cryptographically secure source (expo-crypto).
 * - Stored only in expo-secure-store (Android KeyStore-backed / iOS Keychain),
 *   available only while unlocked and never migrated to another device.
 * - Never logged, never hardcoded, never placed in EXPO_PUBLIC_* variables.
 */
const DATABASE_KEY_ID = 'velocity.db.key.v1';
const KEY_BYTES = 32;

const STORE_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

function toHex(bytes: Uint8Array): string {
  let hex = '';
  for (const byte of bytes) hex += byte.toString(16).padStart(2, '0');
  return hex;
}

function isValidKey(value: string): boolean {
  return /^[0-9a-f]{64}$/.test(value);
}

export async function readDatabaseKey(): Promise<string | null> {
  let stored: string | null;
  try {
    stored = await SecureStore.getItemAsync(DATABASE_KEY_ID, STORE_OPTIONS);
  } catch (cause) {
    throw new StorageSecurityError('KEYSTORE_UNAVAILABLE', { cause });
  }
  if (stored === null) return null;
  if (!isValidKey(stored)) throw new StorageSecurityError('KEY_MISMATCH');
  return stored;
}

export async function createDatabaseKey(): Promise<string> {
  const key = toHex(await getRandomBytesAsync(KEY_BYTES));
  try {
    await SecureStore.setItemAsync(DATABASE_KEY_ID, key, STORE_OPTIONS);
  } catch (cause) {
    throw new StorageSecurityError('KEYSTORE_UNAVAILABLE', { cause });
  }
  // Read back to make sure the key really persisted before encrypting anything with it.
  const persisted = await readDatabaseKey();
  if (persisted !== key) throw new StorageSecurityError('KEYSTORE_UNAVAILABLE');
  return key;
}

/** SQLCipher raw-key syntax. The key is validated hex, so it cannot inject SQL. */
export function toSqlCipherKeyPragma(hexKey: string): string {
  if (!isValidKey(hexKey)) throw new StorageSecurityError('KEY_MISMATCH');
  return `PRAGMA key = "x'${hexKey}'";`;
}

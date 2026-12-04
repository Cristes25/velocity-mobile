import * as SecureStore from 'expo-secure-store';

/**
 * Minimal key-value contract over the OS secure store. Abstracted so the
 * storage engine can be unit-tested (and crash-tested) without a device.
 */
export interface SecureKeyValue {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  deleteItem(key: string): Promise<void>;
}

/**
 * Android: values encrypted with an AES key held in Android KeyStore.
 * iOS: Keychain (kSecClassGenericPassword).
 * WHEN_UNLOCKED_THIS_DEVICE_ONLY: never readable while locked, never migrated
 * to another device by backups (CLAUDE.md rule 3).
 */
const OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

export const expoSecureKeyValue: SecureKeyValue = {
  getItem: (key) => SecureStore.getItemAsync(key, OPTIONS),
  setItem: (key, value) => SecureStore.setItemAsync(key, value, OPTIONS),
  deleteItem: (key) => SecureStore.deleteItemAsync(key, OPTIONS),
};

export function isSecureStoreAvailable(): Promise<boolean> {
  return SecureStore.isAvailableAsync();
}

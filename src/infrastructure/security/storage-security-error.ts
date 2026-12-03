export type StorageSecurityErrorCode =
  /** The binary does not include SQLCipher (Expo Go, missing prebuild, wrong config). */
  | 'ENCRYPTION_UNAVAILABLE'
  /** Android KeyStore / iOS Keychain could not be read or written. */
  | 'KEYSTORE_UNAVAILABLE'
  /** An encrypted database exists but its key is no longer in the KeyStore. */
  | 'KEY_LOST'
  /** The stored key does not open the existing database. */
  | 'KEY_MISMATCH'
  /** An unencrypted database file was found where an encrypted one is expected. */
  | 'PLAINTEXT_DATABASE_FOUND';

const MESSAGES: Record<StorageSecurityErrorCode, string> = {
  ENCRYPTION_UNAVAILABLE:
    'Esta compilación no incluye cifrado de base de datos (SQLCipher). Velocity no abre datos sin cifrar. Use el Development Build.',
  KEYSTORE_UNAVAILABLE:
    'No se pudo acceder al almacén seguro del dispositivo (Android KeyStore). Reintente; si persiste, reinicie el dispositivo.',
  KEY_LOST:
    'La clave de cifrado local ya no está disponible. Los datos locales se conservan, pero no pueden abrirse con este dispositivo.',
  KEY_MISMATCH:
    'La clave de cifrado almacenada no corresponde a la base de datos local. Los datos no se modificaron.',
  PLAINTEXT_DATABASE_FOUND:
    'Se encontró una base de datos local sin cifrar. Velocity no la utilizará.',
};

export class StorageSecurityError extends Error {
  readonly code: StorageSecurityErrorCode;

  constructor(code: StorageSecurityErrorCode, options?: { cause?: unknown }) {
    super(MESSAGES[code], options);
    this.name = 'StorageSecurityError';
    this.code = code;
  }
}

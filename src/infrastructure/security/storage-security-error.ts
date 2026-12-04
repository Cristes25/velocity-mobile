export type StorageSecurityErrorCode =
  /** Android KeyStore / iOS Keychain (SecureStore) is not available or failed. */
  | 'KEYSTORE_UNAVAILABLE'
  /** Encrypted data exists but its key is no longer in the KeyStore. */
  | 'KEY_LOST'
  /** The stored key does not decrypt the existing data. */
  | 'KEY_MISMATCH'
  /** The authenticated-encryption primitive is not available in this runtime. */
  | 'ENCRYPTION_UNAVAILABLE';

const MESSAGES: Record<StorageSecurityErrorCode, string> = {
  KEYSTORE_UNAVAILABLE:
    'No se pudo acceder al almacén seguro del dispositivo (Android KeyStore / iOS Keychain). Desbloquee el dispositivo y reintente.',
  KEY_LOST:
    'La clave de cifrado local ya no está disponible. Los datos locales se conservan cifrados, pero no pueden abrirse en este dispositivo.',
  KEY_MISMATCH:
    'La clave de cifrado almacenada no corresponde a los datos locales. Los datos no se modificaron.',
  ENCRYPTION_UNAVAILABLE:
    'El cifrado autenticado (AES-GCM) no está disponible en este entorno. Velocity no guarda datos comerciales sin cifrar.',
};

export class StorageSecurityError extends Error {
  readonly code: StorageSecurityErrorCode;

  constructor(code: StorageSecurityErrorCode, options?: { cause?: unknown }) {
    super(MESSAGES[code], options);
    this.name = 'StorageSecurityError';
    this.code = code;
  }
}

import { AESEncryptionKey, AESKeySize, AESSealedData, aesDecryptAsync, aesEncryptAsync } from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';

import type { SecureKeyValue } from './secure-kv';

/**
 * Encrypted storage for evidence photos (too large for SecureStore).
 * - AES-256-GCM via expo-crypto; the key lives ONLY in SecureStore
 *   (Android KeyStore / iOS Keychain), never in a file or in the bundle.
 * - The record id is bound as GCM additional authenticated data, so a file
 *   cannot be swapped for another record's file without failing decryption.
 * - Files live in the app sandbox (document dir) and contain only ciphertext.
 * - The camera's temporary plaintext file is deleted right after encryption.
 */
const VAULT_KEY_ID = 'vel.vault.key.v1';
const DIRECTORY_NAME = 'evidence';
const ID_PATTERN = /^[A-Za-z0-9-]{1,64}$/;
/** Upper bound for one evidence photo before encryption (storage limit). */
export const MAX_PLAINTEXT_BYTES = 3 * 1_048_576;
const JPEG_MAGIC = [0xff, 0xd8, 0xff];

export class VaultError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'VaultError';
  }
}

function toBase64Ascii(text: string): string {
  // ids are validated ASCII, so btoa is safe here.
  return btoa(text);
}

export class EncryptedFileVault {
  private key: AESEncryptionKey | null = null;

  constructor(private readonly kv: SecureKeyValue) {}

  private directory(): Directory {
    const dir = new Directory(Paths.document, DIRECTORY_NAME);
    if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
    return dir;
  }

  private file(id: string): File {
    if (!ID_PATTERN.test(id)) throw new VaultError('Identificador de evidencia no válido.');
    return new File(this.directory(), `${id}.bin`);
  }

  private async getKey(): Promise<AESEncryptionKey> {
    if (this.key) return this.key;
    const stored = await this.kv.getItem(VAULT_KEY_ID);
    if (stored) {
      this.key = await AESEncryptionKey.import(stored, 'base64');
      return this.key;
    }
    const created = await AESEncryptionKey.generate(AESKeySize.AES256);
    await this.kv.setItem(VAULT_KEY_ID, await created.encoded('base64'));
    if ((await this.kv.getItem(VAULT_KEY_ID)) === null) {
      throw new VaultError('No se pudo guardar la clave de cifrado en el almacén seguro.');
    }
    this.key = created;
    return created;
  }

  /** Encrypts a temporary plaintext file into the vault, then deletes the plaintext. */
  async importAndShred(id: string, plaintextUri: string, maxBytes = MAX_PLAINTEXT_BYTES): Promise<number> {
    const source = new File(plaintextUri);
    try {
      const bytes = await source.bytes();
      if (bytes.length === 0) throw new VaultError('La fotografía está vacía.');
      if (bytes.length > maxBytes) {
        throw new VaultError(`La fotografía supera el límite de ${Math.round(maxBytes / 1_048_576)} MB.`);
      }
      const sealed = await aesEncryptAsync(bytes, await this.getKey(), {
        additionalData: toBase64Ascii(id),
      });
      const combined = await sealed.combined('bytes');
      const target = this.file(id);
      if (!target.exists) target.create();
      await target.write(combined);
      return combined.length;
    } catch (cause) {
      if (cause instanceof VaultError) throw cause;
      throw new VaultError('No se pudo cifrar la evidencia.', { cause });
    } finally {
      try {
        if (source.exists) source.delete();
      } catch {
        // Best effort: the camera cache is also cleared by the OS.
      }
    }
  }

  async readAsDataUri(id: string, mimeType = 'image/jpeg'): Promise<string> {
    const file = this.file(id);
    if (!file.exists) throw new VaultError('La evidencia no existe en este dispositivo.');
    try {
      const sealed = AESSealedData.fromCombined(await file.bytes());
      const base64 = await aesDecryptAsync(sealed, await this.getKey(), {
        output: 'base64',
        additionalData: toBase64Ascii(id),
      });
      return `data:${mimeType};base64,${base64}`;
    } catch (cause) {
      throw new VaultError('La evidencia no pudo descifrarse o fue alterada.', { cause });
    }
  }

  /** On-disk check for the security center: the stored file must not be a readable JPEG. */
  isCiphertextOnDisk(id: string): boolean | null {
    const file = this.file(id);
    if (!file.exists) return null;
    const head = file.bytesSync().subarray(0, 3);
    return !JPEG_MAGIC.every((b, i) => head[i] === b);
  }

  /** Deletes a temporary plaintext capture that will not be imported. */
  discardPlaintext(plaintextUri: string): void {
    try {
      const file = new File(plaintextUri);
      if (file.exists) file.delete();
    } catch {
      // Best effort; the OS also clears the camera cache.
    }
  }

  remove(id: string): void {
    const file = this.file(id);
    if (file.exists) file.delete();
  }
}

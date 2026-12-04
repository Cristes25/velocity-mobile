/// <reference types="node" />
/* Test-only adapters: Node's built-in SQLite and AES-256-GCM (node:crypto). */
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

import type { SqlDatabase, SqlExecutor, SqlValue } from '@/infrastructure/db/sql';
import { type Cipher, CIPHERTEXT_PREFIX, IntegrityError } from '@/infrastructure/security/data-cipher';

export function createNodeSqlite(): SqlDatabase & { raw: DatabaseSync; closeAsync(): Promise<void> } {
  const raw = new DatabaseSync(':memory:');
  let locked = Promise.resolve();
  const exec: SqlExecutor = {
    async getAllAsync<T>(source: string, params: SqlValue[]) {
      return raw.prepare(source).all(...params) as T[];
    },
    async getFirstAsync<T>(source: string, params: SqlValue[]) {
      return (raw.prepare(source).get(...params) as T | undefined) ?? null;
    },
    async runAsync(source: string, params: SqlValue[]) {
      return raw.prepare(source).run(...params);
    },
    async execAsync(source: string) {
      raw.exec(source);
    },
  };
  return {
    ...exec,
    raw,
    async withExclusiveTransactionAsync(task) {
      const previous = locked;
      let release!: () => void;
      locked = new Promise<void>((r) => (release = r));
      await previous;
      raw.exec('BEGIN IMMEDIATE');
      try {
        await task(exec);
        raw.exec('COMMIT');
      } catch (error) {
        raw.exec('ROLLBACK');
        throw error;
      } finally {
        release();
      }
    },
    async closeAsync() {
      raw.close();
    },
  };
}

/** AES-256-GCM with node:crypto, same wire format as AesGcmCipher (iv | ct | tag). */
export class NodeAesGcmCipher implements Cipher {
  constructor(readonly key: Buffer = randomBytes(32)) {}

  async encrypt(plaintext: string, aad: string): Promise<string> {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    cipher.setAAD(Buffer.from(aad, 'latin1'));
    const ct = Buffer.concat([cipher.update(plaintext, 'latin1'), cipher.final()]);
    return CIPHERTEXT_PREFIX + Buffer.concat([iv, ct, cipher.getAuthTag()]).toString('base64');
  }

  async decrypt(ciphertext: string, aad: string): Promise<string> {
    if (!ciphertext.startsWith(CIPHERTEXT_PREFIX)) throw new IntegrityError();
    try {
      const buf = Buffer.from(ciphertext.slice(CIPHERTEXT_PREFIX.length), 'base64');
      const decipher = createDecipheriv('aes-256-gcm', this.key, buf.subarray(0, 12));
      decipher.setAAD(Buffer.from(aad, 'latin1'));
      decipher.setAuthTag(buf.subarray(buf.length - 16));
      return Buffer.concat([decipher.update(buf.subarray(12, buf.length - 16)), decipher.final()]).toString('latin1');
    } catch {
      throw new IntegrityError();
    }
  }
}

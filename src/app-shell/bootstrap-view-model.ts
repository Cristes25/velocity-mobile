import { ViewModel } from '@/core/view-model';
import { openProtectedStorage } from '@/infrastructure/db/database';
import {
  StorageSecurityError,
  type StorageSecurityErrorCode,
} from '@/infrastructure/security/storage-security-error';
import { expoSecureKeyValue, isSecureStoreAvailable } from '@/infrastructure/storage/secure-kv';

import { type AppServices, createAppServices } from './services';

export type BootstrapState =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly services: AppServices }
  | {
      readonly status: 'error';
      readonly code: StorageSecurityErrorCode | 'UNKNOWN';
      readonly message: string;
      readonly retryable: boolean;
    };

/**
 * Opens the database and the data key before any screen can read data.
 * Fails closed: without the KeyStore/Keychain key nothing is read or written.
 */
export class BootstrapViewModel extends ViewModel<BootstrapState> {
  private services: AppServices | null = null;

  constructor() {
    super({ status: 'loading' });
  }

  protected onAttach(): void {
    void this.start();
  }

  retry(): void {
    this.emit({ status: 'loading' });
    void this.start();
  }

  private async start(): Promise<void> {
    const run = this.beginRun();
    try {
      let available = false;
      try {
        available = await isSecureStoreAvailable();
      } catch {
        available = false;
      }
      if (!available) throw new StorageSecurityError('KEYSTORE_UNAVAILABLE');

      const opened = await openProtectedStorage(expoSecureKeyValue);
      if (!run.isCurrent()) {
        await opened.db.closeAsync();
        return;
      }
      const services = createAppServices(opened);
      this.services = services;
      this.emit({ status: 'ready', services });
    } catch (error) {
      if (!run.isCurrent()) return;
      if (error instanceof StorageSecurityError) {
        this.emit({
          status: 'error',
          code: error.code,
          message: error.message,
          retryable: error.code === 'KEYSTORE_UNAVAILABLE',
        });
      } else {
        this.emit({ status: 'error', code: 'UNKNOWN', message: 'No se pudo abrir el almacenamiento protegido.', retryable: true });
      }
    }
  }

  protected onDetach(): void {
    const services = this.services;
    this.services = null;
    void services?.dispose().catch(() => undefined);
  }
}

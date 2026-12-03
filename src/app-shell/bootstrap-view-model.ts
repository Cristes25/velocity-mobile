import { ViewModel } from '@/core/view-model';
import { openEncryptedDatabase } from '@/infrastructure/db/encrypted-database';
import {
  StorageSecurityError,
  type StorageSecurityErrorCode,
} from '@/infrastructure/security/storage-security-error';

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

/** Opens encrypted storage before any screen can read data. Fails closed. */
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
      const { db, report } = await openEncryptedDatabase();
      const services = createAppServices(db, report);
      if (!run.isCurrent()) {
        await services.dispose();
        return;
      }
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
        this.emit({
          status: 'error',
          code: 'UNKNOWN',
          message: 'No se pudo abrir el almacenamiento local cifrado.',
          retryable: true,
        });
      }
    }
  }

  protected onDetach(): void {
    const services = this.services;
    this.services = null;
    void services?.dispose().catch(() => undefined);
  }
}

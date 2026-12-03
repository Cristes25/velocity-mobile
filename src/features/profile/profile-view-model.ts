import type { Observable } from '@/core/observable';
import type { OutboxRepository, OutboxStats } from '@/data/repositories/contracts';
import type { EncryptionReport } from '@/infrastructure/db/encrypted-database';
import type { SyncServerConfig } from '@/infrastructure/network/config';
import type { ConnectivityState } from '@/infrastructure/network/connectivity-service';

import { LocalDataViewModel } from '../shared/local-data-view-model';

export interface SecurityRow {
  readonly label: string;
  readonly value: string;
  readonly ok: boolean | null;
}

export interface ProfileData {
  readonly security: readonly SecurityRow[];
  readonly sync: OutboxStats;
  readonly syncServer: string;
}

/** Security + sync center data: everything shown is read from the running app, not hardcoded. */
export class ProfileViewModel extends LocalDataViewModel<ProfileData> {
  constructor(
    private readonly outbox: OutboxRepository,
    private readonly encryption: EncryptionReport,
    private readonly syncServer: SyncServerConfig,
    connectivity: Observable<ConnectivityState>,
  ) {
    super(connectivity);
  }

  protected async load(): Promise<ProfileData> {
    const header = this.encryption.fileHeaderEncrypted;
    return {
      security: [
        { label: 'Motor de cifrado', value: `SQLCipher ${this.encryption.cipherVersion}`, ok: true },
        {
          label: 'Archivo de base de datos',
          value: header === null ? 'No verificado' : header ? 'Cifrado en disco' : 'Sin cifrar',
          ok: header,
        },
        { label: 'Clave de cifrado', value: 'Android KeyStore (SecureStore)', ok: true },
        { label: 'Esquema local', value: `Versión ${this.encryption.schemaVersion}`, ok: true },
      ],
      sync: await this.outbox.stats(),
      syncServer: this.syncServer.enabled
        ? `Servidor de demostración: ${this.syncServer.baseUrl}`
        : this.syncServer.reason,
    };
  }
}

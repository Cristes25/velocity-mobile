import type { SQLiteDatabase } from 'expo-sqlite';
import { createContext, useContext } from 'react';

import type { OutboxRepository, QuoteRepository, ShipmentRepository } from '@/data/repositories/contracts';
import {
  SqliteOutboxRepository,
  SqliteQuoteRepository,
  SqliteShipmentRepository,
} from '@/data/repositories/sqlite-repositories';
import type { EncryptionReport } from '@/infrastructure/db/encrypted-database';
import { resolveSyncServerConfig, type SyncServerConfig } from '@/infrastructure/network/config';
import { ConnectivityService } from '@/infrastructure/network/connectivity-service';

/** Composition root: the only place where infrastructure is wired to repositories. */
export interface AppServices {
  readonly quotes: QuoteRepository;
  readonly shipments: ShipmentRepository;
  readonly outbox: OutboxRepository;
  readonly connectivity: ConnectivityService;
  readonly encryption: EncryptionReport;
  readonly syncServer: SyncServerConfig;
  dispose(): Promise<void>;
}

export function createAppServices(db: SQLiteDatabase, encryption: EncryptionReport): AppServices {
  const connectivity = new ConnectivityService();
  const stopConnectivity = connectivity.start();
  return {
    quotes: new SqliteQuoteRepository(db),
    shipments: new SqliteShipmentRepository(db),
    outbox: new SqliteOutboxRepository(db),
    connectivity,
    encryption,
    syncServer: resolveSyncServerConfig(),
    async dispose() {
      stopConnectivity();
      await db.closeAsync();
    },
  };
}

export const ServicesContext = createContext<AppServices | null>(null);

export function useServices(): AppServices {
  const services = useContext(ServicesContext);
  if (!services) throw new Error('useServices debe usarse dentro de ServicesContext.');
  return services;
}

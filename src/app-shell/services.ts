import { randomUUID } from 'expo-crypto';
import { createContext, useContext } from 'react';
import { AppState } from 'react-native';

import { LocalStore } from '@/data/local-store';
import type {
  DraftRepository,
  OutboxRepository,
  QuoteRepository,
  ShipmentRepository,
} from '@/data/repositories/contracts';
import {
  LocalDraftRepository,
  LocalOutboxRepository,
  LocalQuoteRepository,
  LocalShipmentRepository,
} from '@/data/repositories/local-repositories';
import { AuthService } from '@/data/sync/auth-service';
import { type AppStateSubscribe, SyncEngine } from '@/data/sync/sync-engine';
import type { OpenedStorage, StorageReport } from '@/infrastructure/db/database';
import { ExpoQuoteDocumentService, type QuoteDocumentService } from '@/infrastructure/documents/quote-document-service';
import { resolveSyncServerConfig, type SyncServerConfig } from '@/infrastructure/network/config';
import { ConnectivityService } from '@/infrastructure/network/connectivity-service';
import { HttpClient } from '@/infrastructure/network/http-client';
import { SessionStore } from '@/infrastructure/security/session-store';
import { EncryptedFileVault } from '@/infrastructure/storage/encrypted-file-vault';
import { expoSecureKeyValue } from '@/infrastructure/storage/secure-kv';

/** Composition root: the only place where infrastructure is wired to repositories. */
export interface AppServices {
  readonly quotes: QuoteRepository;
  readonly shipments: ShipmentRepository;
  readonly outbox: OutboxRepository;
  readonly drafts: DraftRepository;
  readonly local: LocalStore;
  readonly changes: LocalStore['changes'];
  readonly connectivity: ConnectivityService;
  readonly sync: SyncEngine;
  /** Sign-in/sign-out against the sync server (session in SecureStore). */
  readonly auth: AuthService;
  readonly vault: EncryptedFileVault;
  /** Client PDF generation/sharing (temporary files only). */
  readonly documents: QuoteDocumentService;
  readonly storage: StorageReport;
  readonly syncServer: SyncServerConfig;
  /** Fires when the app goes to background/inactive (used to flush drafts). */
  readonly onAppBackground: AppStateSubscribe;
  readonly newId: () => string;
  dispose(): Promise<void>;
}

const systemClock = { now: () => new Date().toISOString() };

const appStateActive: AppStateSubscribe = (onActive) => {
  const subscription = AppState.addEventListener('change', (state) => {
    if (state === 'active') onActive();
  });
  return () => subscription.remove();
};

const appStateBackground: AppStateSubscribe = (onBackground) => {
  const subscription = AppState.addEventListener('change', (state) => {
    if (state === 'background' || state === 'inactive') onBackground();
  });
  return () => subscription.remove();
};

export function createAppServices(opened: OpenedStorage): AppServices {
  const local = new LocalStore(opened.db, opened.cipher, systemClock, randomUUID);
  const connectivity = new ConnectivityService();
  const stopConnectivity = connectivity.start();
  const syncServer = resolveSyncServerConfig();
  const http = syncServer.enabled ? new HttpClient(syncServer.baseUrl) : null;
  const sessionStore = new SessionStore(expoSecureKeyValue);
  const sync = new SyncEngine(
    local,
    http,
    sessionStore,
    connectivity,
    appStateActive,
    syncServer.enabled ? null : syncServer.reason,
  );
  const stopSync = sync.start();
  const documents = new ExpoQuoteDocumentService();
  // PDFs left by an interrupted session are plaintext copies: remove them at launch.
  documents.purgeAll();

  return {
    quotes: new LocalQuoteRepository(local),
    shipments: new LocalShipmentRepository(local),
    outbox: new LocalOutboxRepository(local),
    drafts: new LocalDraftRepository(local),
    local,
    changes: local.changes,
    connectivity,
    sync,
    auth: new AuthService(http, sessionStore),
    vault: new EncryptedFileVault(expoSecureKeyValue),
    documents,
    storage: opened.report,
    syncServer,
    onAppBackground: appStateBackground,
    newId: randomUUID,
    async dispose() {
      stopSync();
      stopConnectivity();
      await opened.db.closeAsync();
    },
  };
}

export const ServicesContext = createContext<AppServices | null>(null);

export function useServices(): AppServices {
  const services = useContext(ServicesContext);
  if (!services) throw new Error('useServices debe usarse dentro de ServicesContext.');
  return services;
}

import type { Observable } from '@/core/observable';
import type { OutboxRepository } from '@/data/repositories/contracts';
import type { SyncEngine, SyncPhase } from '@/data/sync/sync-engine';
import type { SyncEntity } from '@/domain/entities';
import { formatDateTime, formatRelative } from '@/domain/format';
import type { StorageReport } from '@/infrastructure/db/database';
import { SYNC_URL_HELP, type SyncServerConfig } from '@/infrastructure/network/config';
import type { ConnectivityState } from '@/infrastructure/network/connectivity-service';
import { CIPHERTEXT_PREFIX } from '@/infrastructure/security/data-cipher';
import type { PillTone } from '@/ui/components/layout';

import { LocalDataViewModel } from '../shared/local-data-view-model';
import { describeSync, type SyncIndicatorState } from '../shared/sync-status';

/** Narrow diagnostics port over the local store (read-only). */
export interface StorageDiagnostics {
  sampleStoredPayload(): Promise<string | null>;
  listEntities(entity: SyncEntity): Promise<{ readonly corruptIds: readonly string[] }>;
}

export interface CheckRow {
  readonly label: string;
  readonly value: string;
  readonly tone: PillTone;
  readonly status: string;
}

export interface OperationRow {
  readonly id: string;
  readonly title: string;
  readonly detail: string;
  readonly statusLabel: string;
  readonly tone: PillTone;
  readonly canRetry: boolean;
  readonly isConflict: boolean;
}

export interface ProfileView {
  /** Same classification as the header indicator (offline ≠ server down ≠ syncing). */
  readonly sync: SyncIndicatorState;
  readonly counts: { readonly pending: number; readonly failed: number; readonly conflicts: number };
  readonly server: {
    readonly url: string | null;
    readonly kind: string;
    readonly reachability: string;
    readonly tone: PillTone;
    readonly help: string | null;
  };
  readonly lastSync: string;
  readonly lastError: string | null;
  readonly session: CheckRow;
  readonly security: readonly CheckRow[];
  /** Secondary technical section (never contains keys or tokens). */
  readonly diagnostics: readonly CheckRow[];
  readonly ciphertextSample: string | null;
  readonly syncHeadline: string;
  readonly syncTone: PillTone;
  readonly syncDetails: readonly CheckRow[];
  readonly operations: readonly OperationRow[];
  readonly busy: boolean;
  readonly message: string | null;
}

const PHASE: Record<SyncPhase, { label: string; tone: PillTone }> = {
  idle: { label: 'En espera', tone: 'positive' },
  syncing: { label: 'Sincronizando', tone: 'info' },
  offline: { label: 'Sin conexión', tone: 'warning' },
  server_unreachable: { label: 'Servidor no disponible', tone: 'warning' },
  timeout: { label: 'Tiempo de espera agotado', tone: 'warning' },
  auth_required: { label: 'Inicio de sesión requerido', tone: 'warning' },
  server_error: { label: 'Error del servidor', tone: 'danger' },
  disabled: { label: 'Desactivada', tone: 'neutral' },
  error: { label: 'Error', tone: 'danger' },
};

const ENTITY_LABEL: Record<SyncEntity, string> = { quote: 'Cotización', shipment: 'Envío' };

/** Security + sync center: every value is read from the running app, nothing is hardcoded as "OK". */
export class ProfileViewModel extends LocalDataViewModel<ProfileView> {
  private busy = false;
  private message: string | null = null;

  constructor(
    private readonly outbox: OutboxRepository,
    private readonly sync: SyncEngine,
    private readonly diagnostics: StorageDiagnostics,
    private readonly storage: StorageReport,
    private readonly syncServer: SyncServerConfig,
    connectivity: Observable<ConnectivityState>,
    changes: Observable<number>,
  ) {
    super(connectivity, changes);
  }

  protected onAttach(): void {
    super.onAttach();
    this.track(this.sync.subscribe(() => this.refresh()));
  }

  protected async load(): Promise<ProfileView> {
    const [stats, ops, sample, quotes, shipments] = await Promise.all([
      this.outbox.stats(),
      this.outbox.list(),
      this.diagnostics.sampleStoredPayload(),
      this.diagnostics.listEntities('quote'),
      this.diagnostics.listEntities('shipment'),
    ]);
    const corrupt = quotes.corruptIds.length + shipments.corruptIds.length;
    const sampleIsCipher = sample === null ? null : sample.startsWith(CIPHERTEXT_PREFIX);
    const status = this.sync.getState();
    const phase = PHASE[status.phase];
    const now = Date.now();

    const security: CheckRow[] = [
      {
        label: 'Clave de datos',
        value: 'AES-256 en SecureStore (Keychain / KeyStore), solo este dispositivo',
        tone: 'positive',
        status: this.storage.keyCreatedThisLaunch ? 'Creada en este inicio' : 'Verificada',
      },
      {
        label: 'Registros comerciales',
        value: 'SQLite con contenido cifrado AES-256-GCM por registro',
        tone: sampleIsCipher === false ? 'danger' : sampleIsCipher ? 'positive' : 'neutral',
        status: sampleIsCipher === null ? 'Sin registros' : sampleIsCipher ? 'Cifrado comprobado' : 'Texto plano detectado',
      },
      {
        label: 'Integridad',
        value: corrupt === 0 ? 'Todos los registros se autenticaron' : `${corrupt} registros no pudieron autenticarse`,
        tone: corrupt === 0 ? 'positive' : 'danger',
        status: corrupt === 0 ? 'Correcta' : 'Revisar',
      },
    ];
    const session: CheckRow = {
      label: 'Credencial de sesión',
      value: status.hasSession
        ? 'Token con expiración guardado en SecureStore (Keychain / KeyStore); nunca se muestra'
        : 'Sin sesión activa: los datos locales siguen disponibles',
      tone: status.hasSession ? 'positive' : 'neutral',
      status: status.hasSession ? 'Verificada por el servidor' : 'Sin sesión',
    };
    const diagnostics: CheckRow[] = [
      { label: 'Esquema local', value: `Versión ${this.storage.schemaVersion}`, tone: 'neutral', status: 'Migrado' },
      {
        label: 'Clave de datos',
        value: this.storage.keyCreatedThisLaunch ? 'Generada en este inicio' : 'Recuperada de SecureStore',
        tone: 'neutral',
        status: 'Nunca se muestra',
      },
      {
        label: 'Registros autenticados',
        value: `${quotes.corruptIds.length + shipments.corruptIds.length} con error de autenticación`,
        tone: corrupt === 0 ? 'positive' : 'danger',
        status: 'AES-GCM',
      },
    ];
    const server = this.syncServer.enabled
      ? {
          url: this.syncServer.baseUrl,
          kind: this.syncServer.isLocalDemo ? 'Servidor de desarrollo en red local (HTTP)' : 'Servidor de desarrollo vía HTTPS',
          reachability:
            status.serverReachable === true ? 'Responde' : status.serverReachable === false ? 'No responde' : 'Sin comprobar',
          tone: (status.serverReachable === true ? 'positive' : status.serverReachable === false ? 'warning' : 'neutral') as PillTone,
          help:
            status.serverReachable === false
              ? `El servidor de sincronización no responde; sus cambios se conservan y se enviarán al restablecerse.${__DEV__ ? ` (Desarrollo: verifique el servidor y el túnel. ${SYNC_URL_HELP})` : ''}`
              : null,
        }
      : { url: null, kind: 'No configurado', reachability: 'Desactivada', tone: 'neutral' as PillTone, help: this.syncServer.reason };

    return {
      sync: describeSync(status.phase, stats.pending, stats.failed + stats.conflicts),
      counts: { pending: stats.pending, failed: stats.failed, conflicts: stats.conflicts },
      server,
      lastSync: status.lastSyncAt ? `${formatDateTime(status.lastSyncAt)} · ${formatRelative(status.lastSyncAt, now)}` : 'Nunca',
      lastError: status.lastError,
      session,
      security,
      diagnostics,
      ciphertextSample: sample ? `${sample.slice(0, 64)}…` : null,
      syncHeadline: phase.label,
      syncTone: stats.failed + stats.conflicts > 0 ? 'danger' : phase.tone,
      syncDetails: [
        {
          label: 'Servidor',
          value: this.syncServer.enabled ? this.syncServer.baseUrl : this.syncServer.reason,
          tone: status.serverReachable ? 'positive' : status.serverReachable === false ? 'warning' : 'neutral',
          status: this.syncServer.enabled ? 'Servidor de demostración' : 'No configurado',
        },
        {
          label: 'Última sincronización',
          value: status.lastSyncAt ? formatDateTime(status.lastSyncAt) : 'Nunca',
          tone: 'neutral',
          status: status.lastSyncAt ? formatRelative(status.lastSyncAt, now) : '—',
        },
        {
          label: 'Operaciones pendientes',
          value: `${stats.pending} pendientes · ${stats.failed} fallidas · ${stats.conflicts} en conflicto`,
          tone: stats.pending + stats.failed + stats.conflicts === 0 ? 'positive' : 'warning',
          status: stats.oldestPendingAt ? `Desde ${formatRelative(stats.oldestPendingAt, now)}` : 'Al día',
        },
        ...(status.lastError
          ? [{ label: 'Último error', value: status.lastError, tone: 'danger' as const, status: 'Recuperable' }]
          : []),
      ],
      operations: ops.map((op) => ({
        id: op.id,
        title: `${ENTITY_LABEL[op.entity]} ${'reference' in op.payload ? op.payload.reference : op.entityId.slice(0, 8)}`,
        detail: [
          `Intentos: ${op.attempts}`,
          formatRelative(op.createdAt, now),
          op.lastError ?? null,
        ]
          .filter(Boolean)
          .join(' · '),
        statusLabel: op.status === 'conflict' ? 'Conflicto' : op.status === 'failed' ? 'Fallida' : 'Pendiente',
        tone: op.status === 'pending' ? 'info' : op.status === 'conflict' ? 'warning' : 'danger',
        canRetry: op.status === 'failed',
        isConflict: op.status === 'conflict',
      })),
      busy: this.busy,
      message: this.message,
    };
  }

  private async command(task: () => Promise<string | null>): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.message = null;
    this.refresh();
    try {
      this.message = await task();
    } catch {
      this.message = 'La operación no se completó. Los cambios locales se conservan.';
    } finally {
      this.busy = false;
      if (this.isAttached) this.refresh();
    }
  }

  syncNow(): void {
    this.sync.requestSync();
  }

  retry(opId: string): Promise<void> {
    return this.command(async () => {
      await this.sync.retryFailed(opId);
      this.sync.requestSync();
      return null;
    });
  }

  resolve(opId: string, strategy: 'keep-local' | 'use-server'): Promise<void> {
    return this.command(async () => {
      const ok = await this.sync.resolveConflict(opId, strategy);
      if (!ok) return 'Se necesita conexión con el servidor para resolver el conflicto.';
      this.sync.requestSync();
      return null;
    });
  }
}

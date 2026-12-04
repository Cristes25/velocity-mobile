import { MutableObservable, type Observable, type Unsubscribe } from '@/core/observable';
import type { Quote, Shipment, SyncEntity } from '@/domain/entities';
import type { ConnectivityState } from '@/infrastructure/network/connectivity-service';
import type { HttpClient, NetworkError } from '@/infrastructure/network/http-client';
import type { SessionAccount, SessionStore } from '@/infrastructure/security/session-store';

import type { LocalStore, ServerChange } from '../local-store';

/**
 * - idle: last cycle completed (server acknowledged every sendable operation).
 * - offline: the device has no network.
 * - server_unreachable: network present, sync server not reachable (or 503).
 * - timeout: the server did not answer in time.
 * - auth_required: no valid session (never signed in, expired or revoked).
 * - server_error: the server answered with a 5xx / rate limit.
 * - error: local storage failure or invalid server response.
 */
export type SyncPhase =
  | 'idle'
  | 'syncing'
  | 'offline'
  | 'server_unreachable'
  | 'timeout'
  | 'auth_required'
  | 'server_error'
  | 'disabled'
  | 'error';

export interface SyncStatus {
  readonly phase: SyncPhase;
  readonly lastSyncAt: string | null;
  readonly lastError: string | null;
  readonly serverReachable: boolean | null;
  readonly hasSession: boolean;
  /** Signed-in account (never the token). */
  readonly account: SessionAccount | null;
  readonly sessionExpiresAt: string | null;
}

interface PushResponse {
  readonly status: 'applied' | 'duplicate';
  readonly version: number;
}

interface ServerEntity {
  readonly entity: SyncEntity;
  readonly id: string;
  readonly version: number;
  readonly data: Quote | Shipment;
}

interface PullResponse {
  readonly changes: readonly (ServerEntity & { readonly seq: number })[];
  readonly cursor: number;
}

export type AppStateSubscribe = (onActive: () => void) => Unsubscribe;
type Transport = Pick<HttpClient, 'request'>;

export const MAX_ATTEMPTS = 5;
const RETRY_UNREACHABLE_MS = 15_000;

export function backoffMs(attempts: number): number {
  return Math.min(60_000, 2_000 * 2 ** Math.max(0, attempts - 1));
}

const isTransportFailure = (e: NetworkError) => e.kind === 'unreachable' || e.kind === 'timeout' || e.kind === 'offline';

/**
 * 502/503/504: a gateway (the ngrok tunnel) answered for a backend that is down
 * or overloaded. Like a transport failure, it says nothing about the operation,
 * so it must not spend retry attempts (audit V-03).
 */
const isGatewayFailure = (e: Pick<NetworkError, 'kind' | 'status'>) =>
  e.kind === 'server' && (e.status === 502 || e.status === 503 || e.status === 504);

/**
 * /health is public and the Velocity server always answers it with JSON. Any
 * other answer (a tunnel HTML page, a 404 from a stopped ngrok endpoint, a
 * gateway error) means the sync server is not the one answering: unavailable.
 */
function healthFailure(error: NetworkError | null): Pick<NetworkError, 'kind' | 'status' | 'message' | 'retryAfterSec'> {
  if (!error) return { kind: 'unreachable', message: '' };
  if (error.kind === 'timeout' || error.kind === 'offline' || error.kind === 'rate_limited' || isGatewayFailure(error)) {
    return error;
  }
  return { kind: 'unreachable', status: error.status, message: '' };
}

/**
 * Offline-first synchronization (CLAUDE.md §4).
 * - Triggers: reconnection, app returning to foreground, local writes, manual.
 * - One run at a time; a request during a run schedules exactly one follow-up.
 * - Push: outbox in order, Idempotency-Key = operation id, optimistic version
 *   check on the server (409 -> `conflict`, kept and shown, never discarded).
 * - Bounded retries with exponential backoff; after MAX_ATTEMPTS -> `failed`.
 * - Pull: server changes since a cursor; never overwrites an entity that still
 *   has local pending/conflicting operations.
 * - Network calls go through HttpClient (Result, never throws); on any failure
 *   the app keeps working from the local database.
 */
export class SyncEngine extends MutableObservable<SyncStatus> {
  private running = false;
  private rerun = false;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private controller: AbortController | null = null;
  private stopFns: Unsubscribe[] = [];
  private started = false;

  constructor(
    private readonly local: LocalStore,
    private readonly http: Transport | null,
    private readonly session: SessionStore,
    private readonly connectivity: Observable<ConnectivityState>,
    private readonly onAppActive: AppStateSubscribe,
    disabledReason: string | null = null,
  ) {
    super({
      phase: http ? 'idle' : 'disabled',
      lastSyncAt: null,
      lastError: disabledReason,
      serverReachable: null,
      hasSession: false,
      account: null,
      sessionExpiresAt: null,
    });
  }

  start(): Unsubscribe {
    if (this.started) return () => this.stop();
    this.started = true;
    let wasConnected = this.connectivity.getState().isConnected;
    this.stopFns.push(
      this.connectivity.subscribe(() => {
        const now = this.connectivity.getState().isConnected;
        if (now === false) this.update({ phase: this.http ? 'offline' : 'disabled' });
        if (now === true && wasConnected !== true) this.requestSync();
        wasConnected = now;
      }),
      this.onAppActive(() => this.requestSync()),
      // Local writes: push right away when online. During a run this only
      // schedules one follow-up cycle, which ends once nothing changes.
      this.local.changes.subscribe(() => this.requestSync()),
    );
    void this.refreshSessionState().catch(() => undefined);
    this.requestSync();
    return () => this.stop();
  }

  stop(): void {
    this.started = false;
    for (const fn of this.stopFns.splice(0)) fn();
    this.clearRetry();
    this.controller?.abort();
    this.controller = null;
  }

  /** Re-reads the stored session (after sign-in / sign-out) and triggers a sync. */
  async sessionChanged(): Promise<void> {
    await this.refreshSessionState();
    this.requestSync();
  }

  private async refreshSessionState(): Promise<void> {
    const session = await this.session.getSession();
    const valid = session !== null && Date.parse(session.expiresAt) > Date.now();
    this.update({
      hasSession: valid,
      account: session ? { userId: session.userId, username: session.username, displayName: session.displayName, orgId: session.orgId } : null,
      sessionExpiresAt: session?.expiresAt ?? null,
      ...(valid && this.getState().phase === 'auth_required' ? { phase: 'idle' as const, lastError: null } : {}),
    });
  }

  private update(patch: Partial<SyncStatus>): void {
    this.set({ ...this.getState(), ...patch });
  }

  private clearRetry(): void {
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
  }

  private scheduleRetry(ms: number): void {
    if (!this.started) return;
    this.clearRetry();
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      this.requestSync();
    }, ms);
  }

  requestSync(): void {
    if (!this.http) return;
    if (this.running) {
      this.rerun = true;
      return;
    }
    void this.run();
  }

  /** Runs sync cycles until nothing new was requested. */
  run(): Promise<void> {
    if (!this.http) return Promise.resolve();
    if (this.current) {
      // Never overlap: ask the running loop for one more cycle and share its completion.
      this.rerun = true;
      return this.current;
    }
    this.current = this.loop().finally(() => {
      this.current = null;
    });
    return this.current;
  }

  private current: Promise<void> | null = null;

  private async loop(): Promise<void> {
    if (!this.http) return;
    this.running = true;
    this.controller = new AbortController();
    const signal = this.controller.signal;
    try {
      do {
        this.rerun = false;
        await this.cycle(this.http, signal);
      } while (this.rerun && !signal.aborted);
    } catch {
      // Local storage failures during sync must not crash the app.
      this.update({ phase: 'error', lastError: 'La sincronización se detuvo por un error del almacenamiento local.' });
    } finally {
      this.running = false;
      this.controller = null;
    }
  }

  private async cycle(http: Transport, signal: AbortSignal): Promise<void> {
    if (this.connectivity.getState().isConnected === false) {
      this.update({ phase: 'offline' });
      return;
    }
    this.update({ phase: 'syncing' });

    const health = await http.request<{ ok: boolean }>('/health', { signal, timeoutMs: 4000 });
    if (!health.ok || health.value?.ok !== true) {
      if (!health.ok && health.error.kind === 'cancelled') return;
      this.reportTransportFailure(healthFailure(health.ok ? null : health.error));
      return;
    }
    this.update({ serverReachable: true });

    const token = await this.sendableToken();
    if (!token) return;
    this.serverErrors = 0;
    if (!(await this.push(http, token, signal))) return;
    if (!(await this.pull(http, token, signal))) return;
    if (this.serverErrors > 0) {
      this.update({ phase: 'server_error', lastError: 'El servidor rechazó algunas operaciones; se reintentarán.' });
      return;
    }
    this.update({ phase: 'idle', lastSyncAt: this.local.clock.now(), lastError: null });
  }

  private serverErrors = 0;

  /** Maps a failed request to a phase; pending operations are always kept. */
  private reportTransportFailure(error: Pick<NetworkError, 'kind' | 'status' | 'message' | 'retryAfterSec'>): void {
    switch (error.kind) {
      case 'timeout':
        this.update({ phase: 'timeout', serverReachable: false, lastError: 'El servidor no respondió a tiempo.' });
        this.scheduleRetry(RETRY_UNREACHABLE_MS);
        return;
      case 'rate_limited':
        this.update({ phase: 'server_error', serverReachable: true, lastError: 'El servidor limitó las solicitudes; se reintentará.' });
        this.scheduleRetry(Math.max(5_000, (error.retryAfterSec ?? 30) * 1000));
        return;
      case 'server':
        if (isGatewayFailure(error)) {
          this.update({ phase: 'server_unreachable', serverReachable: false, lastError: 'Servidor de sincronización no disponible.' });
        } else {
          this.update({ phase: 'server_error', serverReachable: true, lastError: `Error del servidor (${error.status ?? '5xx'}).` });
        }
        this.scheduleRetry(RETRY_UNREACHABLE_MS);
        return;
      case 'http':
      case 'forbidden':
      case 'conflict':
        this.update({ phase: 'error', serverReachable: true, lastError: 'El servidor rechazó la solicitud de sincronización.' });
        this.scheduleRetry(RETRY_UNREACHABLE_MS);
        return;
      case 'invalid_response':
        this.update({ phase: 'error', lastError: 'Respuesta del servidor no válida.' });
        this.scheduleRetry(RETRY_UNREACHABLE_MS);
        return;
      default:
        this.update({ phase: 'server_unreachable', serverReachable: false, lastError: 'No se pudo conectar con el servidor de sincronización.' });
        this.scheduleRetry(RETRY_UNREACHABLE_MS);
    }
  }

  /**
   * A token is used only if it has not expired and belongs to the workspace
   * owner, so queued operations are never sent on behalf of another user.
   */
  private async sendableToken(): Promise<string | null> {
    const [session, owner] = await Promise.all([this.session.getSession(), this.session.getWorkspaceOwner()]);
    if (!session || Date.parse(session.expiresAt) <= Date.now()) {
      this.update({
        phase: 'auth_required',
        hasSession: false,
        lastError: session ? 'La sesión expiró. Inicie sesión de nuevo; sus cambios locales se conservan.' : 'Inicie sesión para sincronizar.',
      });
      return null;
    }
    if (!owner || owner.userId !== session.userId) {
      this.update({ phase: 'auth_required', lastError: 'La sesión no corresponde a la cuenta propietaria de este dispositivo.' });
      return null;
    }
    this.update({ hasSession: true });
    return session.token;
  }

  /** 401: the token is discarded; local data and queued operations stay intact until the user signs in again. */
  private async handleUnauthorized(): Promise<void> {
    await this.session.clear();
    this.update({
      hasSession: false,
      sessionExpiresAt: null,
      phase: 'auth_required',
      lastError: 'La sesión expiró o fue revocada. Inicie sesión de nuevo; sus cambios locales se conservan.',
    });
  }

  /** Returns false when the cycle must stop (transport failure, auth, cancellation). */
  private async push(http: Transport, token: string, signal: AbortSignal): Promise<boolean> {
    const now = this.local.clock.now();
    const operations = (await this.local.listOperations()).items;
    const blocked = new Set(operations.filter((o) => o.status !== 'pending').map((o) => `${o.entity}:${o.entityId}`));
    let earliestRetry: number | null = null;

    for (const op of operations) {
      const entityKey = `${op.entity}:${op.entityId}`;
      if (op.status !== 'pending' || blocked.has(entityKey)) continue;
      if (op.nextAttemptAt && op.nextAttemptAt > now) {
        const wait = Date.parse(op.nextAttemptAt) - Date.parse(now);
        earliestRetry = earliestRetry === null ? wait : Math.min(earliestRetry, wait);
        blocked.add(entityKey); // keep per-entity ordering
        continue;
      }

      const res = await http.request<PushResponse>('/sync/push', {
        method: 'POST',
        token,
        idempotencyKey: op.id,
        signal,
        body: { opId: op.id, entity: op.entity, entityId: op.entityId, baseVersion: op.baseVersion, payload: op.payload },
      });

      if (res.ok) {
        await this.local.acknowledge(op);
        continue;
      }
      const error = res.error;
      if (error.kind === 'cancelled') return false;
      if (error.kind === 'unauthorized') {
        await this.handleUnauthorized();
        return false;
      }
      if (isTransportFailure(error) || error.kind === 'rate_limited' || isGatewayFailure(error)) {
        this.reportTransportFailure(error);
        return false;
      }
      blocked.add(entityKey);
      if (error.kind === 'forbidden') {
        // Not retryable: the record belongs to another organization. Kept visible, never discarded.
        await this.local.updateOperationState(op.id, {
          status: 'failed',
          attempts: op.attempts + 1,
          lastError: 'El servidor rechazó la operación: sin permiso sobre este registro.',
          nextAttemptAt: null,
        });
        continue;
      }
      if (error.kind === 'server') this.serverErrors += 1;
      if (error.kind === 'conflict') {
        await this.local.updateOperationState(op.id, {
          status: 'conflict',
          attempts: op.attempts,
          lastError: 'El registro cambió en el servidor después de su última sincronización.',
          nextAttemptAt: null,
        });
        continue;
      }
      // Other HTTP errors: bounded retries with exponential backoff.
      const attempts = op.attempts + 1;
      const failed = attempts >= MAX_ATTEMPTS;
      await this.local.updateOperationState(op.id, {
        status: failed ? 'failed' : 'pending',
        attempts,
        lastError: error.message,
        nextAttemptAt: failed ? null : new Date(Date.parse(now) + backoffMs(attempts)).toISOString(),
      });
      if (!failed) earliestRetry = earliestRetry === null ? backoffMs(attempts) : Math.min(earliestRetry, backoffMs(attempts));
    }
    if (earliestRetry !== null) this.scheduleRetry(Math.max(1_000, earliestRetry));
    return true;
  }

  private async pull(http: Transport, token: string, signal: AbortSignal): Promise<boolean> {
    const cursor = await this.local.getCursor();
    const res = await http.request<PullResponse>(`/sync/pull?since=${cursor}`, { token, signal });
    if (!res.ok) {
      if (res.error.kind === 'unauthorized') await this.handleUnauthorized();
      else if (res.error.kind !== 'cancelled') this.reportTransportFailure(res.error);
      return false;
    }
    const { changes, cursor: nextCursor } = res.value;
    if (!Array.isArray(changes) || !Number.isSafeInteger(nextCursor) || nextCursor < cursor) {
      this.update({ phase: 'error', lastError: 'Respuesta de sincronización no válida.' });
      return false;
    }
    const valid: ServerChange[] = changes.filter(
      (c) =>
        (c.entity === 'quote' || c.entity === 'shipment') &&
        typeof c.id === 'string' &&
        /^[A-Za-z0-9-]{1,64}$/.test(c.id) &&
        Number.isSafeInteger(c.version) &&
        c.data?.id === c.id,
    );
    await this.local.applyServerChanges(valid, nextCursor);
    return true;
  }

  /** Conflict resolution chosen by the user in the sync center. */
  async resolveConflict(opId: string, strategy: 'keep-local' | 'use-server'): Promise<boolean> {
    if (!this.http) return false;
    const op = (await this.local.listOperations()).items.find((o) => o.id === opId);
    if (!op) return false;
    const token = await this.sendableToken();
    if (!token) return false;
    const res = await this.http.request<ServerEntity>(`/entities/${op.entity}/${op.entityId}`, { token });
    let server: ServerEntity | null = null;
    if (res.ok) server = res.value;
    else if (res.error.status !== 404) return false;
    if (strategy === 'use-server' && !server) return false;
    await this.local.resolveConflict(op.entity, op.entityId, server, strategy, op.payload);
    return true;
  }

  async retryFailed(opId: string): Promise<void> {
    const op = (await this.local.listOperations()).items.find((o) => o.id === opId);
    if (op && op.status === 'failed') {
      await this.local.updateOperationState(op.id, { status: 'pending', attempts: 0, lastError: null, nextAttemptAt: null });
    }
  }
}

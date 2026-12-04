import { ViewModel } from '@/core/view-model';
import type { AuthService } from '@/data/sync/auth-service';
import type { SyncEngine } from '@/data/sync/sync-engine';
import { formatDateTime } from '@/domain/format';
import type { SessionAccount } from '@/infrastructure/security/session-store';

export interface SessionState {
  readonly signedIn: boolean;
  readonly account: SessionAccount | null;
  readonly expiresLabel: string | null;
  /** Account bound to this device's local workspace (null before the first sign-in). */
  readonly owner: SessionAccount | null;
  readonly busy: boolean;
  readonly error: string | null;
  readonly notice: string | null;
  readonly available: boolean;
}

/**
 * Sign-in / sign-out for synchronization. The password is received as a
 * command argument and never kept in state, storage or logs.
 */
export class SessionViewModel extends ViewModel<SessionState> {
  private owner: SessionAccount | null = null;
  private busy = false;
  private error: string | null = null;
  private notice: string | null = null;

  constructor(
    private readonly auth: AuthService,
    private readonly sync: SyncEngine,
    private readonly available: boolean,
  ) {
    super({ signedIn: false, account: null, expiresLabel: null, owner: null, busy: false, error: null, notice: null, available });
  }

  protected onAttach(): void {
    this.track(this.sync.subscribe(() => this.publish()));
    void this.loadOwner();
    this.publish();
  }

  private async loadOwner(): Promise<void> {
    const run = this.beginRun();
    try {
      const owner = await this.auth.getWorkspaceOwner();
      if (!run.isCurrent()) return;
      this.owner = owner;
      this.publish();
    } catch {
      // SecureStore unavailable: the form still works; the server decides.
    }
  }

  private publish(): void {
    if (!this.isAttached) return;
    const s = this.sync.getState();
    this.emit({
      signedIn: s.hasSession,
      account: s.account,
      expiresLabel: s.sessionExpiresAt ? formatDateTime(s.sessionExpiresAt) : null,
      owner: this.owner,
      busy: this.busy,
      error: this.error,
      notice: this.notice,
      available: this.available,
    });
  }

  async login(username: string, password: string): Promise<boolean> {
    if (this.busy) return false;
    this.busy = true;
    this.error = null;
    this.notice = null;
    this.publish();
    let ok = false;
    try {
      const result = await this.auth.login(username, password);
      if (result.ok) {
        ok = true;
        this.owner = this.owner ?? result.account;
        this.notice = 'Sesión iniciada. Sincronizando cambios pendientes…';
        await this.sync.sessionChanged();
      } else {
        this.error = result.message;
      }
    } catch {
      this.error = 'No se pudo iniciar sesión. Sus datos locales no se modificaron.';
    } finally {
      this.busy = false;
      this.publish();
    }
    return ok;
  }

  async logout(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.error = null;
    this.publish();
    try {
      await this.auth.logout();
      await this.sync.sessionChanged();
      this.notice = 'Sesión cerrada. Los datos y cambios pendientes se conservan en este dispositivo.';
    } catch {
      this.error = 'No se pudo cerrar la sesión.';
    } finally {
      this.busy = false;
      this.publish();
    }
  }
}

import type { Observable } from '@/core/observable';
import { failure, loading, offline, type ScreenState, success } from '@/core/screen-state';
import { ViewModel } from '@/core/view-model';
import type { ConnectivityState } from '@/infrastructure/network/connectivity-service';

export type LocalDataState<T> = ScreenState<T> & { readonly refreshing: boolean };

/**
 * Local-first screen: data always comes from protected local storage, so it is
 * available offline. Connectivity only decides whether the state is reported as
 * `success` or `offline` (same data). Any committed local change (user edits,
 * sync acknowledgements, pulled server data) triggers a reload.
 */
export abstract class LocalDataViewModel<T> extends ViewModel<LocalDataState<T>> {
  private data: T | null = null;

  constructor(
    private readonly connectivity: Observable<ConnectivityState>,
    private readonly changes?: Observable<number>,
  ) {
    super({ ...loading<T>(), refreshing: false });
  }

  protected abstract load(): Promise<T>;

  /** Message for load failures; subclasses can specialize (e.g. invalid deep link). */
  protected describeError(_error: unknown): { message: string; retryable: boolean } {
    return { message: 'No se pudieron leer los datos protegidos del dispositivo. Intente de nuevo.', retryable: true };
  }

  protected onAttach(): void {
    this.track(this.connectivity.subscribe(() => this.publish(false)));
    if (this.changes) this.track(this.changes.subscribe(() => void this.reload(false)));
    void this.reload(false);
  }

  refresh(): void {
    void this.reload(true);
  }

  protected get currentData(): T | null {
    return this.data;
  }

  private async reload(isRefresh: boolean): Promise<void> {
    const run = this.beginRun();
    if (isRefresh && this.data !== null) this.publish(true);
    try {
      const data = await this.load();
      if (!run.isCurrent()) return;
      this.data = data;
      this.publish(false);
    } catch (error) {
      if (!run.isCurrent()) return;
      const { message, retryable } = this.describeError(error);
      this.emit({ ...failure<T>(message, retryable), refreshing: false });
    }
  }

  protected publish(refreshing: boolean): void {
    if (this.data === null) return;
    const isOffline = this.connectivity.getState().isConnected === false;
    const base = isOffline ? offline(this.data) : success(this.data);
    this.emit({ ...base, refreshing });
  }
}

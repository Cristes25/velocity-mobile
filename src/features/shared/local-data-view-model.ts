import type { Observable } from '@/core/observable';
import { failure, loading, offline, type ScreenState, success } from '@/core/screen-state';
import { ViewModel } from '@/core/view-model';
import type { ConnectivityState } from '@/infrastructure/network/connectivity-service';

export type LocalDataState<T> = ScreenState<T> & { readonly refreshing: boolean };

/**
 * Local-first screen: data always comes from the encrypted database, so it is
 * available offline. Connectivity only decides whether the state is reported
 * as `success` or `offline` (with the same data).
 */
export abstract class LocalDataViewModel<T> extends ViewModel<LocalDataState<T>> {
  private data: T | null = null;

  constructor(private readonly connectivity: Observable<ConnectivityState>) {
    super({ ...loading<T>(), refreshing: false });
  }

  protected abstract load(): Promise<T>;

  protected onAttach(): void {
    this.track(this.connectivity.subscribe(() => this.publish(false)));
    void this.reload(false);
  }

  refresh(): void {
    void this.reload(true);
  }

  private async reload(isRefresh: boolean): Promise<void> {
    const run = this.beginRun();
    if (isRefresh && this.data !== null) this.publish(true);
    try {
      const data = await this.load();
      if (!run.isCurrent()) return;
      this.data = data;
      this.publish(false);
    } catch {
      if (!run.isCurrent()) return;
      this.emit({
        ...failure<T>('No se pudieron leer los datos locales. Intente de nuevo.'),
        refreshing: false,
      });
    }
  }

  private publish(refreshing: boolean): void {
    if (this.data === null) return;
    const isOffline = this.connectivity.getState().isConnected === false;
    const base = isOffline ? offline(this.data) : success(this.data);
    this.emit({ ...base, refreshing });
  }
}

import * as Network from 'expo-network';

import { MutableObservable, type Unsubscribe } from '@/core/observable';

export interface ConnectivityState {
  /** null until the first native reading arrives. */
  readonly isConnected: boolean | null;
  readonly type: string;
}

/**
 * Device-level connectivity. This says whether a network exists, not whether
 * the sync server answers (on iOS isInternetReachable mirrors isConnected), so
 * the sync engine still verifies the server with its own health check.
 */
export class ConnectivityService extends MutableObservable<ConnectivityState> {
  private subscription: { remove(): void } | null = null;

  constructor() {
    super({ isConnected: null, type: 'UNKNOWN' });
  }

  start(): Unsubscribe {
    if (!this.subscription) {
      this.subscription = Network.addNetworkStateListener((event) => this.apply(event));
      Network.getNetworkStateAsync()
        .then((state) => this.apply(state))
        .catch(() => this.set({ isConnected: false, type: 'UNKNOWN' }));
    }
    return () => this.stop();
  }

  stop(): void {
    this.subscription?.remove();
    this.subscription = null;
  }

  private apply(state: Network.NetworkState): void {
    this.set({ isConnected: state.isConnected ?? false, type: String(state.type ?? 'UNKNOWN') });
  }
}

export type Listener = () => void;
export type Unsubscribe = () => void;

/**
 * Minimal observable value compatible with React's useSyncExternalStore.
 * State is replaced immutably; listeners are notified only on change.
 */
export class Observable<T> {
  private state: T;
  private readonly listeners = new Set<Listener>();

  constructor(initial: T) {
    this.state = initial;
  }

  readonly getState = (): T => this.state;

  readonly subscribe = (listener: Listener): Unsubscribe => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  protected setState(next: T): void {
    if (Object.is(next, this.state)) return;
    this.state = next;
    for (const listener of [...this.listeners]) listener();
  }

  protected clearListeners(): void {
    this.listeners.clear();
  }
}

/** Publicly writable observable for services (connectivity, sync status). */
export class MutableObservable<T> extends Observable<T> {
  set(next: T): void {
    this.setState(next);
  }
}

import { Observable, type Unsubscribe } from './observable';

/**
 * Base class for every ViewModel (MVVM, CLAUDE.md rule 1 and rule 4).
 *
 * Lifecycle:
 *  - `attach()` is called when the view mounts. Subclasses start subscriptions
 *    in `onAttach()` and register their cleanups with `track()`.
 *  - `detach()` is called when the view unmounts / is popped. It aborts
 *    in-flight work, runs every cleanup (listeners, timers, subscriptions) and
 *    invalidates the current generation so late async results are dropped.
 *  - attach/detach are symmetrical, so a React StrictMode double mount is safe.
 */
export abstract class ViewModel<S> extends Observable<S> {
  private cleanups: Unsubscribe[] = [];
  private generation = 0;
  private controller: AbortController | null = null;
  private attached = false;

  attach(): void {
    if (this.attached) return;
    this.attached = true;
    this.generation += 1;
    this.controller = new AbortController();
    this.onAttach();
  }

  detach(): void {
    if (!this.attached) return;
    this.attached = false;
    this.generation += 1;
    this.controller?.abort();
    this.controller = null;
    const pending = this.cleanups;
    this.cleanups = [];
    for (const cleanup of pending.reverse()) {
      try {
        cleanup();
      } catch {
        // A failing cleanup must not prevent the others from running.
      }
    }
    this.onDetach();
  }

  get isAttached(): boolean {
    return this.attached;
  }

  /** Signal aborted when the view is detached; pass it to network calls. */
  protected get signal(): AbortSignal {
    if (!this.controller) {
      const aborted = new AbortController();
      aborted.abort();
      return aborted.signal;
    }
    return this.controller.signal;
  }

  protected track(cleanup: Unsubscribe): void {
    if (!this.attached) {
      cleanup();
      return;
    }
    this.cleanups.push(cleanup);
  }

  protected setInterval(callback: () => void, ms: number): void {
    const id = setInterval(callback, ms);
    this.track(() => clearInterval(id));
  }

  protected setTimeout(callback: () => void, ms: number): void {
    const id = setTimeout(callback, ms);
    this.track(() => clearTimeout(id));
  }

  /**
   * Runs async work and returns a guard: `isCurrent()` is false once the view
   * detached or a newer run started, so stale results are never published.
   */
  protected beginRun(): { isCurrent: () => boolean } {
    const run = this.generation;
    return { isCurrent: () => this.attached && run === this.generation };
  }

  /** Only publishes state while attached. */
  protected emit(next: S): void {
    if (!this.attached) return;
    this.setState(next);
  }

  protected abstract onAttach(): void;

  protected onDetach(): void {}
}

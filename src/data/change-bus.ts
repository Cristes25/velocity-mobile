import { MutableObservable } from '@/core/observable';

/**
 * Local data change signal. Repositories bump it after every committed write
 * (user edits, sync acknowledgements, pulled server changes) so every visible
 * ViewModel reloads from the local store.
 */
export class ChangeBus extends MutableObservable<number> {
  constructor() {
    super(0);
  }

  notify(): void {
    this.set(this.getState() + 1);
  }
}

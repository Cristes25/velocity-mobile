import { ViewModel } from '../view-model';

class ProbeViewModel extends ViewModel<number> {
  cleanupCount = 0;
  ticks = 0;
  signalSeen: AbortSignal | null = null;
  pending: ((value: number) => void) | null = null;

  constructor() {
    super(0);
  }

  protected onAttach(): void {
    this.track(() => {
      this.cleanupCount += 1;
    });
    this.setInterval(() => {
      this.ticks += 1;
    }, 10);
    this.signalSeen = this.signal;
  }

  /** Simulates slow async work whose result may arrive after detach. */
  startSlowLoad(): Promise<void> {
    const run = this.beginRun();
    return new Promise<number>((resolve) => {
      this.pending = resolve;
    }).then((value) => {
      if (run.isCurrent()) this.emit(value);
    });
  }
}

describe('ViewModel lifecycle', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('disposes listeners, timers and aborts requests on detach', () => {
    const vm = new ProbeViewModel();
    vm.attach();
    jest.advanceTimersByTime(35);
    expect(vm.ticks).toBe(3);

    vm.detach();
    expect(vm.cleanupCount).toBe(1);
    expect(vm.signalSeen?.aborted).toBe(true);
    jest.advanceTimersByTime(100);
    expect(vm.ticks).toBe(3);
  });

  it('drops stale async results after the view is popped', async () => {
    const vm = new ProbeViewModel();
    const listener = jest.fn();
    vm.subscribe(listener);
    vm.attach();
    const load = vm.startSlowLoad();
    vm.detach();
    vm.pending?.(42);
    await load;
    expect(vm.getState()).toBe(0);
    expect(listener).not.toHaveBeenCalled();
  });

  it('survives a StrictMode-style attach/detach/attach cycle', () => {
    const vm = new ProbeViewModel();
    vm.attach();
    vm.detach();
    vm.attach();
    expect(vm.isAttached).toBe(true);
    expect(vm.signalSeen?.aborted).toBe(false);
    vm.detach();
    expect(vm.cleanupCount).toBe(2);
  });
});

import { useEffect, useState, useSyncExternalStore } from 'react';

import type { ViewModel } from './view-model';

export type StateOf<VM> = VM extends ViewModel<infer S> ? S : never;

/**
 * Binds a ViewModel to a view: creates it once, attaches it on mount and
 * detaches it (disposing listeners, timers and requests) on unmount / pop.
 */
export function useViewModel<VM extends ViewModel<unknown>>(factory: () => VM): [StateOf<VM>, VM] {
  const [viewModel] = useState(factory);

  useEffect(() => {
    viewModel.attach();
    return () => viewModel.detach();
  }, [viewModel]);

  const state = useSyncExternalStore(viewModel.subscribe, viewModel.getState, viewModel.getState);
  return [state as StateOf<VM>, viewModel];
}

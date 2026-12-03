import type { ReactNode } from 'react';

import { Screen } from '@/ui/components/screen';
import { ErrorState, LoadingState, OfflineBanner } from '@/ui/components/states';

import type { LocalDataState } from './local-data-view-model';

interface LocalStateScreenProps<T> {
  readonly title: string;
  readonly subtitle?: string;
  readonly state: LocalDataState<T>;
  readonly onRefresh: () => void;
  readonly children: (data: T) => ReactNode;
}

/** Renders the Loading / Success / Error / Offline machine identically on every screen. */
export function LocalStateScreen<T>({ title, subtitle, state, onRefresh, children }: LocalStateScreenProps<T>) {
  return (
    <Screen
      title={title}
      subtitle={subtitle}
      banner={state.status === 'offline' ? <OfflineBanner /> : null}
      refreshing={state.refreshing}
      onRefresh={state.status === 'loading' ? undefined : onRefresh}>
      {state.status === 'loading' ? <LoadingState /> : null}
      {state.status === 'error' ? (
        <ErrorState message={state.message} onRetry={state.retryable ? onRefresh : undefined} />
      ) : null}
      {state.status === 'success' || state.status === 'offline' ? children(state.data) : null}
    </Screen>
  );
}

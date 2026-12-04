import type { ReactNode } from 'react';

import { Screen } from '@/ui/components/screen';
import { ErrorState, LoadingState, OfflineBanner } from '@/ui/components/states';

import type { LocalDataState } from './local-data-view-model';

interface LocalStateScreenProps<T> {
  readonly title: string;
  readonly subtitle?: string;
  readonly state: LocalDataState<T>;
  readonly onRefresh: () => void;
  readonly onBack?: () => void;
  readonly leading?: ReactNode;
  readonly accessory?: ReactNode;
  readonly actions?: ReactNode;
  readonly placement?: 'tab' | 'stack';
  readonly footer?: (data: T) => ReactNode;
  readonly children: (data: T) => ReactNode;
}

/** Renders the Loading / Success / Error / Offline machine identically on every screen. */
export function LocalStateScreen<T>({
  title,
  subtitle,
  state,
  onRefresh,
  onBack,
  leading,
  accessory,
  actions,
  placement,
  footer,
  children,
}: LocalStateScreenProps<T>) {
  const hasData = state.status === 'success' || state.status === 'offline';
  return (
    <Screen
      title={title}
      subtitle={subtitle}
      onBack={onBack}
      leading={leading}
      accessory={accessory}
      actions={actions}
      placement={placement}
      banner={state.status === 'offline' ? <OfflineBanner /> : null}
      refreshing={state.refreshing}
      onRefresh={state.status === 'loading' ? undefined : onRefresh}
      footer={hasData && footer ? footer(state.data) : undefined}>
      {state.status === 'loading' ? <LoadingState /> : null}
      {state.status === 'error' ? (
        <ErrorState message={state.message} onRetry={state.retryable ? onRefresh : undefined} />
      ) : null}
      {hasData ? children(state.data) : null}
    </Screen>
  );
}

import { ActivityIndicator, Pressable, StyleSheet } from 'react-native';

import { useServices } from '@/app-shell/services';
import type { Observable } from '@/core/observable';
import { useViewModel } from '@/core/use-view-model';
import { ViewModel } from '@/core/view-model';
import type { OutboxRepository } from '@/data/repositories/contracts';
import type { SyncEngine } from '@/data/sync/sync-engine';
import { AppText, type TextTone } from '@/ui/components/app-text';
import { Icon, type IconName } from '@/ui/components/icon';
import { colors, radii, spacing } from '@/ui/theme';

import { describeSync, type SyncIndicatorKind, type SyncIndicatorState } from './sync-status';

export { describeSync, type SyncIndicatorKind, type SyncIndicatorState } from './sync-status';

export const SYNC_VISUAL: Record<SyncIndicatorKind, { icon: IconName | null; color: string; tone: TextTone }> = {
  synced: { icon: 'check', color: colors.success, tone: 'muted' },
  pending: { icon: 'clock', color: colors.primaryAccent, tone: 'accent' },
  syncing: { icon: null, color: colors.primaryAccent, tone: 'accent' },
  offline: { icon: 'offline', color: colors.warning, tone: 'warning' },
  server_down: { icon: 'serverOff', color: colors.warning, tone: 'warning' },
  timeout: { icon: 'clock', color: colors.warning, tone: 'warning' },
  auth_required: { icon: 'key', color: colors.warning, tone: 'warning' },
  server_error: { icon: 'warning', color: colors.danger, tone: 'danger' },
  not_configured: { icon: 'serverOff', color: colors.textMuted, tone: 'muted' },
  attention: { icon: 'warning', color: colors.danger, tone: 'danger' },
};

export class SyncIndicatorViewModel extends ViewModel<SyncIndicatorState> {
  private pending = 0;
  private problems = 0;

  constructor(
    private readonly sync: SyncEngine,
    private readonly outbox: OutboxRepository,
    private readonly changes: Observable<number>,
  ) {
    super({ kind: 'synced', label: '…', description: 'Comprobando sincronización.' });
  }

  protected onAttach(): void {
    this.track(this.sync.subscribe(() => this.publish()));
    this.track(this.changes.subscribe(() => void this.refreshCounts()));
    void this.refreshCounts();
  }

  private async refreshCounts(): Promise<void> {
    const run = this.beginRun();
    try {
      const stats = await this.outbox.stats();
      if (!run.isCurrent()) return;
      this.pending = stats.pending;
      this.problems = stats.failed + stats.conflicts;
    } catch {
      // Informative only; the sync center shows detailed errors.
    }
    this.publish();
  }

  private publish(): void {
    this.emit(describeSync(this.sync.getState().phase, this.pending, this.problems));
  }
}

/** Compact pill for the top bar: icon + a few words, never wider than needed. */
export function SyncIndicator({ onPress }: { readonly onPress?: () => void }) {
  const services = useServices();
  const [state] = useViewModel(() => new SyncIndicatorViewModel(services.sync, services.outbox, services.changes));
  const visual = SYNC_VISUAL[state.kind];
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityLabel={`Sincronización: ${state.description}`}
      accessibilityHint={onPress ? 'Abre el centro de sincronización' : undefined}
      hitSlop={8}
      style={styles.pill}>
      {visual.icon ? <Icon name={visual.icon} size={12} color={visual.color} /> : <ActivityIndicator size="small" color={visual.color} style={styles.spinner} />}
      <AppText variant="micro" tone={visual.tone} numberOfLines={1}>
        {state.label}
      </AppText>
    </Pressable>
  );
}

/** Backwards-compatible name. */
export const SyncBadge = SyncIndicator;

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 28,
    paddingHorizontal: spacing.sm + 2,
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    maxWidth: 190,
  },
  spinner: { transform: [{ scale: 0.6 }], width: 12, height: 12 },
});


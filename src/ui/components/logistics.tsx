import { StyleSheet, View } from 'react-native';

import { colors, radii, spacing } from '../theme';
import { AppText } from './app-text';
import { Icon, type IconName } from './icon';
import type { PillTone } from './layout';

export type ModeIcon = Extract<IconName, 'air' | 'sea' | 'land' | 'local' | 'customs'>;

/**
 * Visual route: origin ● ─ streaks ─ [mode] ─ streaks ─ ● destination.
 * Purely schematic — it does NOT represent a live GPS position.
 */
export function RouteLine({
  origin,
  destination,
  mode,
  modeLabel,
  compact,
}: {
  readonly origin: string;
  readonly destination: string;
  readonly mode: ModeIcon;
  readonly modeLabel: string;
  readonly compact?: boolean;
}) {
  return (
    <View style={styles.route} accessible accessibilityLabel={`Ruta ${origin} a ${destination}, ${modeLabel}`}>
      <View style={styles.ends}>
        <View style={styles.endpoint}>
          <AppText variant="caption" tone="muted">
            Origen
          </AppText>
          <AppText variant={compact ? 'label' : 'heading'}>{origin}</AppText>
        </View>
        <View style={[styles.endpoint, styles.endRight]}>
          <AppText variant="caption" tone="muted">
            Destino
          </AppText>
          <AppText variant={compact ? 'label' : 'heading'} style={styles.right}>
            {destination}
          </AppText>
        </View>
      </View>
      <View style={styles.track}>
        <View style={[styles.node, styles.nodeStart]} />
        <View style={styles.line} />
        <View style={styles.modeBadge}>
          <Icon name={mode} size={compact ? 13 : 15} color={colors.primaryAccent} />
        </View>
        <View style={styles.streaks}>
          {[0, 1, 2, 3, 4].map((i) => (
            <View key={i} style={[styles.streak, { opacity: 0.85 - i * 0.12 }]} />
          ))}
        </View>
        <View style={[styles.node, styles.nodeEnd]} />
      </View>
    </View>
  );
}

export interface TimelineItem {
  readonly id: string;
  readonly title: string;
  readonly note?: string;
  readonly when: string;
  readonly tone: PillTone;
}

const TONE_COLOR: Record<PillTone, string> = {
  neutral: colors.textMuted,
  info: colors.primary,
  positive: colors.success,
  warning: colors.warning,
  danger: colors.danger,
};

/** Vertical event timeline (most recent first). */
export function Timeline({ items }: { readonly items: readonly TimelineItem[] }) {
  return (
    <View style={styles.timeline}>
      {items.map((item, i) => (
        <View key={item.id} style={styles.tlRow} accessible accessibilityLabel={`${item.title}, ${item.when}${item.note ? `, ${item.note}` : ''}`}>
          <View style={styles.tlRail}>
            <View style={[styles.tlDot, { borderColor: TONE_COLOR[item.tone] }, i === 0 && { backgroundColor: TONE_COLOR[item.tone] }]} />
            {i < items.length - 1 ? <View style={styles.tlLine} /> : null}
          </View>
          <View style={styles.tlBody}>
            <View style={styles.tlHead}>
              <AppText variant="heading" style={styles.flex}>
                {item.title}
              </AppText>
              <AppText variant="caption" tone="muted">
                {item.when}
              </AppText>
            </View>
            {item.note ? <AppText tone="muted">{item.note}</AppText> : null}
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  route: { gap: spacing.sm },
  ends: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md },
  endpoint: { flexShrink: 1, gap: 1 },
  endRight: { alignItems: 'flex-end' },
  right: { textAlign: 'right' },
  track: { flexDirection: 'row', alignItems: 'center' },
  node: { width: 10, height: 10, borderRadius: 5 },
  nodeStart: { backgroundColor: colors.primary },
  nodeEnd: { borderWidth: 2, borderColor: colors.primaryAccent, backgroundColor: colors.background },
  line: { flex: 1, height: 2, backgroundColor: colors.primary, opacity: 0.7 },
  streaks: { flex: 1, flexDirection: 'row', justifyContent: 'space-evenly', alignItems: 'center' },
  streak: { width: 10, height: 3, borderRadius: 2, backgroundColor: colors.primaryAccent, transform: [{ skewX: '-18deg' }] },
  modeBadge: {
    width: 30,
    height: 30,
    borderRadius: radii.pill,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: spacing.xs,
  },
  timeline: { gap: 0 },
  tlRow: { flexDirection: 'row', gap: spacing.md },
  tlRail: { width: 14, alignItems: 'center' },
  tlDot: { width: 12, height: 12, borderRadius: 6, borderWidth: 2, marginTop: 5, backgroundColor: colors.surface },
  tlLine: { flex: 1, width: 2, backgroundColor: colors.border, marginVertical: 2 },
  tlBody: { flex: 1, gap: 2, paddingBottom: spacing.lg },
  tlHead: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
});

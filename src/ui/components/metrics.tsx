import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { colors, elevation, radii, spacing } from '../theme';
import { AppText, type TextTone } from './app-text';
import { VelocityMark } from './brand';
import { Icon, type IconName } from './icon';

export interface HeroLine {
  readonly label: string;
  readonly value: string;
  readonly tone?: TextTone;
}

/**
 * The signature card: violet aura, tabular headline figure and two supporting
 * figures. Used for the dashboard portfolio and for the live quote ledger.
 */
export function FinancialHeroCard({
  caption,
  headline,
  lines,
  note,
  accessory,
}: {
  readonly caption: string;
  readonly headline: string;
  readonly lines: readonly HeroLine[];
  readonly note?: string;
  readonly accessory?: ReactNode;
}) {
  return (
    <View style={styles.hero}>
      {/* Decorative aura and streaks (no gradients library). */}
      <View style={[styles.aura, styles.auraLarge]} pointerEvents="none" />
      <View style={[styles.aura, styles.auraSmall]} pointerEvents="none" />
      <View style={styles.heroMark} pointerEvents="none">
        <VelocityMark size={64} color={colors.primarySoft} />
      </View>

      <View style={styles.heroTop}>
        <AppText variant="label" tone="muted" style={styles.flex}>
          {caption}
        </AppText>
        {accessory}
      </View>
      <View accessible accessibilityLabel={`${caption}: ${headline}`}>
        <AppText variant="hero" adjustsFontSizeToFit numberOfLines={1} minimumFontScale={0.6}>
          {headline}
        </AppText>
      </View>
      <View style={styles.heroLines}>
        {lines.map((l) => (
          <View key={l.label} style={styles.heroLine} accessible accessibilityLabel={`${l.label}: ${l.value}`}>
            <AppText variant="caption" tone="muted">
              {l.label}
            </AppText>
            <AppText variant="figureSmall" tone={l.tone ?? 'default'} numberOfLines={1} adjustsFontSizeToFit>
              {l.value}
            </AppText>
          </View>
        ))}
      </View>
      {note ? (
        <AppText variant="caption" tone="muted">
          {note}
        </AppText>
      ) : null}
    </View>
  );
}

export function MetricCard({
  label,
  value,
  icon,
  tone = 'default',
  caption,
  onPress,
}: {
  readonly label: string;
  readonly value: string;
  readonly icon: IconName;
  readonly tone?: TextTone;
  readonly caption?: string;
  readonly onPress?: () => void;
}) {
  const body = (
    <>
      <View style={styles.metricTop}>
        <View style={styles.metricIcon}>
          <Icon name={icon} size={15} color={colors.primaryAccent} />
        </View>
      </View>
      <AppText variant="figure" tone={tone}>
        {value}
      </AppText>
      <AppText variant="label" tone="muted" numberOfLines={2}>
        {label}
      </AppText>
      {caption ? (
        <AppText variant="caption" tone="muted">
          {caption}
        </AppText>
      ) : null}
    </>
  );
  const a11y = `${label}: ${value}${caption ? `, ${caption}` : ''}`;
  if (!onPress) {
    return (
      <View style={styles.metric} accessible accessibilityLabel={a11y}>
        {body}
      </View>
    );
  }
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      style={({ pressed }) => [styles.metric, pressed && styles.pressed]}>
      {body}
    </Pressable>
  );
}

export function MetricGrid({ children }: { readonly children: ReactNode }) {
  return <View style={styles.grid}>{children}</View>;
}

export function QuickAction({
  label,
  icon,
  onPress,
  badge,
}: {
  readonly label: string;
  readonly icon: IconName;
  readonly onPress: () => void;
  readonly badge?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={badge ? `${label}, ${badge}` : label}
      style={({ pressed }) => [styles.quick, pressed && styles.pressed]}>
      <View style={styles.quickIcon}>
        <Icon name={icon} size={20} color={colors.primaryAccent} />
        {badge ? (
          <View style={styles.quickBadge}>
            <AppText variant="micro" tone="onPrimary">
              {badge}
            </AppText>
          </View>
        ) : null}
      </View>
      <AppText variant="caption" numberOfLines={1} style={styles.quickLabel}>
        {label}
      </AppText>
    </Pressable>
  );
}

export function QuickActions({ children }: { readonly children: ReactNode }) {
  return <View style={styles.quickRow}>{children}</View>;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hero: {
    backgroundColor: colors.elevated,
    borderRadius: radii.xl,
    padding: spacing.xl,
    gap: spacing.sm,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(185, 163, 255, 0.18)',
    ...elevation.glow,
  },
  aura: { position: 'absolute', borderRadius: 999, backgroundColor: colors.primaryGlow },
  auraLarge: { width: 260, height: 260, top: -150, right: -90 },
  auraSmall: { width: 160, height: 160, top: -80, right: -30, backgroundColor: 'rgba(99, 102, 241, 0.18)' },
  heroMark: { position: 'absolute', right: spacing.lg, bottom: spacing.lg },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  heroLines: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xl,
    marginTop: spacing.sm,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(185, 163, 255, 0.22)',
  },
  heroLine: { gap: 2, minWidth: 110 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  metric: {
    flexGrow: 1,
    flexBasis: 150,
    gap: spacing.xs,
    padding: spacing.lg,
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  metricTop: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: spacing.xs },
  metricIcon: {
    width: 30,
    height: 30,
    borderRadius: radii.sm,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { backgroundColor: colors.elevated, transform: [{ scale: 0.985 }] },
  quickRow: { flexDirection: 'row', gap: spacing.sm },
  quick: {
    flex: 1,
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xs,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    minHeight: 84,
  },
  quickIcon: {
    width: 42,
    height: 42,
    borderRadius: radii.md,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickBadge: {
    position: 'absolute',
    top: -6,
    right: -8,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    backgroundColor: colors.primaryAction,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickLabel: { textAlign: 'center' },
});

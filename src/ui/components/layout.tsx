import type { ReactNode } from 'react';
import { Pressable, type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';

import { colors, radii, spacing } from '../theme';
import { AppText, type TextTone } from './app-text';
import { Icon, type IconName } from './icon';

export function Card({
  children,
  style,
  onPress,
  accessibilityLabel,
  accessibilityHint,
}: {
  readonly children: ReactNode;
  readonly style?: StyleProp<ViewStyle>;
  readonly onPress?: () => void;
  readonly accessibilityLabel?: string;
  readonly accessibilityHint?: string;
}) {
  if (!onPress) return <View style={[styles.card, style]}>{children}</View>;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      style={({ pressed }) => [styles.card, style, pressed && styles.cardPressed]}>
      {children}
    </Pressable>
  );
}

export function SectionHeader({
  title,
  caption,
  action,
}: {
  readonly title: string;
  readonly caption?: string;
  readonly action?: ReactNode;
}) {
  return (
    <View style={styles.sectionHeader}>
      <View style={styles.flex}>
        <AppText variant="title" accessibilityRole="header">
          {title}
        </AppText>
        {caption ? (
          <AppText variant="caption" tone="muted">
            {caption}
          </AppText>
        ) : null}
      </View>
      {action}
    </View>
  );
}

/** Titled group of rows inside one surface, separated by hairlines. */
export function Section({
  title,
  caption,
  action,
  children,
}: {
  readonly title?: string;
  readonly caption?: string;
  readonly action?: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <View style={styles.section}>
      {title ? <SectionHeader title={title} caption={caption} action={action} /> : null}
      <View style={styles.group}>{children}</View>
    </View>
  );
}

interface RowProps {
  readonly title: string;
  readonly subtitle?: string;
  readonly detail?: string;
  readonly value?: string;
  readonly valueTone?: TextTone;
  readonly icon?: IconName;
  readonly badge?: ReactNode;
  readonly onPress?: () => void;
  readonly last?: boolean;
  readonly accessibilityHint?: string;
}

export function Row({ title, subtitle, detail, value, valueTone = 'default', icon, badge, onPress, last, accessibilityHint }: RowProps) {
  const label = [title, subtitle, detail, value].filter(Boolean).join(', ');
  const content = (
    <View style={[styles.row, !last && styles.rowDivider]}>
      {icon ? (
        <View style={styles.iconWell}>
          <Icon name={icon} size={16} color={colors.primaryAccent} />
        </View>
      ) : null}
      <View style={styles.rowMain}>
        <AppText variant="heading">{title}</AppText>
        {subtitle ? <AppText tone="muted">{subtitle}</AppText> : null}
        {detail ? (
          <AppText variant="caption" tone="muted">
            {detail}
          </AppText>
        ) : null}
        {badge ? <View style={styles.badgeLine}>{badge}</View> : null}
      </View>
      {value ? (
        <AppText variant="figureSmall" tone={valueTone} style={styles.value}>
          {value}
        </AppText>
      ) : null}
      {onPress ? <Icon name="chevronRight" size={14} color={colors.textMuted} /> : null}
    </View>
  );
  if (!onPress) {
    return (
      <View accessible accessibilityLabel={label}>
        {content}
      </View>
    );
  }
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      style={({ pressed }) => pressed && styles.pressed}>
      {content}
    </Pressable>
  );
}

/** Label/value pair for specification grids. */
export function KeyValue({ label, value }: { readonly label: string; readonly value: string }) {
  return (
    <View style={styles.kv} accessible accessibilityLabel={`${label}: ${value}`}>
      <AppText variant="caption" tone="muted">
        {label}
      </AppText>
      <AppText variant="label">{value}</AppText>
    </View>
  );
}

export function KeyValueGrid({ items }: { readonly items: readonly { label: string; value: string }[] }) {
  return (
    <View style={styles.kvGrid}>
      {items.map((i) => (
        <KeyValue key={i.label} label={i.label} value={i.value} />
      ))}
    </View>
  );
}

export type PillTone = 'neutral' | 'info' | 'positive' | 'warning' | 'danger';

const CHIP: Record<PillTone, { bg: string; fg: TextTone; dot: string }> = {
  neutral: { bg: colors.neutralSoft, fg: 'muted', dot: colors.textMuted },
  info: { bg: colors.primarySoft, fg: 'accent', dot: colors.primary },
  positive: { bg: colors.successSoft, fg: 'positive', dot: colors.success },
  warning: { bg: colors.warningSoft, fg: 'warning', dot: colors.warning },
  danger: { bg: colors.dangerSoft, fg: 'danger', dot: colors.danger },
};

/** Status chip: dot + short label; colour is never the only signal (text is always present). */
export function StatusChip({ label, tone = 'neutral' }: { readonly label: string; readonly tone?: PillTone }) {
  return (
    <View style={[styles.chip, { backgroundColor: CHIP[tone].bg }]}>
      <View style={[styles.dot, { backgroundColor: CHIP[tone].dot }]} />
      <AppText variant="micro" tone={CHIP[tone].fg} numberOfLines={1}>
        {label}
      </AppText>
    </View>
  );
}

/** Backwards-compatible name. */
export const Pill = StatusChip;

export function ChipRow({ children }: { readonly children: ReactNode }) {
  return <View style={styles.chipRow}>{children}</View>;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.md,
  },
  cardPressed: { backgroundColor: colors.elevated },
  section: { gap: spacing.md },
  sectionHeader: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.md },
  group: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    minHeight: 56,
  },
  rowDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  rowMain: { flex: 1, gap: 2 },
  badgeLine: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: spacing.xs },
  value: { textAlign: 'right', flexShrink: 0, maxWidth: '50%' },
  iconWell: {
    width: 32,
    height: 32,
    borderRadius: radii.sm,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { backgroundColor: colors.elevated },
  kv: { flexGrow: 1, flexBasis: 140, gap: 2, paddingVertical: spacing.xs },
  kvGrid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.lg, rowGap: spacing.sm },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radii.pill,
    alignSelf: 'flex-start',
  },
  dot: { width: 6, height: 6, borderRadius: 3 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
});

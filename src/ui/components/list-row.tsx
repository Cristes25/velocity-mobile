import { StyleSheet, View } from 'react-native';

import { colors, radii, spacing } from '../theme';
import { AppText } from './app-text';

interface ListRowProps {
  readonly title: string;
  readonly subtitle?: string;
  readonly meta?: string;
  readonly trailing?: string;
  readonly trailingTone?: 'default' | 'danger' | 'positive';
  readonly badge?: string;
}

export function ListRow({ title, subtitle, meta, trailing, trailingTone = 'default', badge }: ListRowProps) {
  return (
    <View style={styles.row} accessible accessibilityLabel={[title, subtitle, meta, trailing, badge].filter(Boolean).join(', ')}>
      <View style={styles.main}>
        <View style={styles.titleLine}>
          <AppText variant="heading" numberOfLines={1} style={styles.flex}>
            {title}
          </AppText>
          {badge ? (
            <View style={styles.badge}>
              <AppText variant="caption" tone="muted">
                {badge}
              </AppText>
            </View>
          ) : null}
        </View>
        {subtitle ? (
          <AppText tone="muted" numberOfLines={1}>
            {subtitle}
          </AppText>
        ) : null}
        {meta ? (
          <AppText variant="caption" tone="muted">
            {meta}
          </AppText>
        ) : null}
      </View>
      {trailing ? (
        <AppText variant="heading" tone={trailingTone} style={styles.trailing}>
          {trailing}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.lg,
    minHeight: 64,
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  main: { flex: 1, gap: 2 },
  titleLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  flex: { flexShrink: 1 },
  badge: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radii.sm,
    backgroundColor: colors.background,
  },
  trailing: { fontVariant: ['tabular-nums'] },
});

import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { chartPalette, colors, radii, spacing } from '../theme';
import { AppText } from './app-text';

export interface ChartDatum {
  readonly key: string;
  readonly label: string;
  readonly value: number;
  /** Human-readable value (count, money) — charts never show bare unlabeled colour. */
  readonly display: string;
}

export function ChartCard({
  title,
  caption,
  children,
  accessory,
}: {
  readonly title: string;
  readonly caption?: string;
  readonly children: ReactNode;
  readonly accessory?: ReactNode;
}) {
  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <View style={styles.flex}>
          <AppText variant="heading" accessibilityRole="header">
            {title}
          </AppText>
          {caption ? (
            <AppText variant="caption" tone="muted">
              {caption}
            </AppText>
          ) : null}
        </View>
        {accessory}
      </View>
      {children}
    </View>
  );
}

/** Pure geometry, exported for tests: zero/negative values get no segment at all. */
export function segmentShares(data: readonly ChartDatum[]): { key: string; share: number }[] {
  const positive = data.filter((d) => Number.isFinite(d.value) && d.value > 0);
  const total = positive.reduce((s, d) => s + d.value, 0);
  if (total <= 0) return [];
  return positive.map((d) => ({ key: d.key, share: d.value / total }));
}

/**
 * Proportional distribution bar + legend (part-to-whole). Values of zero are
 * omitted from the bar but stay in the legend with their real value; an empty
 * data set shows an explicit empty track and message instead of fake segments.
 */
export function DistributionBar({ data, emptyLabel }: { readonly data: readonly ChartDatum[]; readonly emptyLabel: string }) {
  const shares = segmentShares(data);
  const colorFor = (key: string) => chartPalette[data.findIndex((d) => d.key === key) % chartPalette.length] ?? colors.primary;
  const summary = data.map((d) => `${d.label}: ${d.display}`).join(', ');
  return (
    <View style={styles.dist} accessible accessibilityLabel={shares.length ? summary : emptyLabel}>
      <View style={styles.track}>
        {shares.map((s, i) => (
          <View
            key={s.key}
            style={[
              styles.segment,
              { flexGrow: s.share, backgroundColor: colorFor(s.key) },
              i > 0 && styles.segmentGap,
            ]}
          />
        ))}
      </View>
      {shares.length === 0 ? (
        <AppText variant="caption" tone="muted">
          {emptyLabel}
        </AppText>
      ) : null}
      <View style={styles.legend}>
        {data.map((d) => (
          <View key={d.key} style={styles.legendItem}>
            <View style={[styles.swatch, { backgroundColor: d.value > 0 ? colorFor(d.key) : colors.border }]} />
            <AppText variant="caption" tone="muted" style={styles.flex} numberOfLines={1}>
              {d.label}
            </AppText>
            <AppText variant="label" style={styles.tabular}>
              {d.display}
            </AppText>
          </View>
        ))}
      </View>
    </View>
  );
}

/** Horizontal bars for comparing magnitudes; a zero value renders an empty track. */
export function BarList({ data, max }: { readonly data: readonly ChartDatum[]; readonly max?: number }) {
  const top = max ?? Math.max(0, ...data.map((d) => d.value));
  return (
    <View style={styles.bars}>
      {data.map((d) => {
        const ratio = top > 0 && d.value > 0 ? Math.max(0.03, d.value / top) : 0;
        return (
          <View key={d.key} style={styles.barRow} accessible accessibilityLabel={`${d.label}: ${d.display}`}>
            <View style={styles.barHead}>
              <AppText variant="label" tone="muted">
                {d.label}
              </AppText>
              <AppText variant="label" style={styles.tabular}>
                {d.display}
              </AppText>
            </View>
            <View style={styles.barTrack}>
              {ratio > 0 ? <View style={[styles.barFill, { width: `${ratio * 100}%` }]} /> : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  tabular: { fontVariant: ['tabular-nums'] },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.lg,
  },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  dist: { gap: spacing.md },
  track: {
    flexDirection: 'row',
    height: 12,
    borderRadius: radii.pill,
    overflow: 'hidden',
    backgroundColor: colors.background,
  },
  segment: { flexBasis: 0, height: 12 },
  segmentGap: { marginLeft: 2 },
  legend: { gap: spacing.sm },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  swatch: { width: 10, height: 10, borderRadius: 3 },
  bars: { gap: spacing.md },
  barRow: { gap: spacing.xs },
  barHead: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md },
  barTrack: { height: 8, borderRadius: radii.pill, backgroundColor: colors.background, overflow: 'hidden' },
  barFill: { height: 8, borderRadius: radii.pill, backgroundColor: colors.primary },
});

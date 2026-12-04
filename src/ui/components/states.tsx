import { useEffect, useState } from 'react';
import { ActivityIndicator, AccessibilityInfo, Animated, StyleSheet, View } from 'react-native';

import { colors, radii, spacing } from '../theme';
import { AppText } from './app-text';
import { VelocityMark } from './brand';
import { Button } from './button';
import { Icon, type IconName } from './icon';

/** Shimmering placeholder (respects "reduce motion"). */
export function Skeleton({ height = 72, radius = radii.lg }: { readonly height?: number; readonly radius?: number }) {
  const [opacity] = useState(() => new Animated.Value(0.55));
  useEffect(() => {
    let loop: Animated.CompositeAnimation | null = null;
    let cancelled = false;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((reduce) => {
        if (reduce || cancelled) return;
        loop = Animated.loop(
          Animated.sequence([
            Animated.timing(opacity, { toValue: 1, duration: 700, useNativeDriver: true }),
            Animated.timing(opacity, { toValue: 0.55, duration: 700, useNativeDriver: true }),
          ]),
        );
        loop.start();
      })
      // No reading available: keep the static placeholder instead of an unhandled rejection.
      .catch(() => undefined);
    return () => {
      cancelled = true;
      loop?.stop();
    };
  }, [opacity]);
  return (
    <Animated.View
      style={[styles.skeleton, { height, borderRadius: radius, opacity }]}
      accessible
      accessibilityLabel="Cargando"
      accessibilityRole="progressbar"
    />
  );
}

/** Backwards-compatible name. */
export const SkeletonBlock = Skeleton;

export function LoadingState({ rows = 3 }: { readonly rows?: number }) {
  return (
    <View style={styles.stack}>
      <Skeleton height={168} radius={radii.xl} />
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} />
      ))}
    </View>
  );
}

export function BlockingLoader({ message }: { readonly message: string }) {
  return (
    <View style={styles.center}>
      <VelocityMark size={40} />
      <ActivityIndicator color={colors.primaryAccent} />
      <AppText tone="muted">{message}</AppText>
    </View>
  );
}

interface ErrorStateProps {
  readonly title?: string;
  readonly message: string;
  readonly onRetry?: () => void;
}

export function ErrorState({ title = 'No se pudo cargar', message, onRetry }: ErrorStateProps) {
  return (
    <View style={[styles.panel, styles.errorPanel]} accessibilityRole="alert">
      <View style={styles.titleRow}>
        <Icon name="warning" size={18} color={colors.danger} />
        <AppText variant="heading" tone="danger">
          {title}
        </AppText>
      </View>
      <AppText>{message}</AppText>
      {onRetry ? <Button label="Reintentar" variant="secondary" onPress={onRetry} /> : null}
    </View>
  );
}

interface EmptyStateProps {
  readonly title: string;
  readonly message: string;
  readonly icon?: IconName;
  readonly actionLabel?: string;
  readonly onAction?: () => void;
}

export function EmptyState({ title, message, icon = 'chart', actionLabel, onAction }: EmptyStateProps) {
  return (
    <View style={[styles.panel, styles.emptyPanel]}>
      <View style={styles.emptyIcon}>
        <Icon name={icon} size={22} color={colors.primaryAccent} />
      </View>
      <AppText variant="heading" style={styles.centerText}>
        {title}
      </AppText>
      <AppText tone="muted" style={styles.centerText}>
        {message}
      </AppText>
      {actionLabel && onAction ? <Button label={actionLabel} icon="add" onPress={onAction} /> : null}
    </View>
  );
}

/** Compact connectivity banner: data shown comes from the encrypted local database. */
export function OfflineBanner() {
  return (
    <View style={styles.offline} accessibilityRole="alert" accessibilityLiveRegion="polite">
      <Icon name="offline" size={14} color={colors.warning} />
      <AppText variant="caption" tone="warning" style={styles.flex}>
        Sin conexión · trabajando con datos cifrados del dispositivo
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  stack: { gap: spacing.md },
  skeleton: { backgroundColor: colors.surface },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.lg,
    padding: spacing.xl,
    backgroundColor: colors.background,
  },
  panel: {
    gap: spacing.md,
    padding: spacing.xl,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  errorPanel: { backgroundColor: colors.dangerSoft, borderColor: 'rgba(251, 113, 133, 0.35)' },
  emptyPanel: { alignItems: 'center' },
  emptyIcon: {
    width: 48,
    height: 48,
    borderRadius: radii.md,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerText: { textAlign: 'center' },
  offline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.md,
    backgroundColor: colors.warningSoft,
  },
});

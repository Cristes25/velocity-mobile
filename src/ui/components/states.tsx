import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { colors, radii, spacing } from '../theme';
import { AppText } from './app-text';
import { Button } from './button';

/** Placeholder blocks shown while local data loads (no spinner-only screens). */
export function SkeletonBlock({ height = 72 }: { readonly height?: number }) {
  return (
    <View
      style={[styles.skeleton, { height }]}
      accessible
      accessibilityLabel="Cargando"
      accessibilityRole="progressbar"
    />
  );
}

export function LoadingState({ rows = 3 }: { readonly rows?: number }) {
  return (
    <View style={styles.stack}>
      {Array.from({ length: rows }, (_, i) => (
        <SkeletonBlock key={i} />
      ))}
    </View>
  );
}

export function BlockingLoader({ message }: { readonly message: string }) {
  return (
    <View style={styles.center}>
      <ActivityIndicator color={colors.blue} />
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
      <AppText variant="heading" tone="danger">
        {title}
      </AppText>
      <AppText>{message}</AppText>
      {onRetry ? <Button label="Reintentar" variant="secondary" onPress={onRetry} /> : null}
    </View>
  );
}

interface EmptyStateProps {
  readonly title: string;
  readonly message: string;
  readonly actionLabel?: string;
  readonly onAction?: () => void;
}

export function EmptyState({ title, message, actionLabel, onAction }: EmptyStateProps) {
  return (
    <View style={styles.panel}>
      <AppText variant="heading">{title}</AppText>
      <AppText tone="muted">{message}</AppText>
      {actionLabel && onAction ? <Button label={actionLabel} onPress={onAction} /> : null}
    </View>
  );
}

/** Persistent banner: data shown comes from the encrypted local database. */
export function OfflineBanner() {
  return (
    <View style={styles.offline} accessibilityRole="alert" accessibilityLiveRegion="polite">
      <AppText variant="label" tone="muted">
        Sin conexión. Mostrando datos guardados en este dispositivo; los cambios se sincronizarán al reconectar.
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: spacing.md },
  skeleton: { borderRadius: radii.md, backgroundColor: colors.border },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    padding: spacing.xl,
    backgroundColor: colors.background,
  },
  panel: {
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  errorPanel: { backgroundColor: colors.dangerSurface, borderColor: colors.dangerSurface },
  offline: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    backgroundColor: colors.offlineSurface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
});

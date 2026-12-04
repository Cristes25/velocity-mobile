import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, maxContentWidth, spacing, touchTarget } from '../theme';
import { AppText } from './app-text';
import { Icon } from './icon';

interface AppHeaderProps {
  readonly title: string;
  readonly subtitle?: string;
  /** Left side of the top bar (e.g. the wordmark on the dashboard). */
  readonly leading?: ReactNode;
  /** Right side of the top bar (e.g. the compact sync indicator). */
  readonly trailing?: ReactNode;
  readonly onBack?: () => void;
  readonly actions?: ReactNode;
}

/**
 * Two-tier header: a compact top bar (back / brand + status) and, below it, the
 * title on its own full-width line so it never wraps around the status indicator.
 */
export function AppHeader({ title, subtitle, leading, trailing, onBack, actions }: AppHeaderProps) {
  const showTopBar = !!(leading || trailing || onBack);
  return (
    <View style={styles.header}>
      {showTopBar ? (
        <View style={styles.topBar}>
          {onBack ? (
            <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="Volver" hitSlop={10} style={styles.back}>
              <Icon name="back" size={16} color={colors.primaryAccent} />
              <AppText variant="label" tone="accent">
                Volver
              </AppText>
            </Pressable>
          ) : (
            leading ?? <View />
          )}
          <View style={styles.trailing}>{trailing}</View>
        </View>
      ) : null}
      <View style={styles.titleRow}>
        <View style={styles.flex}>
          <AppText variant="display" accessibilityRole="header">
            {title}
          </AppText>
          {subtitle ? <AppText tone="muted">{subtitle}</AppText> : null}
        </View>
        {actions}
      </View>
    </View>
  );
}

/** Sticky bottom action area; sits above the tab bar or the home indicator. */
export function BottomActionBar({ children, insetBottom }: { readonly children: ReactNode; readonly insetBottom: boolean }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.footer, { paddingBottom: spacing.md + (insetBottom ? insets.bottom : 0) }]}>
      <View style={styles.footerInner}>{children}</View>
    </View>
  );
}

interface ScreenProps extends Omit<AppHeaderProps, 'leading' | 'trailing'> {
  readonly children: ReactNode;
  readonly banner?: ReactNode;
  readonly leading?: ReactNode;
  readonly accessory?: ReactNode;
  readonly refreshing?: boolean;
  readonly onRefresh?: () => void;
  readonly footer?: ReactNode;
  /** 'tab' screens sit above the custom tab bar, which already handles the bottom inset. */
  readonly placement?: 'tab' | 'stack';
}

/**
 * Safe-area and keyboard aware scrollable screen. Content width is capped so
 * landscape stays readable; nothing depends on orientation-specific layout.
 */
export function Screen({
  title,
  subtitle,
  children,
  banner,
  leading,
  accessory,
  onBack,
  actions,
  refreshing = false,
  onRefresh,
  footer,
  placement = 'stack',
}: ScreenProps) {
  const insets = useSafeAreaInsets();
  const bottomPad = footer ? spacing.lg : spacing.xxl + (placement === 'stack' ? insets.bottom : 0);
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safe}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: bottomPad }]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          indicatorStyle="white"
          refreshControl={
            onRefresh ? (
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                colors={[colors.primary]}
                tintColor={colors.primaryAccent}
                progressBackgroundColor={colors.surface}
              />
            ) : undefined
          }>
          <View style={styles.inner}>
            <AppHeader title={title} subtitle={subtitle} leading={leading} trailing={accessory} onBack={onBack} actions={actions} />
            {banner}
            {children}
          </View>
        </ScrollView>
        {footer ? <BottomActionBar insetBottom={placement === 'stack'}>{footer}</BottomActionBar> : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  content: { flexGrow: 1, paddingHorizontal: spacing.lg },
  inner: { width: '100%', maxWidth: maxContentWidth, alignSelf: 'center', gap: spacing.xl },
  header: { gap: spacing.md, paddingTop: spacing.sm },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 36, gap: spacing.md },
  trailing: { flexShrink: 1, alignItems: 'flex-end' },
  back: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: touchTarget - 8 },
  titleRow: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.md },
  footer: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  footerInner: { width: '100%', maxWidth: maxContentWidth, alignSelf: 'center', flexDirection: 'row', gap: spacing.sm },
});

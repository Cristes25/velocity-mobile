import type { ReactNode } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, spacing } from '../theme';
import { AppText } from './app-text';

interface ScreenProps {
  readonly title: string;
  readonly subtitle?: string;
  readonly children: ReactNode;
  readonly banner?: ReactNode;
  readonly refreshing?: boolean;
  readonly onRefresh?: () => void;
}

/** Safe-area aware, scrollable screen; content width is capped so landscape stays readable. */
export function Screen({ title, subtitle, children, banner, refreshing = false, onRefresh }: ScreenProps) {
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safe}>
      {banner}
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          onRefresh ? (
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[colors.blue]} />
          ) : undefined
        }>
        <View style={styles.inner}>
          <View style={styles.header}>
            <AppText variant="display" accessibilityRole="header">
              {title}
            </AppText>
            {subtitle ? <AppText tone="muted">{subtitle}</AppText> : null}
          </View>
          {children}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { flexGrow: 1, paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl },
  inner: { width: '100%', maxWidth: 720, alignSelf: 'center', gap: spacing.lg },
  header: { paddingTop: spacing.lg, gap: spacing.xs },
});

import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText } from '@/ui/components/app-text';
import { Button } from '@/ui/components/button';
import { BlockingLoader } from '@/ui/components/states';
import { colors, spacing } from '@/ui/theme';

import type { BootstrapState } from './bootstrap-view-model';

interface BootstrapScreenProps {
  readonly state: Exclude<BootstrapState, { status: 'ready' }>;
  readonly onRetry: () => void;
}

export function BootstrapScreen({ state, onRetry }: BootstrapScreenProps) {
  if (state.status === 'loading') return <BlockingLoader message="Abriendo almacenamiento cifrado…" />;

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.content} accessibilityRole="alert">
        <AppText variant="title">No se pudo abrir el almacenamiento seguro</AppText>
        <AppText>{state.message}</AppText>
        <AppText variant="caption" tone="muted">
          Código: {state.code}
        </AppText>
        {state.retryable ? <Button label="Reintentar" onPress={onRetry} /> : null}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { flex: 1, justifyContent: 'center', gap: spacing.md, padding: spacing.xl, maxWidth: 560, alignSelf: 'center' },
});

import { StyleSheet, View } from 'react-native';

import { colors, INTER_FAMILY, spacing } from '../theme';
import { AppText } from './app-text';

export const TAGLINE = 'Cotizá mejor. Operá con inteligencia. Mové tu negocio.';

/**
 * Velocity mark: three skewed "speed streaks" of decreasing length — motion and
 * lanes of freight. Built from plain Views (no image or SVG assets).
 */
export function VelocityMark({ size = 28, color = colors.primary }: { readonly size?: number; readonly color?: string }) {
  const bar = size * 0.2;
  return (
    <View style={{ width: size, height: size, justifyContent: 'center', gap: bar * 0.45 }} accessible={false}>
      {[1, 0.72, 0.46].map((ratio, i) => (
        <View
          key={ratio}
          style={{
            width: size * ratio,
            height: bar,
            borderRadius: bar / 2,
            marginLeft: size * (1 - ratio) * 0.5 * i * 0.6,
            backgroundColor: color,
            opacity: 1 - i * 0.22,
            transform: [{ skewX: '-18deg' }],
          }}
        />
      ))}
    </View>
  );
}

/** Lowercase typographic wordmark next to the mark. */
export function Wordmark({ size = 22 }: { readonly size?: number }) {
  return (
    <View style={styles.row} accessible accessibilityRole="header" accessibilityLabel="Velocity">
      <VelocityMark size={size * 1.05} />
      <AppText style={[styles.word, { fontSize: size, lineHeight: size * 1.2 }]}>
        velocity
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  word: { fontFamily: INTER_FAMILY.bold, letterSpacing: -0.8, color: colors.text },
});

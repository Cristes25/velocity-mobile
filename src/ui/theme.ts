import { Platform, type TextStyle } from 'react-native';

/**
 * Velocity design tokens (CLAUDE.md §8). Light theme only for the MVP.
 * Measured WCAG contrast (computed, see docs/ARCHITECTURE.md):
 *   ink #172438 on white 15.60:1 · inkMuted #56637A 6.07:1 · tealText #16805F 4.90:1
 *   blueAction #1F72AE 5.15:1 (white on it 5.15:1).
 * Brand blue #237FC2 is 4.30:1 and brand teal #32B894 is 2.49:1: both are used
 * only for fills, icons or large figures, never for small text.
 */
export const colors = {
  navy: '#101D32',
  blue: '#237FC2',
  blueAction: '#1F72AE',
  teal: '#32B894',
  tealText: '#16805F',
  background: '#F5F7FA',
  surface: '#FFFFFF',
  ink: '#172438',
  inkMuted: '#56637A',
  border: '#E6EBF1',
  danger: '#B42318',
  dangerSurface: '#FEF3F2',
  warning: '#8A5A00',
  warningSurface: '#FFF7E6',
  offlineSurface: '#EEF2F7',
  onDark: '#FFFFFF',
} as const;

type Weight = 'regular' | 'medium' | 'semibold' | 'bold';

/** Inter files embedded via the expo-font config plugin; Android resolves them by file name. */
const INTER_ANDROID: Record<Weight, string> = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
};
const NUMERIC_WEIGHT: Record<Weight, TextStyle['fontWeight']> = {
  regular: '400',
  medium: '500',
  semibold: '600',
  bold: '700',
};

/** On Android the weight comes from the font file (avoids synthetic bold); elsewhere native fallback. */
function font(weight: Weight): TextStyle {
  return Platform.OS === 'android'
    ? { fontFamily: INTER_ANDROID[weight] }
    : { fontWeight: NUMERIC_WEIGHT[weight] };
}

export const typography = {
  display: { ...font('bold'), fontSize: 28, lineHeight: 34 },
  title: { ...font('semibold'), fontSize: 20, lineHeight: 26 },
  heading: { ...font('semibold'), fontSize: 16, lineHeight: 22 },
  body: { ...font('regular'), fontSize: 15, lineHeight: 22 },
  label: { ...font('medium'), fontSize: 13, lineHeight: 18 },
  caption: { ...font('regular'), fontSize: 12, lineHeight: 16 },
  figure: { ...font('semibold'), fontSize: 22, lineHeight: 28, fontVariant: ['tabular-nums'] },
} satisfies Record<string, TextStyle>;

export type TypographyVariant = keyof typeof typography;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

export const radii = { sm: 6, md: 10, lg: 14 } as const;

export const elevation = {
  card: Platform.select({
    android: { elevation: 1 },
    default: {
      shadowColor: '#101D32',
      shadowOpacity: 0.06,
      shadowRadius: 8,
      shadowOffset: { width: 0, height: 2 },
    },
  }),
};

/** Minimum touch target (Android 48dp). */
export const touchTarget = 48;

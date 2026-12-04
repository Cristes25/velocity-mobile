import { Platform, type TextStyle } from 'react-native';

/**
 * Velocity design tokens — "Night Ledger" dark identity (CLAUDE.md §8, Phase P1).
 *
 * WCAG 2.x contrast, computed (node script, 2026-12-03):
 *   text #F5F3FF      bg 17.46 · surface 15.87 · elevated 13.93
 *   textMuted #A39BB8 bg 7.24  · surface 6.58  · elevated 5.77
 *   accent #B9A3FF    bg 8.89  · surface 8.08  · elevated 7.09   → links / action text
 *   success #34D399 9.05 · warning #FBBF24 10.42 · danger #FB7185 6.47 (on surface)
 *   white on primaryAction #7C4DEB 5.10                           → button fill
 * Brand primary #8B5CF6 (4.11 on surface) and indigo #6366F1 (3.90) are used only
 * for fills, charts, icons and focus rings — never for small text.
 */
export const colors = {
  background: '#100D1C',
  surface: '#1C172B',
  elevated: '#29213B',
  primary: '#8B5CF6',
  primaryAction: '#7C4DEB',
  primaryAccent: '#B9A3FF',
  secondary: '#6366F1',
  text: '#F5F3FF',
  textMuted: '#A39BB8',
  success: '#34D399',
  warning: '#FBBF24',
  danger: '#FB7185',
  border: '#30263F',
  onPrimary: '#FFFFFF',
  // Translucent tints for chips, icon wells and the hero aura (derived from the palette).
  primarySoft: 'rgba(139, 92, 246, 0.16)',
  primaryGlow: 'rgba(139, 92, 246, 0.22)',
  secondarySoft: 'rgba(99, 102, 241, 0.16)',
  successSoft: 'rgba(52, 211, 153, 0.14)',
  warningSoft: 'rgba(251, 191, 36, 0.14)',
  dangerSoft: 'rgba(251, 113, 133, 0.14)',
  neutralSoft: 'rgba(163, 155, 184, 0.14)',
  scrim: 'rgba(16, 13, 28, 0.72)',
} as const;

/** Chart series: brand hues that stay distinguishable on the dark surface. */
export const chartPalette = [colors.primary, colors.success, colors.warning, colors.secondary] as const;

type Weight = 'regular' | 'medium' | 'semibold' | 'bold';

/** Inter is loaded at runtime (works in Expo Go); names match @expo-google-fonts/inter. */
export const INTER_FAMILY: Record<Weight, string> = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
};

function font(weight: Weight): TextStyle {
  return { fontFamily: INTER_FAMILY[weight] };
}

const tabular: TextStyle['fontVariant'] = ['tabular-nums'];

export const typography = {
  hero: { ...font('bold'), fontSize: 34, lineHeight: 40, letterSpacing: -1, fontVariant: tabular },
  display: { ...font('bold'), fontSize: 28, lineHeight: 34, letterSpacing: -0.6 },
  title: { ...font('semibold'), fontSize: 19, lineHeight: 24, letterSpacing: -0.3 },
  heading: { ...font('semibold'), fontSize: 16, lineHeight: 22, letterSpacing: -0.1 },
  body: { ...font('regular'), fontSize: 15, lineHeight: 22 },
  label: { ...font('medium'), fontSize: 13, lineHeight: 18 },
  caption: { ...font('regular'), fontSize: 12, lineHeight: 16 },
  micro: { ...font('semibold'), fontSize: 11, lineHeight: 14, letterSpacing: 0.2 },
  figure: { ...font('semibold'), fontSize: 24, lineHeight: 30, letterSpacing: -0.4, fontVariant: tabular },
  figureSmall: { ...font('semibold'), fontSize: 16, lineHeight: 22, fontVariant: tabular },
  mono: { fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }), fontSize: 12, lineHeight: 17 },
} satisfies Record<string, TextStyle>;

export type TypographyVariant = keyof typeof typography;

export const spacing = { xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

export const radii = { sm: 8, md: 12, lg: 18, xl: 24, pill: 999 } as const;

export const elevation = {
  card: Platform.select({
    android: { elevation: 2 },
    default: { shadowColor: '#000000', shadowOpacity: 0.35, shadowRadius: 18, shadowOffset: { width: 0, height: 8 } },
  }),
  glow: Platform.select({
    android: { elevation: 6 },
    default: { shadowColor: colors.primary, shadowOpacity: 0.35, shadowRadius: 24, shadowOffset: { width: 0, height: 10 } },
  }),
};

/** Minimum touch target (Android 48dp / iOS 44pt). */
export const touchTarget = 48;

/** Content width cap so landscape and tablets stay readable. */
export const maxContentWidth = 760;

/** Height of the custom tab bar content (without the bottom safe-area inset). */
export const tabBarHeight = 60;

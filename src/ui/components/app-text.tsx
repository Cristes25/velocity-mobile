import { StyleSheet, Text, type TextProps } from 'react-native';

import { colors, typography, type TypographyVariant } from '../theme';

interface AppTextProps extends TextProps {
  readonly variant?: TypographyVariant;
  readonly tone?: 'default' | 'muted' | 'danger' | 'positive' | 'onDark';
}

const TONE = {
  default: colors.ink,
  muted: colors.inkMuted,
  danger: colors.danger,
  positive: colors.tealText,
  onDark: colors.onDark,
} as const;

export function AppText({ variant = 'body', tone = 'default', style, ...rest }: AppTextProps) {
  return (
    <Text
      maxFontSizeMultiplier={1.6}
      {...rest}
      style={StyleSheet.compose([typography[variant], { color: TONE[tone] }], style)}
    />
  );
}

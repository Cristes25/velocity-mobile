import { StyleSheet, Text, type TextProps } from 'react-native';

import { colors, typography, type TypographyVariant } from '../theme';

export type TextTone = 'default' | 'muted' | 'accent' | 'positive' | 'warning' | 'danger' | 'onPrimary';

interface AppTextProps extends TextProps {
  readonly variant?: TypographyVariant;
  readonly tone?: TextTone;
}

const TONE: Record<TextTone, string> = {
  default: colors.text,
  muted: colors.textMuted,
  accent: colors.primaryAccent,
  positive: colors.success,
  warning: colors.warning,
  danger: colors.danger,
  onPrimary: colors.onPrimary,
};

export function AppText({ variant = 'body', tone = 'default', style, ...rest }: AppTextProps) {
  return (
    <Text
      maxFontSizeMultiplier={1.5}
      {...rest}
      style={StyleSheet.compose([typography[variant], { color: TONE[tone] }], style)}
    />
  );
}

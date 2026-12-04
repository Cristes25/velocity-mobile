import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, maxContentWidth, radii, spacing, touchTarget } from '../theme';
import { AppText } from './app-text';
import { Icon } from './icon';

interface BottomSheetProps {
  readonly visible: boolean;
  readonly title: string;
  readonly subtitle?: string;
  readonly onClose: () => void;
  readonly children: ReactNode;
  /** Fixed content below the scrollable body (e.g. confirm buttons). */
  readonly footer?: ReactNode;
  /** Let the body take most of the screen (searchable lists). */
  readonly tall?: boolean;
}

/**
 * Bottom sheet built on React Native's Modal (no extra dependency). Closes with
 * the scrim, the close button and the Android back button. Content is
 * rendered only while visible, so nothing inside keeps running after closing.
 */
export function BottomSheet({ visible, title, subtitle, onClose, children, footer, tall }: BottomSheetProps) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <Pressable style={styles.scrim} onPress={onClose} accessibilityRole="button" accessibilityLabel="Cerrar" />
        <View
          style={[styles.sheet, tall && styles.tall, { paddingBottom: Math.max(insets.bottom, spacing.lg) }]}
          accessibilityViewIsModal
          importantForAccessibility="yes">
          <View style={styles.grabber} />
          <View style={styles.header}>
            <View style={styles.flex}>
              <AppText variant="title" accessibilityRole="header">
                {title}
              </AppText>
              {subtitle ? (
                <AppText variant="caption" tone="muted">
                  {subtitle}
                </AppText>
              ) : null}
            </View>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Cerrar" hitSlop={8} style={styles.close}>
              <Icon name="close" size={16} color={colors.textMuted} />
            </Pressable>
          </View>
          <View style={[styles.body, tall && styles.flex]}>{children}</View>
          {footer ? <View style={styles.footer}>{footer}</View> : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export interface SheetOption {
  readonly key: string;
  readonly title: string;
  readonly subtitle?: string;
  readonly selected?: boolean;
  /** Short tag such as "Sugerida". */
  readonly tag?: string;
  /** Dimmed (still selectable): e.g. concepts typical of another mode. */
  readonly secondary?: boolean;
}

/** One selectable row inside a sheet; 48 pt minimum height. */
export function SheetOptionRow({ option, onPress }: { readonly option: SheetOption; readonly onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!option.selected }}
      accessibilityLabel={[option.title, option.subtitle, option.tag, option.selected ? 'seleccionado' : null].filter(Boolean).join(', ')}
      style={({ pressed }) => [styles.option, option.selected && styles.optionSelected, pressed && styles.optionPressed]}>
      <View style={styles.flex}>
        <AppText variant="body" tone={option.secondary && !option.selected ? 'muted' : 'default'}>
          {option.title}
        </AppText>
        {option.subtitle ? (
          <AppText variant="caption" tone="muted">
            {option.subtitle}
          </AppText>
        ) : null}
      </View>
      {option.tag ? (
        <View style={styles.tag}>
          <AppText variant="micro" tone="accent">
            {option.tag}
          </AppText>
        </View>
      ) : null}
      {option.selected ? <Icon name="check" size={18} color={colors.primaryAccent} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  flex: { flex: 1 },
  scrim: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: colors.scrim },
  sheet: {
    width: '100%',
    maxWidth: maxContentWidth,
    alignSelf: 'center',
    maxHeight: '88%',
    backgroundColor: colors.surface,
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: colors.border,
    paddingHorizontal: spacing.lg,
    gap: spacing.md,
  },
  tall: { height: '88%' },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.border, marginTop: spacing.sm },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  close: {
    width: 36,
    height: 36,
    borderRadius: radii.pill,
    backgroundColor: colors.elevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { gap: spacing.md, minHeight: 0, flexShrink: 1 },
  footer: { flexDirection: 'row', gap: spacing.sm },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: touchTarget,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
  },
  optionSelected: { backgroundColor: colors.primarySoft },
  optionPressed: { backgroundColor: colors.elevated },
  tag: { paddingHorizontal: spacing.sm, paddingVertical: 2, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.primary },
});

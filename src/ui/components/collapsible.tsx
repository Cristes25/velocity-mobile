import { type ReactNode, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { colors, radii, spacing, touchTarget } from '../theme';
import { AppText } from './app-text';
import { Icon } from './icon';

export type SectionState = 'complete' | 'attention' | 'neutral';

/**
 * Form section that can be collapsed to a one-line summary. Collapsing only
 * hides inputs: the values live in the ViewModel, so nothing is lost. The
 * open/closed state is view-only and survives rotation (component state).
 */
export function CollapsibleSection({
  title,
  summary,
  state = 'neutral',
  initiallyOpen = true,
  children,
}: {
  readonly title: string;
  /** Shown under the title (and announced) while collapsed. */
  readonly summary?: string;
  readonly state?: SectionState;
  readonly initiallyOpen?: boolean;
  readonly children: ReactNode;
}) {
  const [open, setOpen] = useState(initiallyOpen);
  const marker =
    state === 'complete' ? { color: colors.success, label: 'completa' } : state === 'attention' ? { color: colors.warning, label: 'requiere revisión' } : null;
  return (
    <View style={styles.section}>
      <Pressable
        onPress={() => setOpen((o) => !o)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${title}${marker ? `, ${marker.label}` : ''}${!open && summary ? `. ${summary}` : ''}`}
        accessibilityHint={open ? 'Contrae la sección' : 'Expande la sección'}
        style={styles.header}>
        <View style={[styles.rail, { backgroundColor: marker?.color ?? colors.border }]} />
        <View style={styles.flex}>
          <AppText variant="title">{title}</AppText>
          {!open && summary ? (
            <AppText variant="caption" tone="muted" numberOfLines={2}>
              {summary}
            </AppText>
          ) : null}
        </View>
        <View style={[styles.chevron, open && styles.chevronOpen]}>
          <Icon name="chevronRight" size={14} color={colors.textMuted} />
        </View>
      </Pressable>
      {open ? <View style={styles.body}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  section: { gap: spacing.md },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: touchTarget },
  rail: { width: 3, alignSelf: 'stretch', borderRadius: 2 },
  chevron: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '90deg' }] },
  chevronOpen: { transform: [{ rotate: '-90deg' }] },
  body: {
    gap: spacing.lg,
    padding: spacing.lg,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
});

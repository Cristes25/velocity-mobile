import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import {
  addDays,
  formatDateLong,
  formatDateShort,
  formatDateSpoken,
  isIsoDate,
  monthGrid,
  monthLabel,
  shiftMonth,
  WEEKDAY_INITIALS,
  WEEKDAY_NAMES,
} from '@/domain/dates';

import { colors, radii, spacing, touchTarget } from '../theme';
import { AppText } from './app-text';
import { Button } from './button';
import { Icon } from './icon';
import { BottomSheet } from './sheet';

/**
 * Calendar picker on DATE-ONLY strings (YYYY-MM-DD). Pure JS on top of
 * domain/dates.ts: no native date picker and no JS Date / UTC conversion, so
 * the selected day is exactly the stored day in any device time zone.
 */
interface CalendarSheetProps {
  readonly visible: boolean;
  readonly title: string;
  readonly value: string;
  /** Calendar date in Managua (highlighted). */
  readonly today: string;
  /** Earliest selectable date (inclusive). */
  readonly minDate?: string;
  /** Shortcuts such as "7 días" counted from `shortcutBase`. */
  readonly shortcuts?: readonly number[];
  readonly shortcutBase?: string;
  readonly onSelect: (iso: string) => void;
  readonly onClose: () => void;
}

function startMonth(value: string, today: string): { year: number; month: number } {
  const iso = isIsoDate(value) ? value : today;
  return { year: Number(iso.slice(0, 4)), month: Number(iso.slice(5, 7)) };
}

export function CalendarSheet(props: CalendarSheetProps) {
  // Mounted only while visible, so the month resets to the selected date each time it opens.
  return (
    <BottomSheet visible={props.visible} title={props.title} onClose={props.onClose}>
      {props.visible ? <CalendarBody {...props} /> : null}
    </BottomSheet>
  );
}

function CalendarBody({ value, today, minDate, shortcuts, shortcutBase, onSelect, onClose }: CalendarSheetProps) {
  const [view, setView] = useState(() => startMonth(value, today));
  const weeks = monthGrid(view.year, view.month);
  const disabled = (iso: string) => !!minDate && iso < minDate;
  const pick = (iso: string) => {
    if (disabled(iso)) return;
    onSelect(iso);
    onClose();
  };
  const go = (delta: number) => setView(shiftMonth(view.year, view.month, delta));

  return (
    <View style={styles.body}>
      {shortcuts && shortcutBase ? (
        <View style={styles.shortcuts} accessibilityLabel="Atajos de vigencia">
          {shortcuts.map((days) => {
            const iso = addDays(shortcutBase, days);
            const selected = iso === value;
            return (
              <Pressable
                key={days}
                onPress={() => pick(iso)}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                accessibilityLabel={`${days} días, hasta el ${formatDateSpoken(iso)}`}
                style={[styles.shortcut, selected && styles.shortcutSelected]}>
                <AppText variant="label">{days} días</AppText>
                <AppText variant="micro" tone="muted">
                  {formatDateShort(iso)}
                </AppText>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      <View style={styles.monthBar}>
        <Pressable onPress={() => go(-1)} accessibilityRole="button" accessibilityLabel="Mes anterior" style={styles.nav} hitSlop={6}>
          <Icon name="back" size={16} color={colors.text} />
        </Pressable>
        <AppText variant="heading" style={styles.monthTitle} accessibilityRole="header" accessibilityLiveRegion="polite">
          {capitalize(monthLabel(view.year, view.month))}
        </AppText>
        <Pressable onPress={() => go(1)} accessibilityRole="button" accessibilityLabel="Mes siguiente" style={styles.nav} hitSlop={6}>
          <Icon name="chevronRight" size={16} color={colors.text} />
        </Pressable>
      </View>

      <View style={styles.week} importantForAccessibility="no-hide-descendants">
        {WEEKDAY_INITIALS.map((d, i) => (
          <AppText key={WEEKDAY_NAMES[i]} variant="micro" tone="muted" style={styles.weekday}>
            {d}
          </AppText>
        ))}
      </View>
      {weeks.map((week) => (
        <View key={week[0]!.iso} style={styles.week}>
          {week.map((cell) => {
            const selected = cell.iso === value;
            const isToday = cell.iso === today;
            const off = disabled(cell.iso);
            return (
              <Pressable
                key={cell.iso}
                onPress={() => pick(cell.iso)}
                disabled={off}
                accessibilityRole="button"
                accessibilityState={{ selected, disabled: off }}
                accessibilityLabel={`${formatDateSpoken(cell.iso)}${isToday ? ', hoy' : ''}${off ? ', no disponible' : ''}`}
                style={styles.cellWrap}>
                <View style={[styles.cell, isToday && styles.today, selected && styles.selected]}>
                  <AppText
                    variant="label"
                    tone={selected ? 'onPrimary' : cell.inMonth && !off ? 'default' : 'muted'}
                    style={!cell.inMonth || off ? styles.faded : undefined}>
                    {cell.day}
                  </AppText>
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}

      <View style={styles.footer}>
        <Button label="Hoy" variant="ghost" compact icon="calendar" onPress={() => {
          if (disabled(today)) setView(startMonth(minDate!, today));
          else pick(today);
        }} />
        {value ? (
          <AppText variant="caption" tone="muted" style={styles.flex}>
            Seleccionada: {formatDateLong(value)}
          </AppText>
        ) : null}
      </View>
    </View>
  );
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Read-only field that opens a calendar; shows the date in readable Spanish. */
export function DateField({
  label,
  value,
  placeholder = 'Seleccionar fecha',
  error,
  hint,
  onPress,
}: {
  readonly label: string;
  readonly value: string;
  readonly placeholder?: string;
  readonly error?: string;
  readonly hint?: string;
  readonly onPress: () => void;
}) {
  const readable = value ? formatDateLong(value) : '';
  return (
    <View style={styles.field}>
      <AppText variant="label" tone="muted">
        {label}
      </AppText>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value && isIsoDate(value) ? formatDateSpoken(value) : readable || 'sin fecha'}`}
        accessibilityHint="Abre el calendario"
        style={({ pressed }) => [styles.input, error ? styles.inputError : null, pressed && styles.inputPressed]}>
        <Icon name="calendar" size={16} color={colors.primaryAccent} />
        <AppText variant="body" tone={readable ? 'default' : 'muted'} style={styles.flex} numberOfLines={1}>
          {readable || placeholder}
        </AppText>
      </Pressable>
      {error ? (
        <AppText variant="caption" tone="danger" accessibilityLiveRegion="polite">
          {error}
        </AppText>
      ) : hint ? (
        <AppText variant="caption" tone="muted">
          {hint}
        </AppText>
      ) : null}
    </View>
  );
}

const CELL = 40;

const styles = StyleSheet.create({
  flex: { flex: 1 },
  body: { gap: spacing.xs },
  shortcuts: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.sm },
  shortcut: {
    flex: 1,
    minHeight: touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  shortcutSelected: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  monthBar: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.xs },
  monthTitle: { flex: 1, textAlign: 'center' },
  nav: {
    width: 40,
    height: 40,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.elevated,
  },
  week: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center', paddingVertical: spacing.xs },
  cellWrap: { flex: 1, alignItems: 'center', minHeight: CELL + 4, justifyContent: 'center' },
  cell: { width: CELL, height: CELL, borderRadius: CELL / 2, alignItems: 'center', justifyContent: 'center' },
  today: { borderWidth: 1, borderColor: colors.primaryAccent },
  selected: { backgroundColor: colors.primaryAction, borderWidth: 0 },
  faded: { opacity: 0.45 },
  footer: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.sm },
  field: { gap: spacing.xs + 2 },
  input: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: touchTarget,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  inputError: { borderColor: colors.danger },
  inputPressed: { backgroundColor: colors.elevated },
});

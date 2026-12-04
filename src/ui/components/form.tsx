import { Pressable, ScrollView, StyleSheet, Switch, TextInput, type TextInputProps, View } from 'react-native';

import { colors, radii, spacing, touchTarget, typography } from '../theme';
import { AppText } from './app-text';
import { Icon } from './icon';

interface FormFieldProps extends Omit<TextInputProps, 'style'> {
  readonly label: string;
  readonly error?: string;
  readonly prefix?: string;
  readonly suffix?: string;
  readonly hint?: string;
}

export function FormField({ label, error, prefix, suffix, hint, multiline, ...input }: FormFieldProps) {
  return (
    <View style={styles.field}>
      <AppText variant="label" tone="muted">
        {label}
      </AppText>
      <View style={[styles.inputRow, multiline && styles.multiline, error ? styles.inputError : null]}>
        {prefix ? (
          <AppText variant="label" tone="muted">
            {prefix}
          </AppText>
        ) : null}
        <TextInput
          accessibilityLabel={label}
          accessibilityHint={error ?? hint}
          placeholderTextColor={colors.textMuted}
          selectionColor={colors.primary}
          keyboardAppearance="dark"
          style={[styles.input, multiline && styles.inputMultiline]}
          maxFontSizeMultiplier={1.5}
          multiline={multiline}
          {...input}
        />
        {suffix ? (
          <AppText variant="label" tone="muted">
            {suffix}
          </AppText>
        ) : null}
      </View>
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

/** Backwards-compatible name. */
export const TextField = FormField;

export function SearchField({
  value,
  onChangeText,
  placeholder,
}: {
  readonly value: string;
  readonly onChangeText: (v: string) => void;
  readonly placeholder: string;
}) {
  return (
    <View style={styles.search}>
      <Icon name="search" size={16} color={colors.textMuted} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        selectionColor={colors.primary}
        keyboardAppearance="dark"
        accessibilityLabel={placeholder}
        returnKeyType="search"
        autoCorrect={false}
        style={styles.searchInput}
        maxFontSizeMultiplier={1.5}
      />
      {value ? (
        <Pressable onPress={() => onChangeText('')} accessibilityRole="button" accessibilityLabel="Borrar búsqueda" hitSlop={10}>
          <Icon name="close" size={14} color={colors.textMuted} />
        </Pressable>
      ) : null}
    </View>
  );
}

interface SegmentedProps<T extends string> {
  readonly label?: string;
  readonly value: T;
  readonly options: readonly { readonly value: T; readonly label: string }[];
  readonly onChange: (value: T) => void;
  readonly disabled?: boolean;
}

export function SegmentedControl<T extends string>({ label, value, options, onChange, disabled }: SegmentedProps<T>) {
  return (
    <View style={styles.field}>
      {label ? (
        <AppText variant="label" tone="muted">
          {label}
        </AppText>
      ) : null}
      <View style={styles.segments} accessibilityRole="radiogroup" accessibilityLabel={label}>
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="radio"
              accessibilityState={{ selected, disabled }}
              accessibilityLabel={option.label}
              disabled={disabled}
              onPress={() => onChange(option.value)}
              style={[styles.segment, selected && styles.segmentSelected]}>
              <AppText variant="label" tone={selected ? 'default' : 'muted'} numberOfLines={1}>
                {option.label}
              </AppText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Horizontal, scrollable filter chips (single selection). */
export function FilterChips<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  readonly value: T;
  readonly options: readonly { readonly value: T; readonly label: string; readonly count?: number }[];
  readonly onChange: (value: T) => void;
  readonly label: string;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.chips}
      accessibilityRole="radiogroup"
      accessibilityLabel={label}>
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            accessibilityLabel={o.count === undefined ? o.label : `${o.label}, ${o.count}`}
            style={[styles.chip, selected && styles.chipSelected]}>
            <AppText variant="label" tone={selected ? 'default' : 'muted'}>
              {o.label}
            </AppText>
            {o.count !== undefined ? (
              <AppText variant="micro" tone={selected ? 'accent' : 'muted'}>
                {o.count}
              </AppText>
            ) : null}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** Field that opens a picker (bottom sheet). Shows the selected value or a placeholder. */
export function SelectField({
  label,
  value,
  placeholder = 'Seleccionar',
  error,
  hint,
  onPress,
  disabled,
}: {
  readonly label: string;
  readonly value: string;
  readonly placeholder?: string;
  readonly error?: string;
  readonly hint?: string;
  readonly onPress: () => void;
  readonly disabled?: boolean;
}) {
  return (
    <View style={styles.field}>
      <AppText variant="label" tone="muted">
        {label}
      </AppText>
      <Pressable
        onPress={onPress}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value || 'sin seleccionar'}`}
        accessibilityHint={error ?? hint ?? 'Abre las opciones'}
        accessibilityState={{ disabled: !!disabled }}
        style={({ pressed }) => [styles.inputRow, error ? styles.inputError : null, pressed && styles.selectPressed]}>
        <AppText variant="body" tone={value ? 'default' : 'muted'} style={styles.flex} numberOfLines={1}>
          {value || placeholder}
        </AppText>
        <Icon name="chevronRight" size={14} color={colors.textMuted} />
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

/** Labelled on/off switch with a description; the whole row is the touch target. */
export function ToggleRow({
  label,
  description,
  value,
  onChange,
}: {
  readonly label: string;
  readonly description?: string;
  readonly value: boolean;
  readonly onChange: (value: boolean) => void;
}) {
  return (
    <Pressable
      onPress={() => onChange(!value)}
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      accessibilityLabel={label}
      accessibilityHint={description}
      style={styles.toggle}>
      <View style={styles.flex}>
        <AppText variant="heading">{label}</AppText>
        {description ? (
          <AppText variant="caption" tone="muted">
            {description}
          </AppText>
        ) : null}
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ false: colors.border, true: colors.primaryAction }}
        thumbColor={colors.text}
        ios_backgroundColor={colors.border}
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  selectPressed: { backgroundColor: colors.elevated },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: touchTarget },
  field: { gap: spacing.xs + 2 },
  inputRow: {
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
  multiline: { alignItems: 'flex-start', paddingTop: spacing.xs },
  inputError: { borderColor: colors.danger },
  input: { ...typography.body, flex: 1, color: colors.text, paddingVertical: spacing.sm },
  inputMultiline: { minHeight: 84, textAlignVertical: 'top' },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 44,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  searchInput: { ...typography.body, flex: 1, color: colors.text, paddingVertical: spacing.sm },
  segments: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    padding: spacing.xs,
    borderRadius: radii.md,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  segment: {
    flexGrow: 1,
    minHeight: 40,
    minWidth: 64,
    paddingHorizontal: spacing.md,
    borderRadius: radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentSelected: { backgroundColor: colors.elevated, borderWidth: 1, borderColor: colors.primary },
  chips: { gap: spacing.sm, paddingRight: spacing.lg },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
    minHeight: 36,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipSelected: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
});

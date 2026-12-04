import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import type { ConceptOption } from '@/domain/charge-catalog';
import { BILLING_UNIT_RULES, type BillingUnit } from '@/domain/charges';
import { CHARGE_CATEGORIES, CHARGE_CATEGORY_LABEL, type ChargeCategory } from '@/domain/entities';
import { AppText } from '@/ui/components/app-text';
import { FilterChips, SearchField } from '@/ui/components/form';
import { BottomSheet, SheetOptionRow } from '@/ui/components/sheet';
import { spacing } from '@/ui/theme';

const CATEGORY_OPTIONS = CHARGE_CATEGORIES.map((c) => ({ value: c, label: CHARGE_CATEGORY_LABEL[c] }));

/**
 * Category → concept picker. The list comes from the ViewModel (catalog
 * ordered by relevance for the current mode/service); concepts typical of
 * other modes stay selectable for multimodal work, shown under their own
 * heading. The catalog has no prices.
 */
export function ConceptSheet({
  visible,
  initialCategory,
  selectedId,
  modeLabel,
  options,
  search,
  onSelect,
  onClose,
}: {
  readonly visible: boolean;
  readonly initialCategory: ChargeCategory;
  readonly selectedId: string | null;
  readonly modeLabel: string;
  readonly options: (category: ChargeCategory) => ConceptOption[];
  readonly search: (query: string) => ConceptOption[];
  readonly onSelect: (conceptId: string) => void;
  readonly onClose: () => void;
}) {
  return (
    <BottomSheet visible={visible} title="Concepto del cargo" subtitle={`Ordenado para ${modeLabel}. Sin tarifas: usted ingresa los montos.`} onClose={onClose} tall>
      {visible ? (
        <ConceptBody initialCategory={initialCategory} selectedId={selectedId} options={options} search={search} onSelect={onSelect} onClose={onClose} />
      ) : null}
    </BottomSheet>
  );
}

function ConceptBody({
  initialCategory,
  selectedId,
  options,
  search,
  onSelect,
  onClose,
}: {
  readonly initialCategory: ChargeCategory;
  readonly selectedId: string | null;
  readonly options: (category: ChargeCategory) => ConceptOption[];
  readonly search: (query: string) => ConceptOption[];
  readonly onSelect: (conceptId: string) => void;
  readonly onClose: () => void;
}) {
  const [category, setCategory] = useState<ChargeCategory>(initialCategory);
  const [query, setQuery] = useState('');
  const searching = query.trim().length > 0;
  const list = searching ? search(query) : options(category);
  const relevant = list.filter((o) => o.relevant);
  const others = list.filter((o) => !o.relevant);
  const choose = (id: string) => {
    onSelect(id);
    onClose();
  };
  const row = (o: ConceptOption) => (
    <SheetOptionRow
      key={o.concept.id}
      option={{
        key: o.concept.id,
        title: o.concept.label,
        subtitle: searching
          ? `${CHARGE_CATEGORY_LABEL[o.concept.category]} · ${BILLING_UNIT_RULES[o.suggestedUnit].label}`
          : BILLING_UNIT_RULES[o.suggestedUnit].label,
        selected: o.concept.id === selectedId,
        secondary: !o.relevant,
      }}
      onPress={() => choose(o.concept.id)}
    />
  );
  return (
    <View style={styles.body}>
      <SearchField value={query} onChangeText={setQuery} placeholder="Buscar concepto en todas las categorías" />
      {!searching ? <FilterChips label="Categoría" value={category} options={CATEGORY_OPTIONS} onChange={setCategory} /> : null}
      <ScrollView style={styles.list} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.listContent}>
        {list.length === 0 ? (
          <AppText tone="muted" style={styles.empty}>
            No hay conceptos con «{query.trim()}». Use «Otro — rubro personalizado» de la categoría correspondiente.
          </AppText>
        ) : null}
        {relevant.map(row)}
        {others.length > 0 ? (
          <AppText variant="label" tone="muted" style={styles.group}>
            Otras modalidades (operaciones multimodales)
          </AppText>
        ) : null}
        {others.map(row)}
      </ScrollView>
    </View>
  );
}

/** Billing-unit picker: the suggested unit first, then the concept's typical units, then all others. */
export function UnitSheet({
  visible,
  value,
  options,
  onSelect,
  onClose,
}: {
  readonly visible: boolean;
  readonly value: BillingUnit;
  readonly options: readonly { unit: BillingUnit; suggested: boolean }[];
  readonly onSelect: (unit: BillingUnit) => void;
  readonly onClose: () => void;
}) {
  return (
    <BottomSheet visible={visible} title="Unidad de cobro" subtitle="La sugerencia depende del concepto y del servicio; puede cambiarla." onClose={onClose}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.listContent}>
        {options.map((o) => (
          <SheetOptionRow
            key={o.unit}
            option={{
              key: o.unit,
              title: BILLING_UNIT_RULES[o.unit].label,
              subtitle: BILLING_UNIT_RULES[o.unit].decimals === 3 ? 'Admite hasta 3 decimales' : o.unit === 'fixed' ? 'Monto único, cantidad 1' : 'Cantidades enteras',
              tag: o.suggested ? 'Sugerida' : undefined,
              selected: o.unit === value,
            }}
            onPress={() => {
              onSelect(o.unit);
              onClose();
            }}
          />
        ))}
      </ScrollView>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1, gap: spacing.md },
  list: { flex: 1 },
  listContent: { gap: spacing.xxs, paddingBottom: spacing.lg },
  group: { marginTop: spacing.md, marginBottom: spacing.xs, paddingHorizontal: spacing.md },
  empty: { padding: spacing.md },
});

import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { BILLING_UNIT_RULES } from '@/domain/charges';
import { CHARGE_CATEGORY_LABEL } from '@/domain/entities';
import { CURRENCIES, type Currency } from '@/domain/money';
import type { ChargeDraft } from '@/domain/quote-rules';
import { AppText } from '@/ui/components/app-text';
import { FormField, SegmentedControl, SelectField } from '@/ui/components/form';
import { Icon } from '@/ui/components/icon';
import { colors, radii, spacing } from '@/ui/theme';

import type { ChargeLinePreview } from '../quote-builder-summary';

const CURRENCY_OPTIONS = CURRENCIES.map((c) => ({ value: c, label: c === 'USD' ? 'US$' : 'C$' }));

const symbol = (c: Currency) => (c === 'USD' ? 'US$' : 'C$');

type Patch = Partial<Pick<ChargeDraft, 'label' | 'cost' | 'sale' | 'quantity' | 'currency'>>;

/**
 * One charge line of the internal breakdown. Shows the result row
 * (quantity × unit price → sale, cost, profit, margin) computed by the
 * pricing engine; the card itself does no arithmetic.
 */
export function ChargeCard({
  charge,
  index,
  quoteCurrency,
  conceptTitle,
  preview,
  error,
  quantityHint,
  onOpenConcept,
  onOpenUnit,
  onChange,
  onRemove,
}: {
  readonly charge: ChargeDraft;
  readonly index: number;
  readonly quoteCurrency: Currency;
  /** Catalog concept name, or null for a free/legacy line. */
  readonly conceptTitle: string | null;
  readonly preview: ChargeLinePreview | undefined;
  readonly error?: string;
  readonly quantityHint: string | null;
  readonly onOpenConcept: () => void;
  readonly onOpenUnit: () => void;
  readonly onChange: (patch: Patch) => void;
  readonly onRemove: () => void;
}) {
  // Lines that are already complete open collapsed so long quotations stay scannable.
  const [open, setOpen] = useState(() => !preview?.complete || !!error);
  const currency = charge.currency ?? quoteCurrency;
  const unit = charge.unit ?? 'fixed';
  const fixed = unit === 'fixed';
  const title = charge.label.trim() || conceptTitle || 'Cargo sin descripción';
  const category = CHARGE_CATEGORY_LABEL[charge.category];
  const p = preview;

  return (
    <View style={[styles.card, error ? styles.cardError : null]}>
      <View style={styles.head}>
        <Pressable
          onPress={() => setOpen((o) => !o)}
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          accessibilityLabel={`Cargo ${index + 1}: ${title}, ${category}${p ? `, venta ${p.totalSale}, margen ${p.margin}` : ''}`}
          accessibilityHint={open ? 'Contrae el cargo' : 'Muestra el detalle del cargo'}
          style={styles.headMain}>
          <AppText variant="micro" tone="accent" numberOfLines={1}>
            {category}
          </AppText>
          <AppText variant="heading" numberOfLines={2}>
            {title}
          </AppText>
          {!open && p ? (
            <AppText variant="caption" tone="muted" numberOfLines={1}>
              {p.basis ? `${p.basis} · ` : ''}
              {p.totalSale} · margen {p.margin}
            </AppText>
          ) : null}
        </Pressable>
        <Pressable onPress={onRemove} accessibilityRole="button" accessibilityLabel={`Quitar cargo ${index + 1}, ${title}`} hitSlop={8} style={styles.remove}>
          <Icon name="trash" size={15} color={colors.danger} />
        </Pressable>
      </View>

      {open ? (
        <>
          <SelectField
            label="Concepto del catálogo"
            value={conceptTitle ? `${category} · ${conceptTitle}` : ''}
            placeholder="Elegir categoría y concepto"
            hint={conceptTitle ? undefined : 'Opcional: también puede escribir solo la descripción.'}
            onPress={onOpenConcept}
          />
          <FormField
            label="Descripción para el cliente"
            value={charge.label}
            onChangeText={(v) => onChange({ label: v })}
            placeholder={conceptTitle ?? 'p. ej. Flete marítimo Shanghái – Corinto'}
            maxLength={80}
          />
          <View style={styles.pair}>
            <View style={styles.half}>
              <SelectField label="Unidad de cobro" value={BILLING_UNIT_RULES[unit].label} onPress={onOpenUnit} />
            </View>
            {fixed ? null : (
              <View style={styles.half}>
                <FormField
                  label="Cantidad"
                  suffix={BILLING_UNIT_RULES[unit].short}
                  value={charge.quantity ?? ''}
                  onChangeText={(v) => onChange({ quantity: v })}
                  placeholder={quantityHint ?? '1'}
                  hint={quantityHint && !charge.quantity?.trim() ? `Según la carga: ${quantityHint}` : undefined}
                  keyboardType="decimal-pad"
                  maxLength={12}
                />
              </View>
            )}
          </View>
          <SegmentedControl
            label="Moneda del cargo"
            value={currency}
            options={CURRENCY_OPTIONS}
            onChange={(c) => onChange({ currency: c === quoteCurrency ? undefined : c })}
          />
          <View style={styles.pair}>
            <View style={styles.half}>
              <FormField
                label={fixed ? 'Costo interno' : 'Costo unitario'}
                prefix={symbol(currency)}
                value={charge.cost}
                onChangeText={(v) => onChange({ cost: v })}
                keyboardType="decimal-pad"
                placeholder="0.00"
                maxLength={16}
              />
            </View>
            <View style={styles.half}>
              <FormField
                label={fixed ? 'Precio de venta' : 'Venta unitaria'}
                prefix={symbol(currency)}
                value={charge.sale}
                onChangeText={(v) => onChange({ sale: v })}
                keyboardType="decimal-pad"
                placeholder="0.00"
                maxLength={16}
              />
            </View>
          </View>
          {error ? (
            <AppText variant="caption" tone="danger" accessibilityLiveRegion="polite">
              {error}
            </AppText>
          ) : null}
          {p ? <LineResult preview={p} /> : null}
        </>
      ) : null}
    </View>
  );
}

/** quantity × price, then the line's sale / cost / profit / margin in one compact ledger row. */
function LineResult({ preview: p }: { readonly preview: ChargeLinePreview }) {
  return (
    <View style={styles.result} accessible accessibilityLabel={`Venta ${p.totalSale}, costo ${p.totalCost}, utilidad ${p.profit}, margen ${p.margin}`}>
      <View style={styles.resultTop}>
        <AppText variant="caption" tone="muted" style={styles.flex} numberOfLines={1}>
          {p.basis ?? (p.complete ? 'Cargo fijo' : 'Ingrese la venta para calcular')}
        </AppText>
        <AppText variant="figureSmall">{p.totalSale}</AppText>
      </View>
      <View style={styles.resultRow}>
        <Metric label="Costo" value={p.totalCost} />
        <Metric label="Utilidad" value={p.profit} tone={p.isLoss ? 'danger' : 'positive'} />
        <Metric label="Margen" value={p.margin} tone={p.isLoss ? 'danger' : 'default'} />
      </View>
    </View>
  );
}

function Metric({ label, value, tone = 'default' }: { readonly label: string; readonly value: string; readonly tone?: 'default' | 'positive' | 'danger' }) {
  return (
    <View style={styles.metric}>
      <AppText variant="micro" tone="muted">
        {label}
      </AppText>
      <AppText variant="label" tone={tone} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: {
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardError: { borderColor: colors.danger },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  headMain: { flex: 1, gap: spacing.xxs, minHeight: 40 },
  remove: {
    width: 36,
    height: 36,
    borderRadius: radii.sm,
    backgroundColor: colors.dangerSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pair: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  half: { flexGrow: 1, flexBasis: 140 },
  result: {
    gap: spacing.sm,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  resultTop: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.md },
  resultRow: { flexDirection: 'row', gap: spacing.md },
  metric: { flex: 1, gap: spacing.xxs },
});

import { Pressable, StyleSheet, View } from 'react-native';

import {
  INCOTERMS,
  type Incoterm,
  OPERATION_TYPE_LABEL,
  type OperationType,
  type PaymentTerms,
  SERVICE_LINE_LABEL,
  SERVICE_LINES,
  type TransportMode,
} from '@/domain/entities';
import {
  CONTAINER_TYPE_LABEL,
  CONTAINER_TYPES,
  CUSTOMS_REGIME_LABEL,
  CUSTOMS_REGIMES,
  type CustomsRegime,
  LOCAL_EQUIPMENT_LABEL,
  LOCAL_EQUIPMENT_TYPES,
  PACKAGE_TYPE_LABEL,
  PACKAGE_TYPES,
  type PackageType,
  serviceTypeLabel,
  TRUCK_TYPE_LABEL,
  TRUCK_TYPES,
} from '@/domain/logistics';
import type { QuoteDraft, QuoteDraftErrors } from '@/domain/quote-rules';
import { freightFields, type ServiceForm, serviceTypesFor } from '@/domain/service-form';
import { AppText } from '@/ui/components/app-text';
import { Button } from '@/ui/components/button';
import { FilterChips, FormField, SegmentedControl, ToggleRow } from '@/ui/components/form';
import { Icon } from '@/ui/components/icon';
import { colors, radii, spacing } from '@/ui/theme';

import type { QuoteEditorViewModel } from '../quote-editor-view-model';

const MODE_OPTIONS = SERVICE_LINES.map((m) => ({ value: m, label: SERVICE_LINE_LABEL[m] }));
const OPERATION_OPTIONS: { value: OperationType | ''; label: string }[] = [
  { value: '', label: 'Sin definir' },
  ...(Object.keys(OPERATION_TYPE_LABEL) as OperationType[]).map((o) => ({ value: o, label: OPERATION_TYPE_LABEL[o] })),
];
const INCOTERM_OPTIONS: { value: Incoterm | ''; label: string }[] = [{ value: '', label: 'Ninguno' }, ...INCOTERMS.map((i) => ({ value: i, label: i }))];
const PAYMENT_OPTIONS: { value: PaymentTerms | ''; label: string }[] = [
  { value: '', label: 'Sin definir' },
  { value: 'prepaid', label: 'Prepaid' },
  { value: 'collect', label: 'Collect' },
];
const CONTAINER_OPTIONS = CONTAINER_TYPES.map((t) => ({ value: t, label: CONTAINER_TYPE_LABEL[t] }));
const PACKAGE_OPTIONS: { value: PackageType | ''; label: string }[] = [
  { value: '', label: 'Sin definir' },
  ...PACKAGE_TYPES.map((t) => ({ value: t, label: capitalize(PACKAGE_TYPE_LABEL[t]) })),
];
const TRUCK_OPTIONS = [{ value: '', label: 'Sin definir' }, ...TRUCK_TYPES.map((t) => ({ value: t as string, label: TRUCK_TYPE_LABEL[t] }))];
const LOCAL_OPTIONS = [{ value: '', label: 'Sin definir' }, ...LOCAL_EQUIPMENT_TYPES.map((t) => ({ value: t as string, label: LOCAL_EQUIPMENT_LABEL[t] }))];
const REGIME_OPTIONS: { value: CustomsRegime | ''; label: string }[] = [
  { value: '', label: 'Sin definir' },
  ...CUSTOMS_REGIMES.map((r) => ({ value: r, label: CUSTOMS_REGIME_LABEL[r] })),
];

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Legacy free-text specification (quotes created before the structured service). */
const LEGACY_KEYS = ['equipment', 'pieces', 'packageType', 'weightKg', 'volumeM3', 'dimensions', 'freeDays'] as const;

/**
 * Información logística: service line → service type → only the fields that
 * apply. Changing either one goes through the ViewModel, which asks before
 * clearing typed data that would no longer apply.
 */
export function LogisticsSection({
  vm,
  draft,
  form,
  errors,
}: {
  readonly vm: QuoteEditorViewModel;
  readonly draft: QuoteDraft;
  readonly form: ServiceForm;
  readonly errors: QuoteDraftErrors;
}) {
  const d = draft.details;
  const de = errors.detailErrors ?? {};
  const se = errors.serviceErrors ?? {};
  const fields = new Set(freightFields(draft.mode, form.serviceType));
  const types = serviceTypesFor(draft.mode);
  const customsOnly = draft.mode === 'customs';
  const showIncoterm = (!customsOnly && draft.mode !== 'local' && d.operationType !== 'local') || d.incoterm !== '';
  const legacy = !form.serviceType && LEGACY_KEYS.some((k) => d[k].trim() !== '');
  const isWeightOfCargo = (draft.mode === 'sea' && form.serviceType === 'fcl') || (draft.mode === 'land' && form.serviceType === 'ftl');

  return (
    <>
      <View style={styles.pair}>
        <View style={styles.half}>
          <FormField label="Origen" value={draft.origin} onChangeText={(v) => vm.setField('origin', v)} error={errors.origin} maxLength={80} />
        </View>
        <View style={styles.half}>
          <FormField label="Destino" value={draft.destination} onChangeText={(v) => vm.setField('destination', v)} error={errors.destination} maxLength={80} />
        </View>
      </View>

      <SegmentedControl label="Modalidad" value={draft.mode} options={MODE_OPTIONS} onChange={(m) => vm.setMode(m)} />
      {errors.mode ? <AppText tone="danger">{errors.mode}</AppText> : null}

      {types.length > 0 ? (
        <View style={styles.field}>
          <SegmentedControl
            label="Tipo de servicio"
            value={form.serviceType}
            options={types.map((t) => ({ value: t, label: serviceTypeLabel(draft.mode as TransportMode, t) }))}
            onChange={(t) => {
              if (t) vm.setServiceType(t);
            }}
          />
          {se.serviceType ? (
            <AppText variant="caption" tone="danger">
              {se.serviceType}
            </AppText>
          ) : !form.serviceType ? (
            <AppText variant="caption" tone="muted">
              Elija el tipo de servicio para ver las especificaciones que aplican.
            </AppText>
          ) : null}
        </View>
      ) : (
        <AppText variant="caption" tone="muted">
          Cotización solo de agenciamiento aduanal: no requiere modalidad de transporte.
        </AppText>
      )}

      {fields.has('containers') ? (
        <View style={styles.group}>
          <AppText variant="label" tone="muted">
            Contenedores
          </AppText>
          {form.containers.map((k, i) => (
            <View key={k.id} style={styles.row}>
              <View style={styles.rowHead}>
                <AppText variant="label" style={styles.flex}>
                  Contenedor {i + 1}
                </AppText>
                <RemoveButton label={`Quitar contenedor ${i + 1}`} onPress={() => vm.removeContainer(k.id)} />
              </View>
              <FilterChips label={`Tipo del contenedor ${i + 1}`} value={k.type} options={CONTAINER_OPTIONS} onChange={(type) => vm.updateContainer(k.id, { type })} />
              <View style={styles.pair}>
                <View style={styles.third}>
                  <FormField
                    label="Cantidad"
                    value={k.quantity}
                    onChangeText={(v) => vm.updateContainer(k.id, { quantity: v })}
                    error={se[`containers.${k.id}.quantity`]}
                    keyboardType="number-pad"
                    maxLength={5}
                  />
                </View>
                {k.type === 'OTHER' || k.note ? (
                  <View style={styles.half}>
                    <FormField
                      label="Descripción del equipo"
                      value={k.note}
                      onChangeText={(v) => vm.updateContainer(k.id, { note: v })}
                      error={se[`containers.${k.id}.note`]}
                      placeholder="p. ej. 45' HC"
                      maxLength={120}
                    />
                  </View>
                ) : null}
              </View>
            </View>
          ))}
          {se.containers ? <AppText variant="caption" tone="danger">{se.containers}</AppText> : null}
          <Button label="Agregar contenedor" icon="add" variant="secondary" compact onPress={() => vm.addContainer()} />
        </View>
      ) : null}

      {fields.has('equipment') ? (
        <View style={styles.group}>
          <AppText variant="label" tone="muted">
            {draft.mode === 'land' ? 'Equipo terrestre' : 'Equipo de distribución'}
          </AppText>
          <FilterChips
            label="Equipo"
            value={form.equipment}
            options={draft.mode === 'land' ? TRUCK_OPTIONS : LOCAL_OPTIONS}
            onChange={(v) => vm.setServiceField('equipment', v)}
          />
          {se.equipment ? <AppText variant="caption" tone="danger">{se.equipment}</AppText> : null}
          {form.equipment === 'other' || form.equipmentNote ? (
            <FormField label="Descripción del equipo" value={form.equipmentNote} onChangeText={(v) => vm.setServiceField('equipmentNote', v)} error={se.equipmentNote} maxLength={120} />
          ) : null}
        </View>
      ) : null}

      {fields.has('packageQuantity') ? (
        <View style={styles.group}>
          <FormField
            label="Cantidad de bultos"
            value={form.packageQuantity}
            onChangeText={(v) => vm.setServiceField('packageQuantity', v)}
            error={se.packageQuantity}
            keyboardType="number-pad"
            maxLength={7}
          />
          <AppText variant="label" tone="muted">
            Tipo de bulto
          </AppText>
          <FilterChips label="Tipo de bulto" value={form.packageType} options={PACKAGE_OPTIONS} onChange={(v) => vm.setServiceField('packageType', v)} />
          {se.packageType ? <AppText variant="caption" tone="danger">{se.packageType}</AppText> : null}
        </View>
      ) : null}

      <View style={styles.pair}>
        {fields.has('units') ? (
          <View style={styles.third}>
            <FormField label="Unidades" value={form.units} onChangeText={(v) => vm.setServiceField('units', v)} error={se.units} keyboardType="number-pad" maxLength={5} />
          </View>
        ) : null}
        {fields.has('pieces') ? (
          <View style={styles.third}>
            <FormField label="Piezas" value={form.pieces} onChangeText={(v) => vm.setServiceField('pieces', v)} error={se.pieces} keyboardType="number-pad" maxLength={7} />
          </View>
        ) : null}
        {fields.has('weightKg') ? (
          <View style={styles.third}>
            <FormField
              label={isWeightOfCargo ? 'Peso de la carga' : 'Peso bruto'}
              suffix="kg"
              value={form.weightKg}
              onChangeText={(v) => vm.setServiceField('weightKg', v)}
              error={se.weightKg}
              keyboardType="decimal-pad"
              maxLength={13}
            />
          </View>
        ) : null}
        {fields.has('volumeCbm') ? (
          <View style={styles.third}>
            <FormField label="Volumen" suffix="CBM" value={form.volumeCbm} onChangeText={(v) => vm.setServiceField('volumeCbm', v)} error={se.volumeCbm} keyboardType="decimal-pad" maxLength={13} />
          </View>
        ) : null}
        {fields.has('freeDays') ? (
          <View style={styles.third}>
            <FormField label="Días libres" value={form.freeDays} onChangeText={(v) => vm.setServiceField('freeDays', v)} error={se.freeDays} keyboardType="number-pad" maxLength={3} />
          </View>
        ) : null}
        {fields.has('distanceKm') ? (
          <View style={styles.third}>
            <FormField label="Distancia estimada" suffix="km" value={form.distanceKm} onChangeText={(v) => vm.setServiceField('distanceKm', v)} error={se.distanceKm} keyboardType="decimal-pad" maxLength={11} />
          </View>
        ) : null}
      </View>

      {fields.has('dimensions') ? (
        <View style={styles.group}>
          <AppText variant="label" tone="muted">
            Dimensiones por grupo de piezas (cm)
          </AppText>
          {form.dimensions.map((row, i) => (
            <View key={row.id} style={styles.dimRow}>
              {(['quantity', 'length', 'width', 'height'] as const).map((key) => (
                <View key={key} style={styles.dimCell}>
                  <FormField
                    label={key === 'quantity' ? 'Piezas' : key === 'length' ? 'Largo' : key === 'width' ? 'Ancho' : 'Alto'}
                    value={row[key]}
                    onChangeText={(v) => vm.updateDimension(row.id, { [key]: v })}
                    error={se[`dimensions.${row.id}.${key}`]}
                    keyboardType={key === 'quantity' ? 'number-pad' : 'decimal-pad'}
                    maxLength={9}
                    accessibilityLabel={`Grupo ${i + 1}, ${key === 'quantity' ? 'piezas' : key === 'length' ? 'largo en centímetros' : key === 'width' ? 'ancho en centímetros' : 'alto en centímetros'}`}
                  />
                </View>
              ))}
              <RemoveButton label={`Quitar grupo de dimensiones ${i + 1}`} onPress={() => vm.removeDimension(row.id)} />
            </View>
          ))}
          {se.dimensions ? <AppText variant="caption" tone="danger">{se.dimensions}</AppText> : null}
          <Button label="Agregar dimensiones" icon="add" variant="secondary" compact onPress={() => vm.addDimension()} />
        </View>
      ) : null}

      {fields.has('chargeableWm') || fields.has('volumetricFactor') || fields.has('chargeableWeightKg') ? (
        <View style={styles.pair}>
          {fields.has('chargeableWm') ? (
            <View style={styles.half}>
              <FormField
                label="W/M cobrable"
                value={form.chargeableWm}
                onChangeText={(v) => vm.setServiceField('chargeableWm', v)}
                error={se.chargeableWm}
                hint="Opcional. Vacío: el mayor entre CBM y toneladas (1 CBM = 1 000 kg)."
                keyboardType="decimal-pad"
                maxLength={13}
              />
            </View>
          ) : null}
          {fields.has('volumetricFactor') ? (
            <View style={styles.half}>
              <FormField
                label="Factor volumétrico"
                suffix="cm³/kg"
                value={form.volumetricFactor}
                onChangeText={(v) => vm.setServiceField('volumetricFactor', v)}
                error={se.volumetricFactor}
                hint="El que indique la aerolínea; la app no asume ninguno."
                keyboardType="number-pad"
                maxLength={6}
              />
            </View>
          ) : null}
          {fields.has('chargeableWeightKg') ? (
            <View style={styles.half}>
              <FormField
                label="Peso cobrable"
                suffix="kg"
                value={form.chargeableWeightKg}
                onChangeText={(v) => vm.setServiceField('chargeableWeightKg', v)}
                error={se.chargeableWeightKg}
                hint="Opcional si hay dimensiones y factor."
                keyboardType="decimal-pad"
                maxLength={13}
              />
            </View>
          ) : null}
        </View>
      ) : null}

      {fields.has('description') ? (
        <FormField
          label="Descripción de la carga"
          value={form.description}
          onChangeText={(v) => vm.setServiceField('description', v)}
          error={se.description}
          placeholder="p. ej. repuestos automotrices paletizados"
          maxLength={200}
        />
      ) : null}

      {customsOnly ? null : (
        <ToggleRow
          label="Incluir agenciamiento aduanal"
          description="Agrega el régimen y el detalle del trámite a esta cotización."
          value={form.includeCustoms}
          onChange={(v) => vm.setIncludeCustoms(v)}
        />
      )}
      {customsOnly || form.includeCustoms ? (
        <View style={styles.group}>
          <SegmentedControl label="Régimen aduanero" value={form.customsRegime} options={REGIME_OPTIONS} onChange={(r) => vm.setServiceField('customsRegime', r)} />
          {se.customsRegime ? <AppText variant="caption" tone="danger">{se.customsRegime}</AppText> : null}
          <FormField
            label="Detalle del trámite"
            value={form.customsDescription}
            onChangeText={(v) => vm.setServiceField('customsDescription', v)}
            error={se.customsDescription}
            placeholder="p. ej. póliza de importación definitiva"
            maxLength={200}
          />
        </View>
      ) : null}

      <View style={styles.divider} />

      <SegmentedControl label="Tipo de operación" value={d.operationType} options={OPERATION_OPTIONS} onChange={(o) => vm.setDetail('operationType', o)} />
      {showIncoterm ? (
        <View style={styles.field}>
          <AppText variant="label" tone="muted">
            Incoterm
          </AppText>
          <FilterChips label="Incoterm" value={d.incoterm} options={INCOTERM_OPTIONS} onChange={(i) => vm.setDetail('incoterm', i)} />
          {de.incoterm ? <AppText variant="caption" tone="danger">{de.incoterm}</AppText> : null}
        </View>
      ) : null}
      <SegmentedControl label="Condición de pago" value={d.paymentTerms} options={PAYMENT_OPTIONS} onChange={(p) => vm.setDetail('paymentTerms', p)} />
      <View style={styles.pair}>
        <View style={styles.half}>
          <FormField label="Mercancía" value={d.commodity} onChangeText={(v) => vm.setDetail('commodity', v)} maxLength={120} />
        </View>
        <View style={styles.half}>
          <FormField label="Tránsito estimado" value={d.transitTime} onChangeText={(v) => vm.setDetail('transitTime', v)} placeholder="p. ej. 3 a 5 días" maxLength={80} />
        </View>
      </View>

      {legacy ? <LegacySpecs vm={vm} draft={draft} errors={errors} /> : null}
    </>
  );
}

/** Free-text specification kept from earlier versions; shown only while it has data and no service type is chosen. */
function LegacySpecs({ vm, draft, errors }: { readonly vm: QuoteEditorViewModel; readonly draft: QuoteDraft; readonly errors: QuoteDraftErrors }) {
  const d = draft.details;
  const de = errors.detailErrors ?? {};
  return (
    <View style={styles.legacy}>
      <AppText variant="label">Especificación registrada en una versión anterior</AppText>
      <AppText variant="caption" tone="muted">
        Se conserva tal como se guardó. Al elegir un tipo de servicio puede registrar la especificación estructurada.
      </AppText>
      <View style={styles.pair}>
        {d.equipment ? (
          <View style={styles.half}>
            <FormField label="Equipo" value={d.equipment} onChangeText={(v) => vm.setDetail('equipment', v)} maxLength={80} />
          </View>
        ) : null}
        {d.pieces ? (
          <View style={styles.half}>
            <FormField label="Piezas" value={d.pieces} onChangeText={(v) => vm.setDetail('pieces', v)} error={de.pieces} keyboardType="number-pad" maxLength={7} />
          </View>
        ) : null}
        {d.packageType ? (
          <View style={styles.half}>
            <FormField label="Tipo de pieza" value={d.packageType} onChangeText={(v) => vm.setDetail('packageType', v)} maxLength={80} />
          </View>
        ) : null}
        {d.weightKg ? (
          <View style={styles.half}>
            <FormField label="Peso bruto" suffix="kg" value={d.weightKg} onChangeText={(v) => vm.setDetail('weightKg', v)} error={de.weightKg} keyboardType="decimal-pad" maxLength={11} />
          </View>
        ) : null}
        {d.volumeM3 ? (
          <View style={styles.half}>
            <FormField label="Volumen" suffix="m³" value={d.volumeM3} onChangeText={(v) => vm.setDetail('volumeM3', v)} error={de.volumeM3} keyboardType="decimal-pad" maxLength={11} />
          </View>
        ) : null}
        {d.dimensions ? (
          <View style={styles.half}>
            <FormField label="Dimensiones" value={d.dimensions} onChangeText={(v) => vm.setDetail('dimensions', v)} maxLength={120} />
          </View>
        ) : null}
        {d.freeDays ? (
          <View style={styles.half}>
            <FormField label="Días libres" value={d.freeDays} onChangeText={(v) => vm.setDetail('freeDays', v)} error={de.freeDays} keyboardType="number-pad" maxLength={3} />
          </View>
        ) : null}
      </View>
    </View>
  );
}

function RemoveButton({ label, onPress }: { readonly label: string; readonly onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={8} style={styles.remove}>
      <Icon name="trash" size={14} color={colors.danger} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  field: { gap: spacing.xs + 2 },
  group: { gap: spacing.md },
  pair: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  half: { flexGrow: 1, flexBasis: 150 },
  third: { flexGrow: 1, flexBasis: 100 },
  row: { gap: spacing.sm, padding: spacing.md, borderRadius: radii.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background },
  rowHead: { flexDirection: 'row', alignItems: 'center' },
  dimRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', gap: spacing.sm },
  dimCell: { flexGrow: 1, flexBasis: 64 },
  remove: {
    width: 36,
    height: 36,
    borderRadius: radii.sm,
    backgroundColor: colors.dangerSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
  legacy: { gap: spacing.sm, padding: spacing.md, borderRadius: radii.md, backgroundColor: colors.warningSoft },
});

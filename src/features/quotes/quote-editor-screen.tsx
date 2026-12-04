import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useServices } from '@/app-shell/services';
import { useViewModel } from '@/core/use-view-model';
import { conceptById } from '@/domain/charge-catalog';
import { formatDateLong, isIsoDate, VALIDITY_SHORTCUT_DAYS } from '@/domain/dates';
import { CHARGE_CATEGORIES, CHARGE_CATEGORY_LABEL, type ChargeCategory, SERVICE_LINE_LABEL } from '@/domain/entities';
import { serviceTypeLabel } from '@/domain/logistics';
import { CURRENCIES } from '@/domain/money';
import { AppText } from '@/ui/components/app-text';
import { Button } from '@/ui/components/button';
import { CalendarSheet, DateField } from '@/ui/components/calendar';
import { CollapsibleSection } from '@/ui/components/collapsible';
import { FormField, SegmentedControl } from '@/ui/components/form';
import { StatusChip } from '@/ui/components/layout';
import { FinancialHeroCard } from '@/ui/components/metrics';
import { Screen } from '@/ui/components/screen';
import { BottomSheet } from '@/ui/components/sheet';
import { BlockingLoader, ErrorState } from '@/ui/components/states';
import { colors, radii, spacing } from '@/ui/theme';

import { ConceptSheet, UnitSheet } from './builder/catalog-sheets';
import { ChargeCard } from './builder/charge-card';
import { LogisticsSection } from './builder/logistics-section';
import { QuoteEditorViewModel } from './quote-editor-view-model';
import { VALIDITY_TONE } from './quote-list-view-model';

const CURRENCY_OPTIONS = CURRENCIES.map((c) => ({ value: c, label: c === 'USD' ? 'USD · US$' : 'NIO · C$' }));

/** Which picker is open. View-only state: the values it edits live in the ViewModel. */
type Picker =
  | { kind: 'issueDate' }
  | { kind: 'validUntil' }
  | { kind: 'rateDate' }
  | { kind: 'concept'; chargeId: string | null; category: ChargeCategory }
  | { kind: 'unit'; chargeId: string }
  | null;

export function QuoteEditorScreen({ quoteId }: { readonly quoteId: string | null }) {
  const services = useServices();
  const [state, vm] = useViewModel(
    () => new QuoteEditorViewModel(quoteId, services.quotes, services.drafts, services.onAppBackground, services.newId),
  );
  const [picker, setPicker] = useState<Picker>(null);

  useEffect(() => {
    if (state.status === 'saved') router.replace(`/quote/${state.quoteId}`);
  }, [state]);

  const title = quoteId ? 'Editar cotización' : 'Nueva cotización';
  if (state.status === 'loading' || state.status === 'saved') return <BlockingLoader message="Abriendo cotización…" />;
  if (state.status === 'error') {
    return (
      <Screen title={title} onBack={() => router.back()}>
        <ErrorState title="No disponible" message={state.message} />
      </Screen>
    );
  }

  const { draft, form, errors, summary } = state;
  const d = draft.details;
  const de = errors.detailErrors ?? {};
  const ledger = summary.ledger;
  const close = () => setPicker(null);
  const modeLabel = form.serviceType && draft.mode !== 'customs'
    ? `${SERVICE_LINE_LABEL[draft.mode]} · ${serviceTypeLabel(draft.mode, form.serviceType)}`
    : SERVICE_LINE_LABEL[draft.mode];
  const rate = draft.rateForm ?? { rate: '', date: '', source: '' };
  const re = errors.rateErrors ?? {};
  const showRate = summary.usesTwoCurrencies || !!rate.rate || !!rate.date || !!rate.source;
  const storedRate = !draft.rateForm?.rate && draft.exchangeRate ? draft.exchangeRate : null;

  const commercialSummary = [draft.customerName || 'Sin cliente', d.validUntil ? `vigente hasta ${formatDateLong(d.validUntil)}` : 'sin vigencia'].join(', ');
  const logisticsSummary = [`${draft.origin || '—'} → ${draft.destination || '—'}`, modeLabel].join(' · ');
  const chargesSummary = draft.charges.length === 0 ? 'Sin cargos' : `${draft.charges.length} ${draft.charges.length === 1 ? 'cargo' : 'cargos'} · venta ${ledger.salePrice}`;
  const commercialAttention = !!(errors.customerName || de.issueDate || de.validUntil || errors.currency);
  const logisticsAttention = !!(errors.origin || errors.destination || errors.mode || errors.service || de.incoterm);
  const chargesAttention = !!errors.charges || Object.keys(errors.chargeErrors ?? {}).length > 0;

  return (
    <Screen
      title={title}
      subtitle={state.reference ? `${state.reference} · borrador` : 'La referencia se asigna al guardar'}
      onBack={() => router.back()}
      footer={
        <>
          <View style={styles.footerSummary} accessible accessibilityLabel={`Venta ${ledger.salePrice}, margen ${ledger.margin}`}>
            <AppText variant="caption" tone="muted">
              {state.draftSavedAt ? 'Borrador cifrado guardado' : 'Venta y margen'}
            </AppText>
            <AppText variant="figureSmall" numberOfLines={1} adjustsFontSizeToFit>
              {ledger.salePrice}
            </AppText>
            <AppText variant="micro" tone={ledger.isLoss ? 'danger' : 'positive'}>
              Margen {ledger.margin}
            </AppText>
          </View>
          <Button label="Guardar" icon="check" onPress={() => void vm.save()} loading={state.saving} />
        </>
      }>
      {state.restoredDraft || state.upgradedNotice ? (
        <View style={styles.notice} accessibilityRole="alert">
          <AppText variant="label" style={styles.flex}>
            {state.upgradedNotice
              ? 'Cotización de una versión anterior: el precio de venta total se asignó al primer cargo. Revise el desglose.'
              : 'Se recuperó un borrador sin guardar de este dispositivo.'}
          </AppText>
          {state.restoredDraft ? <Button label="Descartar borrador" variant="ghost" compact onPress={() => void vm.discardDraft()} /> : null}
        </View>
      ) : null}
      {state.message ? (
        <View style={styles.error} accessibilityRole="alert">
          <AppText tone="danger" style={styles.flex}>
            {state.message}
          </AppText>
          <Button label="Entendido" variant="ghost" compact onPress={() => vm.dismissMessage()} />
        </View>
      ) : null}

      <CollapsibleSection
        title="Información comercial"
        summary={commercialSummary}
        state={commercialAttention ? 'attention' : draft.customerName && d.validUntil ? 'complete' : 'neutral'}>
        <FormField
          label="Cliente o razón social"
          value={draft.customerName}
          onChangeText={(v) => vm.setField('customerName', v)}
          error={errors.customerName}
          autoCapitalize="words"
          maxLength={80}
        />
        <View style={styles.pair}>
          <View style={styles.half}>
            <FormField label="Persona de contacto" value={d.contactName} onChangeText={(v) => vm.setDetail('contactName', v)} maxLength={80} />
          </View>
          <View style={styles.half}>
            <FormField label="Ejecutivo comercial" value={d.salesExecutive} onChangeText={(v) => vm.setDetail('salesExecutive', v)} maxLength={80} />
          </View>
        </View>
        <FormField label="Referencia" value={state.reference ?? 'Se asigna al guardar'} editable={false} hint="Generada por el sistema; no se edita." />
        <View style={styles.pair}>
          <View style={styles.half}>
            <DateField
              label="Fecha de emisión"
              value={isIsoDate(d.issueDate) ? d.issueDate : ''}
              error={de.issueDate}
              hint={d.issueDate && !isIsoDate(d.issueDate) ? `Valor anterior: ${d.issueDate}` : undefined}
              onPress={() => setPicker({ kind: 'issueDate' })}
            />
          </View>
          <View style={styles.half}>
            <DateField
              label="Vigencia hasta"
              value={isIsoDate(d.validUntil) ? d.validUntil : ''}
              placeholder="Elegir vigencia"
              error={de.validUntil}
              hint={d.validUntil && !isIsoDate(d.validUntil) ? `Valor anterior: ${d.validUntil}` : 'Válida hasta el final de ese día (hora de Managua).'}
              onPress={() => setPicker({ kind: 'validUntil' })}
            />
          </View>
        </View>
        {summary.validity ? (
          <View style={styles.validity}>
            <StatusChip label={summary.validity.label} tone={VALIDITY_TONE[summary.validity.kind]} />
            <AppText variant="caption" tone="muted" style={styles.flex}>
              {summary.validity.detail}
            </AppText>
            <Button label="Quitar" variant="ghost" compact onPress={() => vm.clearValidUntil()} />
          </View>
        ) : null}
        <SegmentedControl label="Moneda de la cotización" value={draft.currency} options={CURRENCY_OPTIONS} onChange={(c) => vm.setCurrency(c)} />
        {errors.currency ? <AppText tone="danger">{errors.currency}</AppText> : null}
      </CollapsibleSection>

      <CollapsibleSection
        title="Información logística"
        summary={logisticsSummary}
        state={logisticsAttention ? 'attention' : draft.origin && draft.destination && (form.serviceType || draft.mode === 'customs') ? 'complete' : 'neutral'}>
        <LogisticsSection vm={vm} draft={draft} form={form} errors={errors} />
      </CollapsibleSection>

      <CollapsibleSection
        title="Desglose económico"
        summary={chargesSummary}
        state={chargesAttention ? 'attention' : draft.charges.length > 0 && !ledger.incomplete ? 'complete' : 'neutral'}>
        <AppText variant="caption" tone="muted">
          El costo es interno. Al cliente solo se le muestra el precio de venta de cada cargo.
        </AppText>
        {errors.charges ? <AppText tone="danger">{errors.charges}</AppText> : null}
        {CHARGE_CATEGORIES.filter((c) => draft.charges.some((x) => x.category === c)).map((category) => (
          <View key={category} style={styles.group}>
            <AppText variant="label" tone="muted" accessibilityRole="header">
              {CHARGE_CATEGORY_LABEL[category]}
            </AppText>
            {draft.charges
              .filter((c) => c.category === category)
              .map((charge) => {
                const concept = conceptById(charge.conceptId);
                return (
                  <ChargeCard
                    key={charge.id}
                    charge={charge}
                    index={draft.charges.indexOf(charge)}
                    quoteCurrency={draft.currency}
                    conceptTitle={concept ? concept.label : null}
                    preview={summary.lines[charge.id]}
                    error={errors.chargeErrors?.[charge.id]}
                    quantityHint={charge.unit ? vm.suggestedQuantity(charge.unit) : null}
                    onOpenConcept={() => setPicker({ kind: 'concept', chargeId: charge.id, category: charge.category })}
                    onOpenUnit={() => setPicker({ kind: 'unit', chargeId: charge.id })}
                    onChange={(patch) => vm.setCharge(charge.id, patch)}
                    onRemove={() => vm.removeCharge(charge.id)}
                  />
                );
              })}
          </View>
        ))}
        {draft.charges.length === 0 ? (
          <View style={styles.empty}>
            <AppText variant="heading">Agregue el primer cargo</AppText>
            <AppText variant="caption" tone="muted">
              Elija un concepto del catálogo estándar (flete, origen, destino, aduana…) o cree un rubro personalizado. El catálogo no
              incluye tarifas.
            </AppText>
          </View>
        ) : null}
        <Button
          label="Agregar cargo del catálogo"
          icon="add"
          variant="secondary"
          onPress={() => setPicker({ kind: 'concept', chargeId: null, category: draft.mode === 'customs' ? 'customs' : 'freight' })}
        />
      </CollapsibleSection>

      <View style={styles.section}>
        <AppText variant="title" accessibilityRole="header">
          Resumen financiero
        </AppText>
        <FinancialHeroCard
          caption={ledger.incomplete ? `Uso interno · ${draft.currency} · cálculo parcial` : `Uso interno · ${draft.currency}`}
          headline={ledger.salePrice}
          lines={[
            { label: 'Costo total', value: ledger.totalCost },
            { label: 'Utilidad', value: ledger.profit, tone: ledger.isLoss ? 'danger' : 'positive' },
            { label: 'Margen', value: ledger.margin, tone: ledger.isLoss ? 'danger' : 'default' },
            { label: 'Markup', value: ledger.markup },
          ]}
          note="Margen = utilidad / venta. Markup = utilidad / costo. No aparece en el PDF."
        />
        {summary.usesTwoCurrencies ? (
          <View style={styles.panel}>
            <AppText variant="label">Totales por moneda (sin convertir)</AppText>
            {summary.byCurrency.map((c) => (
              <View key={c.currency} style={styles.currencyRow} accessible accessibilityLabel={`${c.currency}: venta ${c.salePrice}, costo ${c.totalCost}, utilidad ${c.profit}, margen ${c.margin}`}>
                <AppText variant="label" tone="accent" style={styles.currencyCode}>
                  {c.currency}
                </AppText>
                <View style={styles.flex}>
                  <AppText variant="figureSmall">{c.salePrice}</AppText>
                  <AppText variant="caption" tone="muted">
                    Costo {c.totalCost} · utilidad {c.profit} · margen {c.margin}
                  </AppText>
                </View>
              </View>
            ))}
            {summary.needsRate ? (
              <AppText variant="caption" tone="warning">
                Hay cargos en otra moneda: registre la tasa USD/NIO para obtener un total único. Sin tasa no se suman monedas distintas.
              </AppText>
            ) : null}
          </View>
        ) : null}
        {showRate ? (
          <View style={styles.panel}>
            <AppText variant="label">Tasa de cambio USD/NIO</AppText>
            {storedRate ? (
              <AppText variant="caption" tone="muted">
                Tasa registrada: 1 {storedRate.from} = {(storedRate.rateMicros / 1_000_000).toFixed(6)} {storedRate.to} ({storedRate.source}, {formatDateLong(storedRate.effectiveDate)}). Si
                ingresa otra, la reemplaza.
              </AppText>
            ) : null}
            <View style={styles.pair}>
              <View style={styles.half}>
                <FormField
                  label="Córdobas por 1 US$"
                  prefix="C$"
                  value={rate.rate}
                  onChangeText={(v) => vm.setRate('rate', v)}
                  error={re.rate}
                  keyboardType="decimal-pad"
                  placeholder="0.000000"
                  maxLength={11}
                />
              </View>
              <View style={styles.half}>
                <DateField label="Fecha de la tasa" value={isIsoDate(rate.date) ? rate.date : ''} error={re.date} onPress={() => setPicker({ kind: 'rateDate' })} />
              </View>
            </View>
            <FormField
              label="Fuente"
              value={rate.source}
              onChangeText={(v) => vm.setRate('source', v)}
              error={re.source}
              hint="Indique de dónde tomó la tasa. La app no consulta ni sugiere tasas oficiales."
              maxLength={80}
            />
            {errors.exchangeRate ? <AppText variant="caption" tone="danger">{errors.exchangeRate}</AppText> : null}
          </View>
        ) : null}
        {summary.issueBlockers.length > 0 ? (
          <View style={styles.panel} accessibilityLabel="Pendientes antes de enviar">
            <AppText variant="label">Pendiente antes de enviar al cliente</AppText>
            {summary.issueBlockers.map((m) => (
              <AppText key={m} variant="caption" tone="muted">
                • {m}
              </AppText>
            ))}
          </View>
        ) : null}
      </View>

      <CollapsibleSection title="Observaciones y condiciones" summary={d.terms ? 'Con condiciones para el cliente' : 'Sin condiciones'} initiallyOpen={!!(d.terms || draft.notes)}>
        <FormField
          label="Condiciones comerciales"
          hint="Se imprimen en la cotización para el cliente."
          value={d.terms}
          onChangeText={(v) => vm.setDetail('terms', v)}
          multiline
          maxLength={500}
        />
        <FormField
          label="Notas internas"
          hint="Solo para su equipo; nunca se exportan."
          value={draft.notes}
          onChangeText={(v) => vm.setField('notes', v)}
          multiline
          maxLength={500}
        />
      </CollapsibleSection>

      {/* ---------- pickers (rendered only while open) ---------- */}
      <CalendarSheet
        visible={picker?.kind === 'issueDate'}
        title="Fecha de emisión"
        value={isIsoDate(d.issueDate) ? d.issueDate : ''}
        today={state.today}
        onSelect={(iso) => vm.setIssueDate(iso)}
        onClose={close}
      />
      <CalendarSheet
        visible={picker?.kind === 'validUntil'}
        title="Vigencia de la cotización"
        value={isIsoDate(d.validUntil) ? d.validUntil : ''}
        today={state.today}
        minDate={isIsoDate(d.issueDate) ? d.issueDate : undefined}
        shortcuts={VALIDITY_SHORTCUT_DAYS}
        shortcutBase={isIsoDate(d.issueDate) ? d.issueDate : state.today}
        onSelect={(iso) => vm.setValidUntil(iso)}
        onClose={close}
      />
      <CalendarSheet
        visible={picker?.kind === 'rateDate'}
        title="Fecha de la tasa de cambio"
        value={isIsoDate(rate.date) ? rate.date : ''}
        today={state.today}
        onSelect={(iso) => vm.setRate('date', iso)}
        onClose={close}
      />
      <ConceptSheet
        visible={picker?.kind === 'concept'}
        initialCategory={picker?.kind === 'concept' ? picker.category : 'freight'}
        selectedId={picker?.kind === 'concept' && picker.chargeId ? (draft.charges.find((c) => c.id === picker.chargeId)?.conceptId ?? null) : null}
        modeLabel={modeLabel}
        options={(category) => vm.conceptOptions(category)}
        search={(q) => vm.searchConcepts(q)}
        onSelect={(conceptId) => {
          if (picker?.kind !== 'concept') return;
          if (picker.chargeId) vm.setChargeConcept(picker.chargeId, conceptId);
          else vm.addCharge(conceptById(conceptId)?.category ?? picker.category, conceptId);
        }}
        onClose={close}
      />
      <UnitSheet
        visible={picker?.kind === 'unit'}
        value={(picker?.kind === 'unit' ? draft.charges.find((c) => c.id === picker.chargeId)?.unit : undefined) ?? 'fixed'}
        options={picker?.kind === 'unit' ? vm.unitOptionsFor(picker.chargeId) : []}
        onSelect={(unit) => {
          if (picker?.kind === 'unit') vm.setChargeUnit(picker.chargeId, unit);
        }}
        onClose={close}
      />
      <BottomSheet
        visible={state.pending !== null}
        title="¿Cambiar el servicio?"
        subtitle="Estos datos no aplican al nuevo servicio y se borrarán:"
        onClose={() => vm.cancelPendingChange()}
        footer={
          <>
            <Button label="Mantener actual" variant="secondary" grow onPress={() => vm.cancelPendingChange()} />
            <Button label="Cambiar y borrar" variant="danger" grow onPress={() => vm.confirmPendingChange()} />
          </>
        }>
        <View style={styles.pendingList}>
          {state.pending?.labels.map((l) => (
            <AppText key={l}>• {l}</AppText>
          ))}
          <AppText variant="caption" tone="muted">
            Los cargos y sus precios no se modifican.
          </AppText>
        </View>
      </BottomSheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  section: { gap: spacing.md },
  group: { gap: spacing.sm },
  pair: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  half: { flexGrow: 1, flexBasis: 150 },
  validity: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  notice: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.warningSoft,
  },
  error: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.dangerSoft,
  },
  empty: { gap: spacing.xs, padding: spacing.lg, borderRadius: radii.md, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.border },
  panel: { gap: spacing.sm, padding: spacing.lg, borderRadius: radii.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  currencyRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  currencyCode: { width: 40 },
  pendingList: { gap: spacing.sm },
  footerSummary: { flex: 1, justifyContent: 'center' },
});

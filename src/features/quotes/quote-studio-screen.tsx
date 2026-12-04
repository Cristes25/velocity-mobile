import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { useServices } from '@/app-shell/services';
import { useViewModel } from '@/core/use-view-model';
import type { CommercialQuote } from '@/domain/commercial-quote';
import { managuaToday } from '@/domain/dates';
import { AppText } from '@/ui/components/app-text';
import { TAGLINE } from '@/ui/components/brand';
import { Button } from '@/ui/components/button';
import { Icon } from '@/ui/components/icon';
import { Screen } from '@/ui/components/screen';
import { BlockingLoader, ErrorState } from '@/ui/components/states';
import { colors, INTER_FAMILY, radii, spacing } from '@/ui/theme';

import { QuoteStudioViewModel } from './quote-studio-view-model';

const INK = '#1C172B';
const SOFT = '#6B6280';
const LINE = '#E6E0F5';
const PURPLE = '#7C4DEB';

function P({ children, style }: { readonly children: React.ReactNode; readonly style?: object }) {
  return (
    <Text style={[paper.text, style]} maxFontSizeMultiplier={1.4}>
      {children}
    </Text>
  );
}

/** Native rendering of the commercial DTO — what the client will see in the PDF. */
function PaperPreview({ q }: { readonly q: CommercialQuote }) {
  return (
    <View style={paper.sheet} accessibilityLabel={`Vista previa de la cotización ${q.code} para ${q.customerName}, total ${q.total}`}>
      <View style={paper.top}>
        <View style={paper.flex}>
          <P style={paper.word}>velocity</P>
          <P style={paper.small}>{TAGLINE}</P>
        </View>
        <View style={paper.right}>
          <P style={paper.kind}>COTIZACIÓN</P>
          <P style={paper.code}>{q.code}</P>
          <P style={paper.small}>{q.issueDate}</P>
        </View>
      </View>
      {q.isDemoData ? <P style={paper.demo}>Documento de demostración · datos sintéticos</P> : null}

      <View style={paper.row2}>
        <View style={paper.flex}>
          <P style={paper.label}>Cliente</P>
          <P style={paper.strong}>{q.customerName}</P>
          {q.contactName ? <P>Atención: {q.contactName}</P> : null}
        </View>
        <View style={paper.flex}>
          <P style={paper.label}>Vigencia</P>
          <P style={paper.strong}>{q.validUntil ?? 'No indicada'}</P>
          <P style={paper.small}>{q.currencyLabel}</P>
        </View>
      </View>

      <View style={paper.route}>
        <P style={paper.strong}>{q.service.origin}</P>
        <View style={paper.routeLine} />
        <P style={paper.strong}>{q.service.destination}</P>
      </View>
      <P style={paper.small}>
        {[q.service.transportMode, q.service.serviceType, q.service.operationLabel, q.service.incoterm ? `Incoterm ${q.service.incoterm}` : null, q.service.paymentTerms]
          .filter(Boolean)
          .join(' · ')}
      </P>

      {q.specs.length > 0 ? (
        <View style={paper.block}>
          <P style={paper.h2}>Especificaciones</P>
          {q.specs.map((s) => (
            <View key={s.label} style={paper.line}>
              <P style={paper.soft}>{s.label}</P>
              <P style={paper.strong}>{s.value}</P>
            </View>
          ))}
        </View>
      ) : null}

      <View style={paper.block}>
        <P style={paper.h2}>Detalle de cargos</P>
        {q.sections.map((s) => (
          <View key={s.title} style={paper.group}>
            <P style={paper.groupTitle}>{s.title}</P>
            {s.lines.map((l, i) => (
              <View key={`${s.title}-${i}`} style={paper.line}>
                <View style={paper.flexText}>
                  <P>{l.concept}</P>
                  {l.unit && l.quantity ? (
                    <P style={paper.small}>
                      {l.quantity} × {l.unit}
                      {l.unitPrice ? ` · ${l.unitPrice} c/u` : ''}
                    </P>
                  ) : null}
                </View>
                <P style={paper.amount}>{l.amount}</P>
              </View>
            ))}
            <View style={paper.line}>
              <P style={paper.soft}>Subtotal</P>
              <P style={[paper.amount, paper.strong]}>{s.subtotal}</P>
            </View>
          </View>
        ))}
      </View>

      {q.totals.length > 1
        ? q.totals.map((t) => (
            <View key={t.currency} style={paper.line}>
              <P style={paper.soft}>Total en {t.currencyLabel}</P>
              <P style={[paper.amount, paper.strong]}>{t.amount}</P>
            </View>
          ))
        : null}
      <View style={paper.total}>
        <Text style={paper.totalLabel}>TOTAL COTIZADO</Text>
        <Text style={paper.totalValue} adjustsFontSizeToFit numberOfLines={1}>
          {q.total}
        </Text>
      </View>

      {q.exchangeNote ? <P style={paper.small}>{q.exchangeNote}</P> : null}
      {q.terms ? (
        <View style={paper.block}>
          <P style={paper.h2}>Condiciones</P>
          <P style={paper.soft}>{q.terms}</P>
          {q.exclusions.length > 0 ? <P style={paper.soft}>No incluye: {q.exclusions.join(' ')}</P> : null}
        </View>
      ) : null}
      <View style={paper.sign}>
        <View style={paper.signLine} />
        <P style={paper.small}>Firma, fecha y sello de aceptación</P>
      </View>
    </View>
  );
}

export function QuoteStudioScreen({ quoteId }: { readonly quoteId: string }) {
  const services = useServices();
  const [state, vm] = useViewModel(
    () =>
      // Commercial "today" is the calendar date in Nicaragua, not the device time zone.
      new QuoteStudioViewModel(quoteId, services.quotes, services.documents, () => managuaToday()),
  );

  if (state.status === 'loading') return <BlockingLoader message="Preparando la cotización comercial…" />;
  if (state.status === 'error') {
    return (
      <Screen title="Quote Studio" onBack={() => router.back()}>
        <ErrorState title="No disponible" message={state.message} />
      </Screen>
    );
  }

  const busy = state.busy;
  return (
    <Screen
      title="Quote Studio"
      subtitle="Vista previa comercial: solo precios de venta y datos para el cliente."
      onBack={() => router.back()}
      footer={
        <>
          <Button
            label="Imprimir"
            icon="pdf"
            variant="secondary"
            grow
            loading={busy === 'printing' || busy === 'generating'}
            disabled={!!busy}
            onPress={() => void vm.printPreview()}
          />
          <Button
            label="Compartir PDF"
            icon="share"
            grow
            loading={busy === 'sharing'}
            disabled={!!busy || !state.canShare}
            onPress={() => void vm.share()}
          />
        </>
      }>
      <View style={styles.notice}>
        <Icon name="shield" size={16} color={colors.warning} />
        <AppText variant="caption" tone="warning" style={styles.flex}>
          Al compartir o guardar el PDF se crea una copia fuera del almacenamiento cifrado de Velocity. El documento no
          incluye costos, utilidad, margen ni datos internos. La copia temporal se elimina al terminar.
        </AppText>
      </View>

      {state.message ? (
        <AppText tone="accent" accessibilityLiveRegion="polite">
          {state.message}
        </AppText>
      ) : null}
      {state.document ? (
        <View style={styles.docRow}>
          <Icon name="check" size={16} color={colors.success} />
          <AppText variant="label" style={styles.flex}>
            {state.document.fileName} · {state.document.sizeLabel} · generado sin conexión en el dispositivo
          </AppText>
        </View>
      ) : (
        <Button label="Generar PDF" icon="pdf" variant="ghost" disabled={!!busy} loading={busy === 'generating'} onPress={() => void vm.generate()} />
      )}
      {!state.canShare ? (
        <AppText variant="caption" tone="muted">
          Compartir no está disponible en este dispositivo; puede imprimir o guardar desde la vista de impresión.
        </AppText>
      ) : null}

      <PaperPreview q={state.quote} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  notice: {
    flexDirection: 'row',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.warningSoft,
  },
  docRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
});

const paper = StyleSheet.create({
  sheet: { backgroundColor: '#FFFFFF', borderRadius: radii.md, padding: spacing.xl, gap: spacing.md },
  text: { fontFamily: INTER_FAMILY.regular, fontSize: 13, lineHeight: 18, color: INK },
  flex: { flex: 1 },
  flexText: { flex: 1, paddingRight: spacing.sm },
  top: { flexDirection: 'row', gap: spacing.md, paddingBottom: spacing.md, borderBottomWidth: 2, borderBottomColor: PURPLE },
  right: { alignItems: 'flex-end' },
  word: { fontFamily: INTER_FAMILY.bold, fontSize: 22, lineHeight: 26, letterSpacing: -0.8 },
  kind: { fontFamily: INTER_FAMILY.bold, fontSize: 10, color: PURPLE, letterSpacing: 1 },
  code: { fontFamily: INTER_FAMILY.bold, fontSize: 15 },
  small: { fontSize: 11, lineHeight: 15, color: SOFT },
  demo: { fontSize: 11, color: '#5B3BB8', backgroundColor: '#F3EEFF', padding: spacing.sm, borderRadius: 6 },
  row2: { flexDirection: 'row', gap: spacing.md },
  label: { fontSize: 10, color: SOFT },
  strong: { fontFamily: INTER_FAMILY.semibold },
  soft: { color: SOFT },
  route: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md, backgroundColor: '#F8F6FD', borderRadius: 8 },
  routeLine: { flex: 1, height: 2, backgroundColor: PURPLE, opacity: 0.6 },
  block: { gap: spacing.xs },
  h2: { fontFamily: INTER_FAMILY.bold, fontSize: 11, color: PURPLE, letterSpacing: 0.6 },
  group: { gap: 2, marginTop: spacing.xs },
  groupTitle: { fontFamily: INTER_FAMILY.semibold, color: '#5B3BB8' },
  line: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4, borderBottomWidth: 1, borderBottomColor: LINE },
  amount: { fontVariant: ['tabular-nums'] },
  total: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.lg,
    backgroundColor: INK,
    borderRadius: 10,
  },
  totalLabel: { fontFamily: INTER_FAMILY.semibold, fontSize: 11, color: '#CFC4FF', letterSpacing: 0.8 },
  totalValue: { fontFamily: INTER_FAMILY.bold, fontSize: 20, color: '#FFFFFF', fontVariant: ['tabular-nums'], flexShrink: 1 },
  sign: { marginTop: spacing.lg, gap: spacing.xs },
  signLine: { height: 1, backgroundColor: INK, marginTop: spacing.xl },
});

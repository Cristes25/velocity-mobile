import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { useServices } from '@/app-shell/services';
import { useViewModel } from '@/core/use-view-model';
import { AppText } from '@/ui/components/app-text';
import { Button } from '@/ui/components/button';
import { Card, ChipRow, KeyValueGrid, Row, Section, SectionHeader, StatusChip } from '@/ui/components/layout';
import { RouteLine } from '@/ui/components/logistics';
import { FinancialHeroCard } from '@/ui/components/metrics';
import { spacing } from '@/ui/theme';

import { LocalStateScreen } from '../shared/local-state-screen';
import { QuoteDetailViewModel } from './quote-detail-view-model';
import { VALIDITY_TONE } from './quote-list-view-model';

export function QuoteDetailScreen({ quoteId }: { readonly quoteId: string }) {
  const services = useServices();
  const [state, vm] = useViewModel(
    () => new QuoteDetailViewModel(quoteId, services.quotes, services.shipments, services.connectivity, services.changes),
  );
  const loaded = state.status === 'success' || state.status === 'offline';

  return (
    <LocalStateScreen
      title={loaded ? state.data.reference : 'Cotización'}
      subtitle={loaded ? state.data.customerName : undefined}
      state={state}
      onBack={() => router.back()}
      onRefresh={() => vm.refresh()}
      footer={(q) => (
        <Button label="Vista comercial y PDF" icon="pdf" grow onPress={() => router.push(`/quote/${q.id}/preview`)} />
      )}>
      {(q) => (
        <>
          <ChipRow>
            <StatusChip label={q.statusLabel} tone={q.statusTone} />
            {q.validity ? (
              <StatusChip label={q.validity.kind === 'valid' ? q.validity.detail : `${q.validity.label} · ${q.validity.detail}`} tone={VALIDITY_TONE[q.validity.kind]} />
            ) : null}
            <StatusChip label={q.pendingSync ? 'Pendiente de sincronizar' : 'Sincronizada'} tone={q.pendingSync ? 'warning' : 'positive'} />
            {q.isDemoData ? <StatusChip label="Dato de demostración" /> : null}
          </ChipRow>

          {q.message ? (
            <AppText tone="danger" accessibilityRole="alert">
              {q.message}
            </AppText>
          ) : null}

          <Card>
            <RouteLine origin={q.origin} destination={q.destination} mode={q.mode} modeLabel={q.modeLabel} />
            <KeyValueGrid
              items={[
                { label: 'Cliente', value: q.customerName },
                ...(q.commercial.contactName ? [{ label: 'Contacto', value: q.commercial.contactName }] : []),
                ...(q.commercial.salesExecutive ? [{ label: 'Ejecutivo', value: q.commercial.salesExecutive }] : []),
                { label: 'Emisión', value: q.commercial.issueDate },
                ...(q.commercial.validUntil ? [{ label: 'Vigencia', value: q.commercial.validUntil }] : []),
                ...(q.commercial.service.operationLabel ? [{ label: 'Operación', value: q.commercial.service.operationLabel }] : []),
                ...(q.commercial.service.incoterm ? [{ label: 'Incoterm', value: q.commercial.service.incoterm }] : []),
                ...(q.commercial.service.paymentTerms ? [{ label: 'Pago', value: q.commercial.service.paymentTerms }] : []),
              ]}
            />
          </Card>

          <FinancialHeroCard
            caption={`Desglose financiero interno · ${q.commercial.currency}`}
            headline={q.ledger.salePrice}
            lines={[
              { label: 'Costo total', value: q.ledger.totalCost },
              { label: 'Utilidad', value: q.ledger.profit, tone: q.ledger.isLoss ? 'danger' : 'positive' },
              { label: 'Margen', value: q.ledger.margin, tone: q.ledger.isLoss ? 'danger' : 'default' },
              { label: 'Markup', value: q.ledger.markup },
            ]}
            note="Información interna: no se incluye en la cotización comercial."
          />

          {q.commercial.totals.length > 1 ? (
            <Card>
              <SectionHeader title="Venta por moneda" caption={q.commercial.exchangeNote ?? 'Sin tasa registrada: las monedas no se suman.'} />
              <KeyValueGrid items={q.commercial.totals.map((t) => ({ label: t.currencyLabel, value: t.amount }))} />
            </Card>
          ) : null}

          {q.commercial.specs.length > 0 ? (
            <Card>
              <SectionHeader title="Especificaciones" />
              <KeyValueGrid items={q.commercial.specs} />
            </Card>
          ) : null}

          <Section
            title="Cargos"
            caption={q.legacyPricing ? 'Cotización anterior a Quote Studio: venta registrada como total.' : 'Costo interno → precio de venta'}>
            {q.charges.map((c, i) => (
              <Row
                key={c.id}
                title={c.label}
                subtitle={c.category}
                detail={c.quantity ? `${c.quantity} · Costo ${c.cost}` : `Costo ${c.cost}`}
                value={c.sale ?? undefined}
                last={i === q.charges.length - 1}
              />
            ))}
          </Section>

          {q.notes ? (
            <Card>
              <SectionHeader title="Notas internas" />
              <AppText tone="muted">{q.notes}</AppText>
            </Card>
          ) : null}

          <View style={styles.actions}>
            <SectionHeader title="Estado comercial" caption={`Creada ${q.createdAt} · modificada ${q.updatedAt}`} />
            {q.canEdit ? (
              <Button label="Editar cotización" icon="edit" variant="secondary" onPress={() => router.push(`/quote/${q.id}/edit`)} disabled={q.busy} />
            ) : null}
            {q.actions.map((a) => (
              <Button
                key={a.status}
                label={a.label}
                variant={a.status === 'rejected' ? 'danger' : a.status === 'draft' ? 'ghost' : 'primary'}
                loading={q.busy}
                onPress={() => void vm.changeStatus(a.status)}
              />
            ))}
            {q.canCreateShipment ? (
              <Button
                label="Crear envío"
                icon="shipments"
                loading={q.busy}
                onPress={async () => {
                  const id = await vm.createShipment();
                  if (id) router.push(`/shipment/${id}`);
                }}
              />
            ) : null}
            {q.shipmentId ? (
              <Button label="Ver envío" icon="shipments" variant="secondary" onPress={() => router.push(`/shipment/${q.shipmentId}`)} />
            ) : null}
          </View>
        </>
      )}
    </LocalStateScreen>
  );
}

const styles = StyleSheet.create({
  actions: { gap: spacing.sm },
});

import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { useServices } from '@/app-shell/services';
import { useViewModel } from '@/core/use-view-model';
import { AppText } from '@/ui/components/app-text';
import { TAGLINE, Wordmark } from '@/ui/components/brand';
import { BarList, ChartCard, DistributionBar } from '@/ui/components/charts';
import { SegmentedControl } from '@/ui/components/form';
import { Row, Section, SectionHeader } from '@/ui/components/layout';
import { FinancialHeroCard, MetricCard, MetricGrid, QuickAction, QuickActions } from '@/ui/components/metrics';
import { EmptyState } from '@/ui/components/states';
import { colors, radii, spacing } from '@/ui/theme';

import { LocalStateScreen } from '../shared/local-state-screen';
import { SyncIndicator } from '../shared/sync-badge';
import { DashboardViewModel } from './dashboard-view-model';

export function DashboardScreen() {
  const services = useServices();
  const [state, vm] = useViewModel(
    () => new DashboardViewModel(services.quotes, services.shipments, services.connectivity, services.changes),
  );

  return (
    <LocalStateScreen
      title="Resumen comercial"
      subtitle={TAGLINE}
      leading={<Wordmark size={20} />}
      accessory={<SyncIndicator onPress={() => router.push('/profile')} />}
      placement="tab"
      state={state}
      onRefresh={() => {
        vm.refresh();
        services.sync.requestSync();
      }}>
      {(view) => (
        <>
          <QuickActions>
            <QuickAction label="Cotizar" icon="add" onPress={() => router.push('/quote/new')} />
            <QuickAction label="Envíos" icon="shipments" onPress={() => router.push('/shipments')} />
            <QuickAction label="Análisis" icon="chart" onPress={() => router.push('/analytics')} />
            <QuickAction
              label="Sincronizar"
              icon="sync"
              badge={view.unsyncedCount > 0 ? String(view.unsyncedCount) : undefined}
              onPress={() => services.sync.requestSync()}
            />
          </QuickActions>

          {view.isEmpty ? (
            <EmptyState
              icon="quotes"
              title="Aún no hay operaciones"
              message="Cree la primera cotización. Todas las métricas se calculan con los registros cifrados de este dispositivo."
              actionLabel="Nueva cotización"
              onAction={() => router.push('/quote/new')}
            />
          ) : (
            <>
              {view.portfolio ? (
                <FinancialHeroCard
                  caption={`Cartera comercial · ${view.portfolio.quoteCount} ${view.portfolio.quoteCount === 1 ? 'cotización' : 'cotizaciones'} enviadas o aceptadas`}
                  headline={view.portfolio.sales}
                  lines={[
                    { label: 'Utilidad proyectada', value: view.portfolio.profit, tone: view.portfolio.isLoss ? 'danger' : 'positive' },
                    { label: 'Margen sobre venta', value: view.portfolio.margin, tone: view.portfolio.isLoss ? 'danger' : 'default' },
                  ]}
                  accessory={
                    view.currencies.length > 1 ? (
                      <View style={styles.currency}>
                        <SegmentedControl
                          value={view.currency}
                          options={view.currencies.map((c) => ({ value: c, label: c }))}
                          onChange={(c) => vm.selectCurrency(c)}
                        />
                      </View>
                    ) : (
                      <View style={styles.currencyTag}>
                        <AppText variant="micro" tone="accent">
                          {view.currency}
                        </AppText>
                      </View>
                    )
                  }
                  note="Cada moneda se presenta por separado; no se suman USD y NIO."
                />
              ) : (
                <EmptyState
                  icon="chart"
                  title="Sin cartera comprometida"
                  message="La cartera, la utilidad y el margen aparecen cuando una cotización se envía o se acepta."
                />
              )}

              <MetricGrid>
                <MetricCard label="Cotizaciones" value={String(view.kpis.quotes)} icon="quotes" onPress={() => router.push('/quotes')} />
                <MetricCard label="Aceptadas" value={String(view.kpis.accepted)} icon="check" tone={view.kpis.accepted > 0 ? 'positive' : 'default'} />
                <MetricCard label="Envíos activos" value={String(view.kpis.activeShipments)} icon="shipments" onPress={() => router.push('/shipments')} />
                <MetricCard
                  label="Incidencias"
                  value={String(view.kpis.incidents)}
                  icon="warning"
                  tone={view.kpis.incidents > 0 ? 'danger' : 'default'}
                />
              </MetricGrid>

              {view.validity.expiring + view.validity.expired > 0 ? (
                <MetricGrid>
                  <MetricCard
                    label="Por vencer"
                    caption="Abiertas, vencen en 3 días o menos"
                    value={String(view.validity.expiring)}
                    icon="clock"
                    tone={view.validity.expiring > 0 ? 'warning' : 'default'}
                    onPress={() => router.push('/quotes')}
                  />
                  <MetricCard
                    label="Vencidas"
                    caption="Borradores o enviadas fuera de vigencia"
                    value={String(view.validity.expired)}
                    icon="calendar"
                    tone={view.validity.expired > 0 ? 'danger' : 'default'}
                    onPress={() => router.push('/quotes')}
                  />
                </MetricGrid>
              ) : null}

              <ChartCard title="Cotizaciones por modalidad" caption="Cantidad de cotizaciones registradas en el dispositivo">
                <DistributionBar data={view.modes} emptyLabel="Todavía no hay cotizaciones para distribuir." />
              </ChartCard>

              <ChartCard title="Cotizaciones por tipo de servicio" caption="Las registradas antes de la especificación estructurada aparecen como «sin especificar».">
                <BarList data={view.services} />
              </ChartCard>

              {view.followUps.length > 0 ? (
                <Section title="Pendientes de seguimiento" caption="Cotizaciones enviadas sin respuesta, la más antigua primero">
                  {view.followUps.map((f, i) => (
                    <Row
                      key={f.id}
                      icon="clock"
                      title={f.reference}
                      subtitle={f.customer}
                      detail={f.age}
                      value={f.amount}
                      last={i === view.followUps.length - 1}
                      onPress={() => router.push(`/quote/${f.id}`)}
                    />
                  ))}
                </Section>
              ) : null}

              {view.activity.length > 0 ? (
                <View style={styles.block}>
                  <SectionHeader title="Actividad reciente" />
                  <View style={styles.group}>
                    {view.activity.map((a, i) => (
                      <Row
                        key={a.id}
                        icon={a.kind === 'quote' ? 'quotes' : 'shipments'}
                        title={a.title}
                        subtitle={a.description}
                        detail={a.when}
                        last={i === view.activity.length - 1}
                        onPress={() => router.push(a.kind === 'quote' ? `/quote/${a.entityId}` : `/shipment/${a.entityId}`)}
                      />
                    ))}
                  </View>
                </View>
              ) : null}
            </>
          )}
        </>
      )}
    </LocalStateScreen>
  );
}

const styles = StyleSheet.create({
  currency: { minWidth: 130 },
  currencyTag: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radii.pill,
    backgroundColor: colors.primarySoft,
  },
  block: { gap: spacing.md },
  group: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
});

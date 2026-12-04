import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { useServices } from '@/app-shell/services';
import { useViewModel } from '@/core/use-view-model';
import { BarList, ChartCard, DistributionBar } from '@/ui/components/charts';
import { Row, Section, SectionHeader } from '@/ui/components/layout';
import { FinancialHeroCard } from '@/ui/components/metrics';
import { EmptyState } from '@/ui/components/states';

import { LocalStateScreen } from '../shared/local-state-screen';
import { AnalyticsViewModel, type ProfitRow } from './analytics-view-model';

export function AnalyticsScreen() {
  const services = useServices();
  const [state, vm] = useViewModel(
    () => new AnalyticsViewModel(services.quotes, services.shipments, services.connectivity, services.changes),
  );

  return (
    <LocalStateScreen
      title="Análisis"
      subtitle="Indicadores agregados de los registros actuales. Sin proyecciones ni series inventadas."
      onBack={() => router.back()}
      state={state}
      onRefresh={() => vm.refresh()}>
      {(view) =>
        !view.hasQuotes ? (
          <EmptyState icon="chart" title="Sin datos para analizar" message="Los indicadores aparecen al registrar cotizaciones." />
        ) : (
          <>
            <ChartCard title="Embudo comercial" caption={`Conversión: ${view.conversion}. ${view.shipmentConversion}.`}>
              <BarList data={view.pipeline} />
            </ChartCard>

            <Section title="Vigencia de cotizaciones abiertas" caption="Borradores y enviadas, con la fecha de hoy en Managua">
              <Row title="Próximas a vencer" detail="Vencen en 3 días o menos" value={String(view.validity.expiring)} valueTone={view.validity.expiring > 0 ? 'warning' : 'default'} />
              <Row title="Vencidas" detail="Su estado comercial no cambia" value={String(view.validity.expired)} valueTone={view.validity.expired > 0 ? 'danger' : 'default'} />
              <Row title="Sin fecha de vigencia" value={String(view.validity.withoutExpiry)} last />
            </Section>

            {view.currencies.map((c) => (
              <View key={c.currency} style={styles.block}>
                <SectionHeader title={`Cartera en ${c.currency}`} caption="Cotizaciones enviadas o aceptadas" />
                <FinancialHeroCard
                  caption={`Venta comprometida · ${c.currency}`}
                  headline={c.sales}
                  lines={[
                    { label: 'Utilidad', value: c.profit, tone: 'positive' },
                    { label: 'Margen', value: c.margin },
                  ]}
                />
                <ChartCard title="Venta por modalidad" caption={`Montos en ${c.currency}`}>
                  <DistributionBar data={c.salesByMode} emptyLabel="Sin ventas comprometidas en esta moneda." />
                </ChartCard>
                <ProfitSection
                  title="Rentabilidad por tipo de servicio"
                  caption={`Margen agregado = utilidad total / venta total (no es un promedio).${c.excludedQuotes > 0 ? ` ${c.excludedQuotes} sin tasa de cambio no se incluyen.` : ''}`}
                  rows={c.byService}
                  unit="cotización"
                />
                {c.byCategory.length > 0 ? (
                  <>
                    <ChartCard title="Participación de flete y cargos locales" caption={`Venta por línea en ${c.currency}. Cargos locales: origen, destino, transporte interno y almacenaje.`}>
                      <DistributionBar data={c.chargeMix} emptyLabel="Sin cargos con precio de venta en esta moneda." />
                    </ChartCard>
                    <ProfitSection
                      title="Rentabilidad por categoría de cargo"
                      caption={`Cargos en ${c.currency}, sin conversión.${c.legacyQuotes > 0 ? ` ${c.legacyQuotes} cotizaciones antiguas sin desglose de venta no se incluyen.` : ''}`}
                      rows={c.byCategory}
                      unit="cargo"
                    />
                  </>
                ) : null}
              </View>
            ))}

            <ChartCard title="Envíos por estado" caption="Estado operativo actual (no es una posición GPS)">
              <BarList data={view.shipmentStatus} />
            </ChartCard>
          </>
        )
      }
    </LocalStateScreen>
  );
}

function ProfitSection({
  title,
  caption,
  rows,
  unit,
}: {
  readonly title: string;
  readonly caption: string;
  readonly rows: readonly ProfitRow[];
  readonly unit: 'cotización' | 'cargo';
}) {
  if (rows.length === 0) return null;
  const plural = unit === 'cotización' ? 'cotizaciones' : 'cargos';
  return (
    <Section title={title} caption={caption}>
      {rows.map((r, i) => (
        <Row
          key={r.key}
          title={r.label}
          detail={`${r.count} ${r.count === 1 ? unit : plural} · venta ${r.revenue} · utilidad ${r.profit}`}
          value={r.margin}
          valueTone={r.isLoss ? 'danger' : 'default'}
          last={i === rows.length - 1}
        />
      ))}
    </Section>
  );
}

const styles = StyleSheet.create({ block: { gap: 12 } });

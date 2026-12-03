import { StyleSheet, View } from 'react-native';

import { useServices } from '@/app-shell/services';
import { useViewModel } from '@/core/use-view-model';
import { formatMoney } from '@/domain/money';
import { formatPercentBps } from '@/domain/pricing';
import { AppText } from '@/ui/components/app-text';
import { EmptyState } from '@/ui/components/states';
import { colors, radii, spacing } from '@/ui/theme';

import { LocalStateScreen } from '../shared/local-state-screen';
import { DashboardViewModel } from './dashboard-view-model';

function Figure({ label, value }: { readonly label: string; readonly value: string }) {
  return (
    <View style={styles.figure} accessible accessibilityLabel={`${label}: ${value}`}>
      <AppText variant="figure">{value}</AppText>
      <AppText variant="label" tone="muted">
        {label}
      </AppText>
    </View>
  );
}

export function DashboardScreen() {
  const services = useServices();
  const [state, vm] = useViewModel(
    () => new DashboardViewModel(services.quotes, services.shipments, services.connectivity),
  );

  return (
    <LocalStateScreen title="Inicio" subtitle="Resumen de operaciones" state={state} onRefresh={() => vm.refresh()}>
      {(metrics) =>
        metrics.quoteCount === 0 && metrics.activeShipmentCount === 0 ? (
          <EmptyState
            title="Aún no hay operaciones"
            message="Las métricas se calculan a partir de las cotizaciones y envíos guardados en este dispositivo."
          />
        ) : (
          <>
            <View style={styles.grid}>
              <Figure label="Cotizaciones abiertas" value={String(metrics.openQuoteCount)} />
              <Figure label="Envíos activos" value={String(metrics.activeShipmentCount)} />
              <Figure label="Incidencias" value={String(metrics.incidentCount)} />
            </View>
            {metrics.totalsByCurrency.map((t) => (
              <View key={t.currency} style={styles.totals}>
                <AppText variant="label" tone="muted">
                  Ventas cotizadas en {t.currency}
                </AppText>
                <AppText variant="figure">{formatMoney({ amountMinor: t.salesMinor, currency: t.currency })}</AppText>
                <AppText tone={t.profitMinor < 0 ? 'danger' : 'positive'}>
                  Utilidad {formatMoney({ amountMinor: t.profitMinor, currency: t.currency })} · Margen{' '}
                  {formatPercentBps(t.marginBps)}
                </AppText>
              </View>
            ))}
          </>
        )
      }
    </LocalStateScreen>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  figure: {
    flexGrow: 1,
    flexBasis: 140,
    gap: spacing.xs,
    padding: spacing.lg,
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  totals: {
    gap: spacing.xs,
    padding: spacing.lg,
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    borderLeftWidth: 3,
    borderLeftColor: colors.teal,
  },
});

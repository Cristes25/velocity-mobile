import { StyleSheet, View } from 'react-native';

import { useServices } from '@/app-shell/services';
import { useViewModel } from '@/core/use-view-model';
import { ListRow } from '@/ui/components/list-row';
import { EmptyState } from '@/ui/components/states';
import { spacing } from '@/ui/theme';

import { LocalStateScreen } from '../shared/local-state-screen';
import { QuoteListViewModel } from './quote-list-view-model';

export function QuoteListScreen() {
  const services = useServices();
  const [state, vm] = useViewModel(() => new QuoteListViewModel(services.quotes, services.connectivity));

  return (
    <LocalStateScreen title="Cotizaciones" state={state} onRefresh={() => vm.refresh()}>
      {(items) =>
        items.length === 0 ? (
          <EmptyState
            title="Sin cotizaciones"
            message="Las cotizaciones que cree se guardarán cifradas en este dispositivo, también sin conexión."
          />
        ) : (
          <View style={styles.list}>
            {items.map((q) => (
              <ListRow
                key={q.id}
                title={q.reference}
                subtitle={`${q.customerName} · ${q.route}`}
                meta={`${q.modeLabel} · ${q.statusLabel} · Margen ${q.margin}`}
                trailing={q.salePrice}
                trailingTone={q.isLoss ? 'danger' : 'default'}
                badge={q.isDemoData ? 'Demo' : undefined}
              />
            ))}
          </View>
        )
      }
    </LocalStateScreen>
  );
}

const styles = StyleSheet.create({ list: { gap: spacing.sm } });

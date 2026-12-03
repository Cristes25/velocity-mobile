import { StyleSheet, View } from 'react-native';

import { useServices } from '@/app-shell/services';
import { useViewModel } from '@/core/use-view-model';
import { ListRow } from '@/ui/components/list-row';
import { EmptyState } from '@/ui/components/states';
import { spacing } from '@/ui/theme';

import { LocalStateScreen } from '../shared/local-state-screen';
import { ShipmentListViewModel } from './shipment-list-view-model';

export function ShipmentListScreen() {
  const services = useServices();
  const [state, vm] = useViewModel(() => new ShipmentListViewModel(services.shipments, services.connectivity));

  return (
    <LocalStateScreen title="Envíos" state={state} onRefresh={() => vm.refresh()}>
      {(items) =>
        items.length === 0 ? (
          <EmptyState
            title="Sin envíos"
            message="Los envíos aparecerán aquí con su estado, eventos y evidencia fotográfica."
          />
        ) : (
          <View style={styles.list}>
            {items.map((s) => (
              <ListRow
                key={s.id}
                title={s.reference}
                subtitle={s.route}
                meta={s.modeLabel}
                trailing={s.statusLabel}
                trailingTone={s.hasIncident ? 'danger' : 'default'}
                badge={s.isDemoData ? 'Demo' : undefined}
              />
            ))}
          </View>
        )
      }
    </LocalStateScreen>
  );
}

const styles = StyleSheet.create({ list: { gap: spacing.sm } });

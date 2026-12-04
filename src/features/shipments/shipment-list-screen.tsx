import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { useServices } from '@/app-shell/services';
import { useViewModel } from '@/core/use-view-model';
import { SectionHeader } from '@/ui/components/layout';
import { EmptyState } from '@/ui/components/states';
import { spacing } from '@/ui/theme';

import { LocalStateScreen } from '../shared/local-state-screen';
import { SyncIndicator } from '../shared/sync-badge';
import { ShipmentCard } from './shipment-card';
import type { ShipmentListItem } from './shipment-list-view-model';
import { ShipmentListViewModel } from './shipment-list-view-model';

function Group({ title, items }: { readonly title: string; readonly items: readonly ShipmentListItem[] }) {
  if (items.length === 0) return null;
  return (
    <View style={styles.group}>
      <SectionHeader title={title} caption={items.length === 1 ? '1 envío' : `${items.length} envíos`} />
      {items.map((s) => (
        <ShipmentCard key={s.id} item={s} onPress={() => router.push(`/shipment/${s.id}`)} />
      ))}
    </View>
  );
}

export function ShipmentListScreen() {
  const services = useServices();
  const [state, vm] = useViewModel(
    () => new ShipmentListViewModel(services.shipments, services.connectivity, services.changes),
  );

  return (
    <LocalStateScreen
      title="Envíos"
      subtitle="Seguimiento, eventos y evidencia fotográfica"
      accessory={<SyncIndicator onPress={() => router.push('/profile')} />}
      placement="tab"
      state={state}
      onRefresh={() => {
        vm.refresh();
        services.sync.requestSync();
      }}>
      {(view) =>
        view.active.length + view.closed.length === 0 ? (
          <EmptyState
            icon="shipments"
            title="Sin envíos"
            message="Los envíos se crean desde una cotización aceptada."
            actionLabel="Ver cotizaciones"
            onAction={() => router.push('/quotes')}
          />
        ) : (
          <>
            <Group title="En curso" items={view.active} />
            <Group title="Entregados" items={view.closed} />
          </>
        )
      }
    </LocalStateScreen>
  );
}

const styles = StyleSheet.create({ group: { gap: spacing.md } });

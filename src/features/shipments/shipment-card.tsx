import { StyleSheet, View } from 'react-native';

import { AppText } from '@/ui/components/app-text';
import { Icon } from '@/ui/components/icon';
import { Card, StatusChip } from '@/ui/components/layout';
import { RouteLine } from '@/ui/components/logistics';
import { colors, spacing } from '@/ui/theme';

import type { ShipmentListItem } from './shipment-list-view-model';

/** Tracking card. Presentation only: receives an already-formatted list item. */
export function ShipmentCard({ item, onPress }: { readonly item: ShipmentListItem; readonly onPress: () => void }) {
  return (
    <Card
      onPress={onPress}
      accessibilityLabel={`Envío ${item.reference}, ${item.customerName}, ${item.origin} a ${item.destination}, ${item.modeLabel}, ${item.statusLabel}${item.pendingSync ? ', pendiente de sincronizar' : ''}`}
      accessibilityHint="Abre el seguimiento del envío">
      <View style={styles.top}>
        <View style={styles.flex}>
          <AppText variant="micro" tone="accent" selectable>
            {item.reference}
          </AppText>
          <AppText variant="heading" numberOfLines={2}>
            {item.customerName}
          </AppText>
        </View>
        <StatusChip label={item.statusLabel} tone={item.statusTone} />
      </View>

      <RouteLine origin={item.origin} destination={item.destination} mode={item.mode} modeLabel={item.modeLabel} compact />

      {item.lastEvent ? (
        <AppText variant="caption" tone="muted" numberOfLines={2}>
          Último evento: {item.lastEvent}
        </AppText>
      ) : null}

      <View style={styles.bottom}>
        <View style={styles.meta}>
          <Icon name="camera" size={13} color={colors.textMuted} />
          <AppText variant="caption" tone="muted">
            {item.photos === 1 ? '1 foto' : `${item.photos} fotos`}
          </AppText>
        </View>
        <AppText variant="caption" tone="muted" style={styles.flex}>
          {item.updated}
        </AppText>
        {item.pendingSync ? (
          <View style={styles.meta} accessible accessibilityLabel="Pendiente de sincronizar">
            <Icon name="clock" size={13} color={colors.warning} />
            <AppText variant="caption" tone="warning">
              Por sincronizar
            </AppText>
          </View>
        ) : null}
        {item.isDemoData ? (
          <AppText variant="micro" tone="muted">
            DEMO
          </AppText>
        ) : null}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  bottom: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  meta: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
});

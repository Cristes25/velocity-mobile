import { StyleSheet, View } from 'react-native';

import { AppText } from '@/ui/components/app-text';
import { Icon } from '@/ui/components/icon';
import { Card, StatusChip } from '@/ui/components/layout';
import { colors, radii, spacing } from '@/ui/theme';

import type { QuoteListItem } from './quote-list-view-model';

/** Presentation only: receives an already-formatted list item. */
export function QuoteCard({ item, onPress }: { readonly item: QuoteListItem; readonly onPress: () => void }) {
  return (
    <Card
      onPress={onPress}
      accessibilityLabel={`${item.reference}, ${item.customerName}, ${item.origin} a ${item.destination}, ${item.serviceLabel}${item.keySpecs ? `, ${item.keySpecs}` : ''}, ${item.currencyTotals ?? item.salePrice}, ${item.statusLabel}${item.validity ? `, ${item.validity.label}: ${item.validity.detail}` : ''}${item.pendingSync ? ', pendiente de sincronizar' : ''}`}
      accessibilityHint="Abre el detalle de la cotización">
      <View style={styles.top}>
        <View style={styles.modeIcon}>
          <Icon name={item.mode} size={16} color={colors.primaryAccent} />
        </View>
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

      <View style={styles.route}>
        <AppText variant="label" tone="muted" style={styles.flexShrink} numberOfLines={1}>
          {item.origin}
        </AppText>
        <AppText variant="label" tone="accent">
          →
        </AppText>
        <AppText variant="label" tone="muted" style={styles.flexShrink} numberOfLines={1}>
          {item.destination}
        </AppText>
      </View>

      {item.keySpecs ? (
        <AppText variant="caption" tone="muted" numberOfLines={1}>
          {item.keySpecs}
        </AppText>
      ) : null}

      <View style={styles.bottom}>
        <View style={styles.flex}>
          <AppText variant="figureSmall" tone={item.isLoss ? 'danger' : 'default'}>
            {item.salePrice}
          </AppText>
          {item.currencyTotals ? (
            <AppText variant="caption" tone="muted" numberOfLines={1}>
              Por moneda: {item.currencyTotals}
            </AppText>
          ) : null}
          <AppText variant="caption" tone="muted">
            Margen {item.margin} · {item.serviceLabel} · {item.updated}
          </AppText>
        </View>
        <View style={styles.flags}>
          {item.validity && item.validity.kind !== 'valid' ? <StatusChip label={item.validity.label} tone={item.validity.tone} /> : null}
          {item.pendingSync ? (
            <View style={styles.syncDot} accessible accessibilityLabel="Pendiente de sincronizar">
              <Icon name="clock" size={11} color={colors.warning} />
            </View>
          ) : null}
          {item.isDemoData ? (
            <AppText variant="micro" tone="muted">
              DEMO
            </AppText>
          ) : null}
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  flexShrink: { flexShrink: 1 },
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  modeIcon: {
    width: 36,
    height: 36,
    borderRadius: radii.md,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  route: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  bottom: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  flags: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  syncDot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.warningSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

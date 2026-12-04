import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';

import { useServices } from '@/app-shell/services';
import { useViewModel } from '@/core/use-view-model';
import type { EvidenceRef } from '@/domain/entities';
import { AppText } from '@/ui/components/app-text';
import { Button } from '@/ui/components/button';
import { FormField } from '@/ui/components/form';
import { Icon } from '@/ui/components/icon';
import { Card, ChipRow, KeyValueGrid, SectionHeader, StatusChip } from '@/ui/components/layout';
import { RouteLine, Timeline } from '@/ui/components/logistics';
import { colors, radii, spacing } from '@/ui/theme';

import { LocalStateScreen } from '../shared/local-state-screen';
import { EvidenceGalleryViewModel, ShipmentDetailViewModel } from './shipment-detail-view-model';

function EvidenceGallery({ items }: { readonly items: readonly EvidenceRef[] }) {
  const services = useServices();
  const [photos, vm] = useViewModel(() => new EvidenceGalleryViewModel(services.vault));
  useEffect(() => vm.setItems(items), [vm, items]);

  if (photos.length === 0) {
    return (
      <View style={styles.emptyGallery}>
        <Icon name="camera" size={20} color={colors.textMuted} />
        <AppText tone="muted" style={styles.flex}>
          Aún no hay fotografías. Se guardan cifradas en el dispositivo.
        </AppText>
      </View>
    );
  }
  return (
    <View style={styles.gallery}>
      {photos.map((p) => (
        <View key={p.id} style={styles.photo}>
          {p.uri ? (
            <Image source={{ uri: p.uri }} style={styles.image} resizeMode="cover" accessibilityLabel={`Evidencia ${p.caption}`} />
          ) : (
            <View style={[styles.image, styles.placeholder]}>
              <AppText variant="caption" tone={p.error ? 'danger' : 'muted'}>
                {p.error ? 'No disponible en este dispositivo' : 'Descifrando…'}
              </AppText>
            </View>
          )}
          <AppText variant="caption" tone="muted">
            {p.caption}
          </AppText>
        </View>
      ))}
    </View>
  );
}

export function ShipmentDetailScreen({ shipmentId }: { readonly shipmentId: string }) {
  const services = useServices();
  const [state, vm] = useViewModel(
    () => new ShipmentDetailViewModel(shipmentId, services.shipments, services.connectivity, services.changes),
  );
  const [note, setNote] = useState('');
  const loaded = state.status === 'success' || state.status === 'offline';

  return (
    <LocalStateScreen
      title={loaded ? state.data.reference : 'Envío'}
      subtitle={loaded ? state.data.customerName : undefined}
      state={state}
      onBack={() => router.back()}
      onRefresh={() => vm.refresh()}
      footer={(s) =>
        s.canAddEvidence ? (
          <Button label="Capturar evidencia" icon="camera" grow onPress={() => router.push(`/shipment/${s.id}/camera`)} />
        ) : null
      }>
      {(s) => (
        <>
          <ChipRow>
            <StatusChip label={s.statusLabel} tone={s.statusTone} />
            <StatusChip label={s.pendingSync ? 'Pendiente de sincronizar' : 'Sincronizado'} tone={s.pendingSync ? 'warning' : 'positive'} />
            {s.incidents > 0 ? <StatusChip label={s.incidents === 1 ? '1 incidencia' : `${s.incidents} incidencias`} tone="danger" /> : null}
            {s.isDemoData ? <StatusChip label="Dato de demostración" /> : null}
          </ChipRow>

          <Card>
            <RouteLine origin={s.origin} destination={s.destination} mode={s.mode} modeLabel={s.modeLabel} />
            <KeyValueGrid
              items={[
                { label: 'Cliente', value: s.customerName },
                { label: 'Modalidad', value: s.modeLabel },
                { label: 'Estado', value: s.statusLabel },
                { label: 'Evidencia', value: s.evidenceCaption },
              ]}
            />
            {s.quoteId ? (
              <Button
                label={s.logistics ? `Ver cotización ${s.logistics.quoteReference}` : 'Ver cotización de origen'}
                icon="quotes"
                variant="ghost"
                onPress={() => router.push(`/quote/${s.quoteId}`)}
              />
            ) : null}
          </Card>

          {s.logistics && (s.logistics.rows.length > 0 || s.logistics.notes) ? (
            <Card>
              <SectionHeader title="Especificación logística" caption={`Acordada en ${s.logistics.quoteReference}. No cambia si se edita la cotización.`} />
              {s.logistics.rows.length > 0 ? <KeyValueGrid items={s.logistics.rows} /> : null}
              {s.logistics.notes ? (
                <View style={styles.notes}>
                  <AppText variant="label" tone="muted">
                    Notas operativas de la cotización
                  </AppText>
                  <AppText>{s.logistics.notes}</AppText>
                </View>
              ) : null}
            </Card>
          ) : null}

          {s.nextStatuses.length > 0 ? (
            <Card>
              <SectionHeader title="Registrar evento" caption="La nota es obligatoria para incidencias." />
              <FormField label="Nota del evento" value={note} onChangeText={setNote} maxLength={280} multiline placeholder="Ej.: Contenedor liberado en aduana" />
              {s.message ? (
                <AppText tone="danger" accessibilityRole="alert">
                  {s.message}
                </AppText>
              ) : null}
              <View style={styles.actions}>
                {s.nextStatuses.map((n) => (
                  <Button
                    key={n.status}
                    label={n.label}
                    compact
                    variant={n.status === 'incident' ? 'danger' : 'secondary'}
                    loading={s.busy}
                    onPress={async () => {
                      if (await vm.changeStatus(n.status, note)) setNote('');
                    }}
                  />
                ))}
              </View>
            </Card>
          ) : null}

          <Card>
            <SectionHeader title="Evidencia fotográfica" caption={s.evidenceCaption} />
            <EvidenceGallery items={s.evidence} />
            <View style={styles.secure}>
              <Icon name="shield" size={14} color={colors.success} />
              <AppText variant="caption" tone="muted" style={styles.flex}>
                Cifradas con AES-256-GCM en el dispositivo; solo se sincronizan sus metadatos.
              </AppText>
            </View>
          </Card>

          <Card>
            <SectionHeader title="Seguimiento" caption="Eventos registrados, del más reciente al más antiguo." />
            <Timeline items={s.events} />
          </Card>
        </>
      )}
    </LocalStateScreen>
  );
}

const styles = StyleSheet.create({
  notes: { gap: spacing.xs },
  flex: { flex: 1 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  emptyGallery: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm },
  gallery: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  photo: { flexGrow: 1, flexBasis: 130, maxWidth: 240, gap: spacing.xs },
  image: { width: '100%', aspectRatio: 4 / 3, borderRadius: radii.md, backgroundColor: colors.elevated },
  placeholder: { alignItems: 'center', justifyContent: 'center', padding: spacing.sm },
  secure: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
});

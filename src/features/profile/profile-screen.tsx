import { useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, View } from 'react-native';

import { useServices } from '@/app-shell/services';
import { useViewModel } from '@/core/use-view-model';
import { AppText } from '@/ui/components/app-text';
import { Wordmark } from '@/ui/components/brand';
import { Button } from '@/ui/components/button';
import { Icon } from '@/ui/components/icon';
import { Card, Row, Section, SectionHeader, StatusChip } from '@/ui/components/layout';
import { MetricCard, MetricGrid } from '@/ui/components/metrics';
import { colors, radii, spacing } from '@/ui/theme';

import { LocalStateScreen } from '../shared/local-state-screen';
import { SYNC_VISUAL } from '../shared/sync-badge';
import { type CheckRow, ProfileViewModel } from './profile-view-model';
import { SessionCard } from './session-card';

function CheckList({ rows }: { readonly rows: readonly CheckRow[] }) {
  return (
    <>
      {rows.map((r, i) => (
        <Row
          key={r.label}
          title={r.label}
          subtitle={r.value}
          last={i === rows.length - 1}
          badge={<StatusChip label={r.status} tone={r.tone} />}
        />
      ))}
    </>
  );
}

export function ProfileScreen() {
  const services = useServices();
  const [state, vm] = useViewModel(
    () =>
      new ProfileViewModel(
        services.outbox,
        services.sync,
        services.local,
        services.storage,
        services.syncServer,
        services.connectivity,
        services.changes,
      ),
  );
  const [showDiagnostics, setShowDiagnostics] = useState(false);

  return (
    <LocalStateScreen
      title="Perfil y seguridad"
      subtitle="Centro de sincronización y protección de datos"
      placement="tab"
      state={state}
      onRefresh={() => {
        vm.refresh();
        vm.syncNow();
      }}>
      {(p) => {
        const visual = SYNC_VISUAL[p.sync.kind];
        return (
          <>
            <Card>
              <View style={styles.syncHead} accessible accessibilityRole="summary" accessibilityLabel={p.sync.description}>
                <View style={[styles.syncIcon, { borderColor: visual.color }]}>
                  {visual.icon ? <Icon name={visual.icon} size={20} color={visual.color} /> : <ActivityIndicator color={visual.color} />}
                </View>
                <View style={styles.flex}>
                  <AppText variant="heading">{p.sync.label}</AppText>
                  <AppText variant="caption" tone="muted">
                    {p.sync.description}
                  </AppText>
                </View>
              </View>
              <Button
                label="Sincronizar ahora"
                icon="sync"
                variant="secondary"
                loading={p.sync.kind === 'syncing'}
                disabled={p.server.url === null}
                onPress={() => vm.syncNow()}
              />
              <AppText variant="caption" tone="muted">
                Última sincronización: {p.lastSync}
              </AppText>
            </Card>

            <SessionCard />

            <MetricGrid>
              <MetricCard label="Pendientes" value={String(p.counts.pending)} icon="clock" tone={p.counts.pending > 0 ? 'warning' : 'default'} />
              <MetricCard label="Fallidas" value={String(p.counts.failed)} icon="warning" tone={p.counts.failed > 0 ? 'danger' : 'default'} />
              <MetricCard label="Conflictos" value={String(p.counts.conflicts)} icon="sync" tone={p.counts.conflicts > 0 ? 'danger' : 'default'} />
            </MetricGrid>

            <Card>
              <SectionHeader title="Servidor de sincronización" />
              <View style={styles.serverRow}>
                <Icon name={p.server.url ? 'server' : 'serverOff'} size={18} color={colors.textMuted} />
                <View style={styles.flex}>
                  <AppText variant="label">{p.server.kind}</AppText>
                  {p.server.url ? (
                    <AppText variant="caption" tone="muted" selectable>
                      {p.server.url}
                    </AppText>
                  ) : null}
                </View>
                <StatusChip label={p.server.reachability} tone={p.server.tone} />
              </View>
              {p.server.help ? (
                <AppText variant="caption" tone="warning">
                  {p.server.help}
                </AppText>
              ) : null}
              {p.lastError ? (
                <AppText variant="caption" tone="danger">
                  Último error: {p.lastError}
                </AppText>
              ) : null}
            </Card>

            {p.message ? (
              <AppText tone="danger" accessibilityRole="alert">
                {p.message}
              </AppText>
            ) : null}

            {p.operations.length > 0 ? (
              <Section title="Cola de operaciones" caption="Cambios locales en orden de envío. Nada se descarta sin su decisión.">
                {p.operations.map((op, i) => (
                  <View key={op.id} style={[styles.op, i < p.operations.length - 1 && styles.divider]}>
                    <View style={styles.opHeader}>
                      <AppText variant="label" style={styles.flex}>
                        {op.title}
                      </AppText>
                      <StatusChip label={op.statusLabel} tone={op.tone} />
                    </View>
                    <AppText variant="caption" tone="muted">
                      {op.detail}
                    </AppText>
                    {op.canRetry ? (
                      <Button label="Reintentar" icon="sync" compact variant="secondary" loading={p.busy} onPress={() => void vm.retry(op.id)} />
                    ) : null}
                    {op.isConflict ? (
                      <View style={styles.actions}>
                        <AppText variant="caption">El servidor tiene una versión distinta. Elija cuál conservar.</AppText>
                        <View style={styles.row}>
                          <Button label="Conservar la mía" compact loading={p.busy} onPress={() => void vm.resolve(op.id, 'keep-local')} />
                          <Button
                            label="Usar la del servidor"
                            compact
                            variant="secondary"
                            loading={p.busy}
                            onPress={() => void vm.resolve(op.id, 'use-server')}
                          />
                        </View>
                      </View>
                    ) : null}
                  </View>
                ))}
              </Section>
            ) : null}

            <Section title="Protección de datos" caption="Valores comprobados en este inicio de la aplicación.">
              <CheckList rows={p.security} />
            </Section>

            <Section title="Sesión">
              <CheckList rows={[p.session]} />
            </Section>

            <Pressable
              onPress={() => setShowDiagnostics((v) => !v)}
              accessibilityRole="button"
              accessibilityState={{ expanded: showDiagnostics }}
              style={styles.diagToggle}>
              <Icon name="eye" size={16} color={colors.primaryAccent} />
              <AppText variant="label" tone="accent" style={styles.flex}>
                {showDiagnostics ? 'Ocultar diagnóstico técnico' : 'Mostrar diagnóstico técnico'}
              </AppText>
              <Icon name="chevronRight" size={14} color={colors.textMuted} style={showDiagnostics ? styles.rotated : undefined} />
            </Pressable>

            {showDiagnostics ? (
              <Section title="Diagnóstico técnico" caption="No incluye claves ni tokens.">
                <CheckList rows={p.diagnostics} />
                {p.ciphertextSample ? (
                  <View style={styles.sample}>
                    <AppText variant="caption" tone="muted">
                      Fragmento de un registro tal como se guarda en SQLite:
                    </AppText>
                    <AppText variant="caption" style={styles.mono} selectable>
                      {p.ciphertextSample}
                    </AppText>
                  </View>
                ) : null}
              </Section>
            ) : null}

            <View style={styles.footer}>
              <Wordmark size={18} />
              <AppText variant="caption" tone="muted" style={styles.center}>
                Entrega académica COP3655. Los datos de demostración son sintéticos. El servidor de sincronización es
                infraestructura de desarrollo en el equipo del desarrollador, no un backend de producción.
              </AppText>
            </View>
          </>
        );
      }}
    </LocalStateScreen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { textAlign: 'center' },
  syncHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  syncIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.elevated,
  },
  serverRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  op: { padding: spacing.lg, gap: spacing.sm },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  opHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  actions: { gap: spacing.sm },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  diagToggle: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 48, paddingHorizontal: spacing.xs },
  rotated: { transform: [{ rotate: '90deg' }] },
  sample: { padding: spacing.lg, gap: spacing.xs },
  mono: {
    fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }),
    backgroundColor: colors.background,
    padding: spacing.sm,
    borderRadius: radii.sm,
  },
  footer: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.lg },
});

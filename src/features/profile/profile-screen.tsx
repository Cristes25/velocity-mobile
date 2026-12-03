import { StyleSheet, View } from 'react-native';

import { useServices } from '@/app-shell/services';
import { useViewModel } from '@/core/use-view-model';
import { AppText } from '@/ui/components/app-text';
import { colors, radii, spacing } from '@/ui/theme';

import { LocalStateScreen } from '../shared/local-state-screen';
import { ProfileViewModel } from './profile-view-model';

function Section({ title, children }: { readonly title: string; readonly children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <AppText variant="title" accessibilityRole="header">
        {title}
      </AppText>
      <View style={styles.card}>{children}</View>
    </View>
  );
}

function Row({ label, value, tone }: { readonly label: string; readonly value: string; readonly tone?: 'danger' | 'positive' }) {
  return (
    <View style={styles.row} accessible accessibilityLabel={`${label}: ${value}`}>
      <AppText tone="muted" style={styles.rowLabel}>
        {label}
      </AppText>
      <AppText variant="label" tone={tone} style={styles.rowValue}>
        {value}
      </AppText>
    </View>
  );
}

export function ProfileScreen() {
  const services = useServices();
  const [state, vm] = useViewModel(
    () => new ProfileViewModel(services.outbox, services.encryption, services.syncServer, services.connectivity),
  );

  return (
    <LocalStateScreen title="Perfil" subtitle="Seguridad y sincronización" state={state} onRefresh={() => vm.refresh()}>
      {(data) => (
        <>
          <Section title="Seguridad del dispositivo">
            {data.security.map((row) => (
              <Row
                key={row.label}
                label={row.label}
                value={row.value}
                tone={row.ok === false ? 'danger' : row.ok ? 'positive' : undefined}
              />
            ))}
          </Section>
          <Section title="Sincronización">
            <Row label="Cambios pendientes" value={String(data.sync.pending)} />
            <Row label="Con error" value={String(data.sync.failed)} tone={data.sync.failed ? 'danger' : undefined} />
            <Row label="En conflicto" value={String(data.sync.conflicts)} tone={data.sync.conflicts ? 'danger' : undefined} />
            <AppText variant="caption" tone="muted">
              {data.syncServer}
            </AppText>
          </Section>
          <AppText variant="caption" tone="muted">
            Velocity · proyecto académico COP3655. Los datos de demostración son sintéticos.
          </AppText>
        </>
      )}
    </LocalStateScreen>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm },
  card: {
    gap: spacing.md,
    padding: spacing.lg,
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md, flexWrap: 'wrap' },
  rowLabel: { flexShrink: 1 },
  rowValue: { textAlign: 'right' },
});

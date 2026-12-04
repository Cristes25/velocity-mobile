import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useServices } from '@/app-shell/services';
import { useViewModel } from '@/core/use-view-model';
import { AppText } from '@/ui/components/app-text';
import { Button } from '@/ui/components/button';
import { FormField } from '@/ui/components/form';
import { Icon } from '@/ui/components/icon';
import { Card, SectionHeader, StatusChip } from '@/ui/components/layout';
import { colors, spacing } from '@/ui/theme';

import { SessionViewModel } from './session-view-model';

/** Sync account: sign-in form or signed-in summary. No network logic here (MVVM). */
export function SessionCard() {
  const services = useServices();
  const [state, vm] = useViewModel(() => new SessionViewModel(services.auth, services.sync, services.syncServer.enabled));
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');

  if (!state.available) return null;

  if (state.signedIn && state.account) {
    return (
      <Card>
        <SectionHeader title="Cuenta de sincronización" />
        <View style={styles.row}>
          <Icon name="person" size={18} color={colors.primaryAccent} />
          <View style={styles.flex}>
            <AppText variant="label">{state.account.displayName}</AppText>
            <AppText variant="caption" tone="muted">
              {state.account.username} · organización {state.account.orgId}
            </AppText>
          </View>
          <StatusChip label="Sesión activa" tone="positive" />
        </View>
        {state.expiresLabel ? (
          <AppText variant="caption" tone="muted">
            La sesión expira el {state.expiresLabel}. Sin conexión puede seguir trabajando con los datos locales.
          </AppText>
        ) : null}
        {state.notice ? <AppText variant="caption" tone="accent">{state.notice}</AppText> : null}
        {state.error ? (
          <AppText variant="caption" tone="danger" accessibilityRole="alert">
            {state.error}
          </AppText>
        ) : null}
        <Button label="Cerrar sesión" variant="ghost" loading={state.busy} onPress={() => void vm.logout()} />
      </Card>
    );
  }

  return (
    <Card>
      <SectionHeader
        title="Iniciar sesión para sincronizar"
        caption="Los datos locales están disponibles sin sesión. La sesión solo se usa para enviar y recibir cambios."
      />
      {state.owner ? (
        <AppText variant="caption" tone="muted">
          Este dispositivo pertenece a {state.owner.username}. Solo esa cuenta puede sincronizar sus cambios pendientes.
        </AppText>
      ) : null}
      <FormField
        label="Usuario"
        value={username}
        onChangeText={setUsername}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="username"
        textContentType="username"
        maxLength={32}
        placeholder={state.owner?.username ?? 'usuario'}
      />
      <FormField
        label="Contraseña"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="current-password"
        textContentType="password"
        maxLength={128}
      />
      {state.notice ? <AppText variant="caption" tone="accent">{state.notice}</AppText> : null}
      {state.error ? (
        <AppText variant="caption" tone="danger" accessibilityRole="alert" accessibilityLiveRegion="polite">
          {state.error}
        </AppText>
      ) : null}
      <Button
        label="Iniciar sesión"
        icon="key"
        loading={state.busy}
        disabled={username.trim().length === 0 || password.length === 0}
        onPress={async () => {
          const name = username.trim() || state.owner?.username || '';
          await vm.login(name, password);
          setPassword('');
        }}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
});

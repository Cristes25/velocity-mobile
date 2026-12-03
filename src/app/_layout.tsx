import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';

import { BootstrapScreen } from '@/app-shell/bootstrap-screen';
import { BootstrapViewModel } from '@/app-shell/bootstrap-view-model';
import { ServicesContext } from '@/app-shell/services';
import { useViewModel } from '@/core/use-view-model';
import { colors } from '@/ui/theme';

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

export default function RootLayout() {
  const [state, vm] = useViewModel(() => new BootstrapViewModel());

  useEffect(() => {
    if (state.status !== 'loading') void SplashScreen.hideAsync().catch(() => undefined);
  }, [state.status]);

  if (state.status !== 'ready') {
    return <BootstrapScreen state={state} onRetry={() => vm.retry()} />;
  }

  return (
    <ServicesContext.Provider value={state.services}>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
        <Stack.Screen name="(tabs)" />
      </Stack>
    </ServicesContext.Provider>
  );
}

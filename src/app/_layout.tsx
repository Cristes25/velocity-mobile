import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';
import { useFonts } from 'expo-font';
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
  // Inter is bundled with the JS (no native rebuild, works in Expo Go). If loading
  // fails the app continues with the platform font instead of blocking startup.
  const [fontsLoaded, fontError] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold });
  const fontsSettled = fontsLoaded || fontError !== null;
  const [state, vm] = useViewModel(() => new BootstrapViewModel());

  useEffect(() => {
    if (fontsSettled && state.status !== 'loading') void SplashScreen.hideAsync().catch(() => undefined);
  }, [fontsSettled, state.status]);

  if (!fontsSettled) return null;

  if (state.status !== 'ready') {
    return (
      <>
        <StatusBar style="light" />
        <BootstrapScreen state={state} onRetry={() => vm.retry()} />
      </>
    );
  }

  return (
    <ServicesContext.Provider value={state.services}>
      <StatusBar style="light" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="quote/new" />
        <Stack.Screen name="quote/[id]/index" />
        <Stack.Screen name="quote/[id]/edit" />
        <Stack.Screen name="quote/[id]/preview" />
        <Stack.Screen name="analytics" />
        <Stack.Screen name="shipment/[id]/index" />
        <Stack.Screen name="shipment/[id]/camera" options={{ presentation: 'fullScreenModal', animation: 'fade' }} />
      </Stack>
    </ServicesContext.Provider>
  );
}

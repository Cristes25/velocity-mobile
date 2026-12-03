import { NativeTabs } from 'expo-router/native-tabs';

import { colors } from '@/ui/theme';

export default function TabsLayout() {
  return (
    <NativeTabs
      backgroundColor={colors.surface}
      indicatorColor={colors.offlineSurface}
      iconColor={{ default: colors.inkMuted, selected: colors.blueAction }}
      labelStyle={{ default: { color: colors.inkMuted }, selected: { color: colors.ink } }}>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>Inicio</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="house" md="home" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="quotes">
        <NativeTabs.Trigger.Label>Cotizaciones</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="doc.text" md="request_quote" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="shipments">
        <NativeTabs.Trigger.Label>Envíos</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="shippingbox" md="local_shipping" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="profile">
        <NativeTabs.Trigger.Label>Perfil</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="person.crop.circle" md="account_circle" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}

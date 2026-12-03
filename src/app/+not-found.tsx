import { router } from 'expo-router';

import { Button } from '@/ui/components/button';
import { Screen } from '@/ui/components/screen';
import { EmptyState } from '@/ui/components/states';

/** Unknown or malformed deep links land here; nothing from the URL is rendered or trusted. */
export default function NotFoundScreen() {
  return (
    <Screen title="Página no disponible">
      <EmptyState title="Enlace no válido" message="El enlace que abrió no corresponde a ninguna sección de Velocity." />
      <Button label="Ir a Inicio" onPress={() => router.replace('/')} />
    </Screen>
  );
}

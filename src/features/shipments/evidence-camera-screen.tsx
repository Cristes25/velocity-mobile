import { CameraView, useCameraPermissions } from 'expo-camera';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useServices } from '@/app-shell/services';
import { useViewModel } from '@/core/use-view-model';
import { AppText } from '@/ui/components/app-text';
import { Button } from '@/ui/components/button';
import { BlockingLoader } from '@/ui/components/states';
import { colors, radii, spacing } from '@/ui/theme';

import { EvidenceCameraViewModel } from './evidence-camera-view-model';

export function EvidenceCameraScreen({ shipmentId }: { readonly shipmentId: string }) {
  const services = useServices();
  const [state, vm] = useViewModel(
    () => new EvidenceCameraViewModel(shipmentId, services.shipments, services.vault, services.newId),
  );
  const [permission, requestPermission] = useCameraPermissions();
  const camera = useRef<CameraView>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (state.status === 'saved') router.back();
  }, [state.status]);

  if (!permission) return <BlockingLoader message="Comprobando permiso de cámara…" />;

  if (!permission.granted) {
    return (
      <SafeAreaView style={styles.permission}>
        <AppText variant="title" accessibilityRole="header">
          Permiso de cámara
        </AppText>
        <AppText tone="muted">
          Velocity usa la cámara solo para fotografiar la evidencia de este envío. La foto se cifra de inmediato y no se
          guarda en la galería.
        </AppText>
        {permission.canAskAgain ? (
          <Button label="Permitir cámara" onPress={() => void requestPermission()} />
        ) : (
          <>
            <AppText tone="danger">El permiso fue denegado. Puede habilitarlo en los ajustes del sistema.</AppText>
            <Button label="Abrir ajustes" variant="secondary" onPress={() => void Linking.openSettings()} />
          </>
        )}
        <Button label="Cancelar" variant="ghost" onPress={() => router.back()} />
      </SafeAreaView>
    );
  }

  const capture = async () => {
    if (!camera.current || state.status !== 'ready') return;
    try {
      const photo = await camera.current.takePictureAsync({ quality: 0.5, exif: false, shutterSound: false });
      if (photo?.uri) await vm.processCapture(photo.uri);
      else vm.captureFailed();
    } catch {
      vm.captureFailed();
    }
  };

  return (
    <View style={styles.root}>
      <CameraView ref={camera} style={StyleSheet.absoluteFill} facing="back" onCameraReady={() => setReady(true)} />
      <SafeAreaView style={styles.overlay} edges={['top', 'bottom']}>
        <View style={styles.top}>
          <Button label="Cerrar" icon="close" variant="secondary" compact onPress={() => router.back()} />
        </View>
        <View style={styles.bottom}>
          {state.status === 'ready' && state.message ? (
            <View style={styles.message} accessibilityRole="alert">
              <AppText>{state.message}</AppText>
            </View>
          ) : null}
          <Button
            label={state.status === 'processing' ? 'Cifrando…' : 'Capturar evidencia'}
            icon="camera"
            loading={state.status === 'processing'}
            disabled={!ready || !vm.isValidTarget}
            onPress={() => void capture()}
          />
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  overlay: { flex: 1, justifyContent: 'space-between', padding: spacing.lg },
  top: { flexDirection: 'row', justifyContent: 'flex-end' },
  bottom: { gap: spacing.md },
  message: { backgroundColor: colors.scrim, padding: spacing.md, borderRadius: radii.md },
  permission: { flex: 1, gap: spacing.lg, padding: spacing.xl, justifyContent: 'center', backgroundColor: colors.background },
});

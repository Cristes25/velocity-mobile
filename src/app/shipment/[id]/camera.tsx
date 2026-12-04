import { useLocalSearchParams } from 'expo-router';

import { EvidenceCameraScreen } from '@/features/shipments/evidence-camera-screen';

export default function EvidenceCameraRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <EvidenceCameraScreen key={String(id)} shipmentId={String(id ?? '')} />;
}

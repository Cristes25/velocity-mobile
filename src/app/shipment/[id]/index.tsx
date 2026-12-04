import { useLocalSearchParams } from 'expo-router';

import { ShipmentDetailScreen } from '@/features/shipments/shipment-detail-screen';

export default function ShipmentDetailRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ShipmentDetailScreen key={String(id)} shipmentId={String(id ?? '')} />;
}

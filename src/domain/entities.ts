import type { Currency } from './money';

export type TransportMode = 'air' | 'sea' | 'land';

export const TRANSPORT_MODE_LABEL: Record<TransportMode, string> = {
  air: 'Aéreo',
  sea: 'Marítimo',
  land: 'Terrestre',
};

export type QuoteStatus = 'draft' | 'sent' | 'accepted' | 'rejected';

export const QUOTE_STATUS_LABEL: Record<QuoteStatus, string> = {
  draft: 'Borrador',
  sent: 'Enviada',
  accepted: 'Aceptada',
  rejected: 'Rechazada',
};

export interface CostItem {
  readonly id: string;
  readonly label: string;
  readonly amountMinor: number;
}

export interface Quote {
  readonly id: string;
  readonly reference: string;
  readonly customerName: string;
  readonly origin: string;
  readonly destination: string;
  readonly mode: TransportMode;
  readonly currency: Currency;
  readonly salePriceMinor: number;
  readonly costItems: readonly CostItem[];
  readonly status: QuoteStatus;
  readonly version: number;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly isDemoData: boolean;
}

export type ShipmentStatus = 'pending' | 'in_transit' | 'at_customs' | 'delivered' | 'incident';

export const SHIPMENT_STATUS_LABEL: Record<ShipmentStatus, string> = {
  pending: 'Pendiente',
  in_transit: 'En tránsito',
  at_customs: 'En aduana',
  delivered: 'Entregado',
  incident: 'Incidencia',
};

export interface Shipment {
  readonly id: string;
  readonly reference: string;
  readonly quoteId: string | null;
  readonly origin: string;
  readonly destination: string;
  readonly mode: TransportMode;
  readonly status: ShipmentStatus;
  readonly version: number;
  readonly updatedAt: string;
  readonly isDemoData: boolean;
}

export type SyncOperationStatus = 'pending' | 'in_flight' | 'failed' | 'conflict';

export interface SyncOperation {
  readonly id: string;
  readonly entity: 'quote' | 'shipment' | 'shipment_event';
  readonly entityId: string;
  readonly kind: 'upsert' | 'delete';
  readonly payload: string;
  readonly baseVersion: number;
  readonly attempts: number;
  readonly status: SyncOperationStatus;
  readonly lastError: string | null;
  readonly createdAt: string;
}

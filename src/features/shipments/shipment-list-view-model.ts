import type { Observable } from '@/core/observable';
import type { ShipmentRepository } from '@/data/repositories/contracts';
import { SHIPMENT_STATUS_LABEL, TRANSPORT_MODE_LABEL } from '@/domain/entities';
import type { ConnectivityState } from '@/infrastructure/network/connectivity-service';

import { LocalDataViewModel } from '../shared/local-data-view-model';

export interface ShipmentListItem {
  readonly id: string;
  readonly reference: string;
  readonly route: string;
  readonly modeLabel: string;
  readonly statusLabel: string;
  readonly hasIncident: boolean;
  readonly isDemoData: boolean;
}

export class ShipmentListViewModel extends LocalDataViewModel<ShipmentListItem[]> {
  constructor(
    private readonly shipments: ShipmentRepository,
    connectivity: Observable<ConnectivityState>,
  ) {
    super(connectivity);
  }

  protected async load(): Promise<ShipmentListItem[]> {
    return (await this.shipments.list()).map((s) => ({
      id: s.id,
      reference: s.reference,
      route: `${s.origin} → ${s.destination}`,
      modeLabel: TRANSPORT_MODE_LABEL[s.mode],
      statusLabel: SHIPMENT_STATUS_LABEL[s.status],
      hasIncident: s.status === 'incident',
      isDemoData: s.isDemoData,
    }));
  }
}

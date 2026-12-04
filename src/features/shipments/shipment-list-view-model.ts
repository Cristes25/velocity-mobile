import type { Observable } from '@/core/observable';
import type { ShipmentRepository } from '@/data/repositories/contracts';
import { SHIPMENT_STATUS_LABEL, type ShipmentStatus, type ServiceLine } from '@/domain/entities';
import { formatRelative } from '@/domain/format';
import type { ConnectivityState } from '@/infrastructure/network/connectivity-service';
import type { PillTone } from '@/ui/components/layout';

import { serviceSummaryLabel } from '@/domain/logistics';
import { LocalDataViewModel } from '../shared/local-data-view-model';

export const SHIPMENT_STATUS_TONE: Record<ShipmentStatus, PillTone> = {
  pending: 'neutral',
  in_transit: 'info',
  at_customs: 'warning',
  delivered: 'positive',
  incident: 'danger',
};

export interface ShipmentListItem {
  readonly id: string;
  readonly reference: string;
  readonly customerName: string;
  readonly origin: string;
  readonly destination: string;
  readonly mode: ServiceLine;
  readonly modeLabel: string;
  readonly photos: number;
  readonly lastEvent: string | null;
  readonly updated: string;
  readonly statusLabel: string;
  readonly statusTone: PillTone;
  readonly isDemoData: boolean;
  readonly pendingSync: boolean;
}

export interface ShipmentListView {
  readonly active: readonly ShipmentListItem[];
  readonly closed: readonly ShipmentListItem[];
}

function latestNote(events: readonly { occurredAt: string; note: string }[]): string | null {
  let latest: { occurredAt: string; note: string } | null = null;
  for (const e of events) if (!latest || e.occurredAt > latest.occurredAt) latest = e;
  return latest?.note ? latest.note : null;
}

export class ShipmentListViewModel extends LocalDataViewModel<ShipmentListView> {
  constructor(
    private readonly shipments: ShipmentRepository,
    connectivity: Observable<ConnectivityState>,
    changes: Observable<number>,
  ) {
    super(connectivity, changes);
  }

  protected async load(): Promise<ShipmentListView> {
    const now = Date.now();
    const items = [...(await this.shipments.list())]
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((s) => ({
        id: s.id,
        reference: s.reference,
        customerName: s.customerName,
        origin: s.origin,
        destination: s.destination,
        mode: s.mode,
        // "Marítimo · FCL" when the quotation had a structured service; never inferred.
        modeLabel: serviceSummaryLabel(s.mode, s.logistics?.service ?? null),
        photos: s.evidence.length,
        lastEvent: latestNote(s.events),
        updated: formatRelative(s.updatedAt, now),
        statusLabel: SHIPMENT_STATUS_LABEL[s.status],
        statusTone: SHIPMENT_STATUS_TONE[s.status],
        isDemoData: s.isDemoData,
        pendingSync: s.version !== s.syncedVersion,
        delivered: s.status === 'delivered',
      }));
    return {
      active: items.filter((i) => !i.delivered),
      closed: items.filter((i) => i.delivered),
    };
  }
}

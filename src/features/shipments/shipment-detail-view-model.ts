import type { Observable } from '@/core/observable';
import { ViewModel } from '@/core/view-model';
import {
  InvalidTransitionError,
  NotFoundError,
  type ShipmentRepository,
} from '@/data/repositories/contracts';
import {
  type EvidenceRef,
  SHIPMENT_STATUS_LABEL,
  type ShipmentStatus,
  type ServiceLine,
  OPERATION_TYPE_LABEL,
  type ShipmentLogistics,
} from '@/domain/entities';
import { serviceSummaryLabel } from '@/domain/logistics';
import { formatDateTime } from '@/domain/format';
import { nextShipmentStatuses } from '@/domain/quote-rules';
import type { ConnectivityState } from '@/infrastructure/network/connectivity-service';
import type { PillTone } from '@/ui/components/layout';

import { LocalDataViewModel } from '../shared/local-data-view-model';
import { SHIPMENT_STATUS_TONE } from './shipment-list-view-model';

const ID_PATTERN = /^[A-Za-z0-9-]{1,64}$/;
const MAX_NOTE = 280;
export const MAX_EVIDENCE = 10;

export interface ShipmentDetailView {
  readonly id: string;
  readonly reference: string;
  readonly customerName: string;
  readonly origin: string;
  readonly destination: string;
  readonly mode: ServiceLine;
  readonly modeLabel: string;
  readonly status: ShipmentStatus;
  readonly statusLabel: string;
  readonly statusTone: PillTone;
  readonly quoteId: string | null;
  /** Logistics agreed in the quotation (snapshot); null for shipments created before Phase 4. */
  readonly logistics: {
    readonly quoteReference: string;
    readonly rows: readonly { label: string; value: string }[];
    readonly notes: string | null;
  } | null;
  readonly events: readonly { id: string; title: string; note: string; when: string; tone: PillTone }[];
  readonly incidents: number;
  readonly evidence: readonly EvidenceRef[];
  readonly evidenceCaption: string;
  readonly canAddEvidence: boolean;
  readonly nextStatuses: readonly { status: ShipmentStatus; label: string }[];
  readonly isDemoData: boolean;
  readonly pendingSync: boolean;
  readonly busy: boolean;
  readonly message: string | null;
}

/** Operational view of the logistics snapshot (internal screen: notes included). */
export function logisticsRows(l: ShipmentLogistics): NonNullable<ShipmentDetailView['logistics']> {
  const rows: { label: string; value: string }[] = [];
  if (l.operationType) rows.push({ label: 'Operación', value: OPERATION_TYPE_LABEL[l.operationType] });
  if (l.incoterm) rows.push({ label: 'Incoterm', value: l.incoterm });
  const specs = Array.isArray(l.specs) ? l.specs.filter((r) => r && typeof r.label === 'string' && typeof r.value === 'string') : [];
  if (l.commodity.trim() && !specs.some((r) => r.label === 'Mercancía')) rows.push({ label: 'Mercancía', value: l.commodity.trim() });
  rows.push(...specs);
  if (l.transitTime.trim() && !specs.some((r) => r.label === 'Tiempo de tránsito estimado')) {
    rows.push({ label: 'Tiempo de tránsito estimado', value: l.transitTime.trim() });
  }
  return { quoteReference: l.quoteReference, rows, notes: l.notes.trim() || null };
}

export class ShipmentDetailViewModel extends LocalDataViewModel<ShipmentDetailView> {
  private busy = false;
  private message: string | null = null;

  constructor(
    private readonly shipmentId: string,
    private readonly shipments: ShipmentRepository,
    connectivity: Observable<ConnectivityState>,
    changes: Observable<number>,
  ) {
    super(connectivity, changes);
  }

  protected describeError(error: unknown) {
    if (error instanceof NotFoundError) return { message: error.message, retryable: false };
    return super.describeError(error);
  }

  protected async load(): Promise<ShipmentDetailView> {
    if (!ID_PATTERN.test(this.shipmentId)) throw new NotFoundError('El envío solicitado');
    const s = await this.shipments.getById(this.shipmentId);
    if (!s) throw new NotFoundError('El envío');
    return {
      id: s.id,
      reference: s.reference,
      customerName: s.customerName,
      origin: s.origin,
      destination: s.destination,
      mode: s.mode,
      modeLabel: serviceSummaryLabel(s.mode, s.logistics?.service ?? null),
      status: s.status,
      statusLabel: SHIPMENT_STATUS_LABEL[s.status],
      statusTone: SHIPMENT_STATUS_TONE[s.status],
      quoteId: s.quoteId,
      logistics: s.logistics ? logisticsRows(s.logistics) : null,
      events: [...s.events]
        .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
        .map((e) => ({
          id: e.id,
          title: SHIPMENT_STATUS_LABEL[e.status],
          note: e.note,
          when: formatDateTime(e.occurredAt),
          tone: SHIPMENT_STATUS_TONE[e.status],
        })),
      incidents: s.events.filter((e) => e.status === 'incident').length,
      evidence: s.evidence,
      evidenceCaption: `${s.evidence.length} de ${MAX_EVIDENCE} fotografías`,
      canAddEvidence: s.evidence.length < MAX_EVIDENCE,
      nextStatuses: nextShipmentStatuses(s.status).map((st) => ({ status: st, label: SHIPMENT_STATUS_LABEL[st] })),
      isDemoData: s.isDemoData,
      pendingSync: s.version !== s.syncedVersion,
      busy: this.busy,
      message: this.message,
    };
  }

  /** Returns true when the change was stored (the view then clears its note input). */
  async changeStatus(status: ShipmentStatus, note: string): Promise<boolean> {
    if (this.busy) return false;
    const trimmed = note.trim();
    if (trimmed.length > MAX_NOTE) {
      this.message = `La nota admite hasta ${MAX_NOTE} caracteres.`;
      this.refresh();
      return false;
    }
    if (status === 'incident' && trimmed.length === 0) {
      this.message = 'Describa la incidencia en la nota.';
      this.refresh();
      return false;
    }
    this.busy = true;
    this.message = null;
    this.refresh();
    let ok = false;
    try {
      await this.shipments.changeStatus(this.shipmentId, status, trimmed);
      ok = true;
    } catch (error) {
      this.message =
        error instanceof InvalidTransitionError || error instanceof NotFoundError ? error.message : 'No se pudo registrar el cambio.';
    } finally {
      this.busy = false;
      if (this.isAttached) this.refresh();
    }
    return ok;
  }
}

export interface EvidencePhoto {
  readonly id: string;
  readonly caption: string;
  readonly uri: string | null;
  readonly error: boolean;
}

interface VaultReader {
  readAsDataUri(id: string, mimeType?: string): Promise<string>;
}

/**
 * Decrypts evidence photos on demand into memory only (data URIs, never files).
 * Decrypted images are dropped when the screen is popped.
 */
export class EvidenceGalleryViewModel extends ViewModel<readonly EvidencePhoto[]> {
  private cache = new Map<string, string>();
  private failed = new Set<string>();
  private refs: readonly EvidenceRef[] = [];

  constructor(private readonly vault: VaultReader) {
    super([]);
  }

  protected onAttach(): void {
    this.track(() => {
      this.cache.clear();
      this.failed.clear();
    });
  }

  setItems(refs: readonly EvidenceRef[]): void {
    const same = refs.length === this.refs.length && refs.every((r, i) => r.id === this.refs[i]?.id);
    if (same) return;
    this.refs = refs;
    this.publish();
    void this.decryptMissing();
  }

  private publish(): void {
    this.emit(
      this.refs.map((r) => ({
        id: r.id,
        caption: `${formatDateTime(r.capturedAt)} · ${Math.max(1, Math.round(r.sizeBytes / 1024))} KB cifrados`,
        uri: this.cache.get(r.id) ?? null,
        error: this.failed.has(r.id),
      })),
    );
  }

  private async decryptMissing(): Promise<void> {
    const run = this.beginRun();
    for (const ref of this.refs) {
      if (this.cache.has(ref.id) || this.failed.has(ref.id)) continue;
      try {
        const uri = await this.vault.readAsDataUri(ref.id, ref.mimeType);
        if (!run.isCurrent()) return;
        this.cache.set(ref.id, uri);
      } catch {
        if (!run.isCurrent()) return;
        // Missing on this device (e.g. synced from another one) or tampered.
        this.failed.add(ref.id);
      }
      this.publish();
    }
  }
}

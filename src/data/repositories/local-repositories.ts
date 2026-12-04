import type { EvidenceRef, Quote, QuoteStatus, Shipment, ShipmentStatus, SyncOperation } from '@/domain/entities';
import { SHIPMENT_STATUS_LABEL } from '@/domain/entities';
import {
  canEditQuote,
  makeReference,
  nextQuoteStatuses,
  normalizeDraft,
  normalizeQuote,
  nextShipmentStatuses,
  type QuoteDraft,
  type ValidQuoteInput,
} from '@/domain/quote-rules';
import { validateForIssue } from '@/domain/quote-validation';
import { shipmentIdForQuote, shipmentLogisticsFromQuote } from '@/domain/shipment-conversion';

import type { LocalStore } from '../local-store';
import {
  type DraftRepository,
  InvalidTransitionError,
  NotFoundError,
  QuoteValidationError,
  type OutboxRepository,
  type OutboxStats,
  type QuoteRepository,
  type ShipmentRepository,
} from './contracts';

const ID_PATTERN = /^[A-Za-z0-9-]{1,64}$/;

/** Ids arrive from routes / deep links: validate before touching storage. */
export function assertValidId(id: string): void {
  if (!ID_PATTERN.test(id)) throw new NotFoundError('El registro solicitado');
}

function assertIssuable(quote: Quote): void {
  const result = validateForIssue(normalizeQuote(quote));
  if (!result.ok) throw new QuoteValidationError(result.errors);
}

class AlreadyConverted extends Error {
  constructor(readonly shipment: Shipment) {
    super('El envío de esta cotización ya existe.');
  }
}

function cleanNote(note: string): string {
  return note.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 200);
}

export class LocalQuoteRepository implements QuoteRepository {
  constructor(private readonly local: LocalStore) {}

  /** Reads upgrade older payloads on the fly (non-destructive; stored data is untouched). */
  async list(): Promise<Quote[]> {
    return (await this.local.listEntities<Quote>('quote')).items.map(normalizeQuote);
  }

  async getById(id: string): Promise<Quote | null> {
    assertValidId(id);
    const quote = await this.local.getEntity<Quote>('quote', id);
    return quote ? normalizeQuote(quote) : null;
  }

  create(input: ValidQuoteInput): Promise<Quote> {
    return this.local.commit<Quote>('quote', null, () => {
      const id = this.local.newId();
      const now = this.local.clock.now();
      return {
        id,
        reference: makeReference('COT', id),
        ...input,
        status: 'draft',
        version: 1,
        syncedVersion: 0,
        createdAt: now,
        updatedAt: now,
        isDemoData: false,
      };
    });
  }

  update(id: string, input: ValidQuoteInput): Promise<Quote> {
    assertValidId(id);
    return this.local.commit<Quote>('quote', id, (current) => {
      if (!current) throw new NotFoundError('La cotización');
      if (!canEditQuote(current.status)) {
        throw new InvalidTransitionError('Solo se pueden editar cotizaciones en borrador.');
      }
      return { ...current, ...input, version: current.version + 1, updatedAt: this.local.clock.now() };
    });
  }

  changeStatus(id: string, status: QuoteStatus): Promise<Quote> {
    assertValidId(id);
    return this.local.commit<Quote>('quote', id, (current) => {
      if (!current) throw new NotFoundError('La cotización');
      if (!nextQuoteStatuses(current.status).includes(status)) {
        throw new InvalidTransitionError('Ese cambio de estado no está permitido.');
      }
      // Stricter validation before commercial issuance (and on acceptance, since
      // the data may have been edited on another device and synced).
      if (status === 'sent' || status === 'accepted') assertIssuable(current);
      return { ...current, status, version: current.version + 1, updatedAt: this.local.clock.now() };
    });
  }
}

export class LocalShipmentRepository implements ShipmentRepository {
  constructor(private readonly local: LocalStore) {}

  async list(): Promise<Shipment[]> {
    return (await this.local.listEntities<Shipment>('shipment')).items;
  }

  getById(id: string): Promise<Shipment | null> {
    assertValidId(id);
    return this.local.getEntity<Shipment>('shipment', id);
  }

  /** In-flight conversions: a second tap while the first is running gets the same promise. */
  private readonly converting = new Map<string, Promise<Shipment>>();

  /**
   * Creates the shipment of an accepted quotation, at most once (see
   * domain/shipment-conversion.ts): deterministic id, duplicate check inside
   * the exclusive transaction, and de-duplication of concurrent calls.
   */
  createFromQuote(quoteId: string): Promise<Shipment> {
    assertValidId(quoteId);
    const inFlight = this.converting.get(quoteId);
    if (inFlight) return inFlight;
    const run = this.convert(quoteId).finally(() => this.converting.delete(quoteId));
    this.converting.set(quoteId, run);
    return run;
  }

  private async convert(quoteId: string): Promise<Shipment> {
    // Shipments created before Phase 4 have random ids: find them by their quote link.
    const existing = (await this.list()).find((s) => s.quoteId === quoteId);
    if (existing) return existing;
    const id = shipmentIdForQuote(quoteId);
    try {
      return await this.local.commit<Shipment>('shipment', id, async (current, txn) => {
        if (current) throw new AlreadyConverted(current); // rolls the transaction back
        return this.buildShipment(quoteId, id, txn);
      });
    } catch (error) {
      if (error instanceof AlreadyConverted) return error.shipment;
      throw error;
    }
  }

  private async buildShipment(quoteId: string, id: string, txn: Parameters<LocalStore['getEntity']>[2]): Promise<Shipment> {
    const quote = await this.local.getEntity<Quote>('quote', quoteId, txn);
    if (!quote) throw new NotFoundError('La cotización');
    if (quote.status !== 'accepted') {
      throw new InvalidTransitionError('Solo una cotización aceptada puede generar un envío.');
    }
    assertIssuable(quote);
    const now = this.local.clock.now();
    return {
      id,
      // Same suffix as the quotation reference (COT-7F3A9C → ENV-7F3A9C) for traceability.
      reference: makeReference('ENV', quoteId),
      quoteId,
      customerName: quote.customerName,
      origin: quote.origin,
      destination: quote.destination,
      mode: quote.mode,
      logistics: shipmentLogisticsFromQuote(quote),
      status: 'pending',
      events: [{ id: this.local.newId(), status: 'pending', note: `Creado desde ${quote.reference}`, occurredAt: now }],
      evidence: [],
      version: 1,
      syncedVersion: 0,
      updatedAt: now,
      isDemoData: quote.isDemoData,
    };
  }

  changeStatus(id: string, status: ShipmentStatus, note: string): Promise<Shipment> {
    assertValidId(id);
    return this.local.commit<Shipment>('shipment', id, (current) => {
      if (!current) throw new NotFoundError('El envío');
      if (!nextShipmentStatuses(current.status).includes(status)) {
        throw new InvalidTransitionError(
          `No se puede pasar de ${SHIPMENT_STATUS_LABEL[current.status]} a ${SHIPMENT_STATUS_LABEL[status]}.`,
        );
      }
      const now = this.local.clock.now();
      return {
        ...current,
        status,
        events: [...current.events, { id: this.local.newId(), status, note: cleanNote(note), occurredAt: now }],
        version: current.version + 1,
        updatedAt: now,
      };
    });
  }

  addEvidence(id: string, evidence: EvidenceRef): Promise<Shipment> {
    assertValidId(id);
    return this.local.commit<Shipment>('shipment', id, (current) => {
      if (!current) throw new NotFoundError('El envío');
      if (current.evidence.length >= 10) {
        throw new InvalidTransitionError('Cada envío admite hasta 10 fotografías de evidencia.');
      }
      return {
        ...current,
        evidence: [...current.evidence, evidence],
        version: current.version + 1,
        updatedAt: this.local.clock.now(),
      };
    });
  }
}

export class LocalOutboxRepository implements OutboxRepository {
  constructor(private readonly local: LocalStore) {}

  async list(): Promise<SyncOperation[]> {
    return (await this.local.listOperations()).items;
  }

  stats(): Promise<OutboxStats> {
    return this.local.operationCounts();
  }
}

export class LocalDraftRepository implements DraftRepository {
  constructor(private readonly local: LocalStore) {}

  /** Drafts saved by the previous editor format are upgraded without losing typed values. */
  async load(key: string): Promise<{ draft: QuoteDraft; upgraded: boolean } | null> {
    assertValidId(key);
    const raw = await this.local.loadDraft<unknown>(key);
    return normalizeDraft(raw, this.local.newId);
  }

  save(key: string, draft: QuoteDraft): Promise<void> {
    assertValidId(key);
    return this.local.saveDraft(key, draft);
  }

  clear(key: string): Promise<void> {
    assertValidId(key);
    return this.local.clearDraft(key);
  }
}

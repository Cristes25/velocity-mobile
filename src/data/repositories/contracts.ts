import type {
  EvidenceRef,
  Quote,
  QuoteStatus,
  Shipment,
  ShipmentStatus,
  SyncOperation,
} from '@/domain/entities';
import type { QuoteDraft, ValidQuoteInput } from '@/domain/quote-rules';

/**
 * Repository contracts. ViewModels depend on these interfaces only; local
 * (SecureStore) and remote (sync server) sources are coordinated behind them.
 * Reads are always local-first; every write is queued for synchronization.
 */
export interface QuoteRepository {
  list(): Promise<Quote[]>;
  getById(id: string): Promise<Quote | null>;
  create(input: ValidQuoteInput): Promise<Quote>;
  update(id: string, input: ValidQuoteInput): Promise<Quote>;
  changeStatus(id: string, status: QuoteStatus): Promise<Quote>;
}

export interface ShipmentRepository {
  list(): Promise<Shipment[]>;
  getById(id: string): Promise<Shipment | null>;
  createFromQuote(quoteId: string): Promise<Shipment>;
  changeStatus(id: string, status: ShipmentStatus, note: string): Promise<Shipment>;
  addEvidence(id: string, evidence: EvidenceRef): Promise<Shipment>;
}

export interface OutboxStats {
  readonly pending: number;
  readonly failed: number;
  readonly conflicts: number;
  readonly oldestPendingAt: string | null;
}

export interface OutboxRepository {
  stats(): Promise<OutboxStats>;
  list(): Promise<SyncOperation[]>;
}

/** Unsaved form state, protected like any other commercial data. */
export interface DraftRepository {
  load(key: string): Promise<{ draft: QuoteDraft; upgraded: boolean } | null>;
  save(key: string, draft: QuoteDraft): Promise<void>;
  clear(key: string): Promise<void>;
}

export class NotFoundError extends Error {
  constructor(what: string) {
    super(`${what} no existe en este dispositivo.`);
    this.name = 'NotFoundError';
  }
}

export class InvalidTransitionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidTransitionError';
  }
}

/**
 * The quote is not complete enough for commercial issuance or for conversion
 * to a shipment. Subclass of InvalidTransitionError so existing screens show
 * its (Spanish) message without changes.
 */
export class QuoteValidationError extends InvalidTransitionError {
  constructor(readonly issues: readonly { readonly path: string; readonly message: string }[]) {
    const first = issues.slice(0, 2).map((i) => i.message).join(' ');
    super(`No se puede emitir la cotización: ${first}${issues.length > 2 ? ` (y ${issues.length - 2} más)` : ''}`);
    this.name = 'QuoteValidationError';
  }
}

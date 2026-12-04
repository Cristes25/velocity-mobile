import type { BillingUnit } from './charges';
import type { QuoteService } from './logistics';
import type { Currency, ExchangeRate } from './money';

/** Physical transportation mode. */
export type TransportMode = 'air' | 'sea' | 'land' | 'local';

export const TRANSPORT_MODES: readonly TransportMode[] = ['air', 'sea', 'land', 'local'];

export const TRANSPORT_MODE_LABEL: Record<TransportMode, string> = {
  air: 'Aéreo',
  sea: 'Marítimo',
  land: 'Terrestre',
  local: 'Local',
};

/**
 * Primary line of business of a quote or shipment: a transportation mode, or
 * `customs` for customs-brokerage-only work (no freight mode is forced).
 * Combined freight + customs keeps the freight mode here and carries the
 * customs spec in `Quote.service.customs`.
 */
export type ServiceLine = TransportMode | 'customs';

export const SERVICE_LINES: readonly ServiceLine[] = [...TRANSPORT_MODES, 'customs'];

export const SERVICE_LINE_LABEL: Record<ServiceLine, string> = { ...TRANSPORT_MODE_LABEL, customs: 'Aduana' };

export function isServiceLine(value: unknown): value is ServiceLine {
  return typeof value === 'string' && (SERVICE_LINES as readonly string[]).includes(value);
}

export type QuoteStatus = 'draft' | 'sent' | 'accepted' | 'rejected';

export const QUOTE_STATUS_LABEL: Record<QuoteStatus, string> = {
  draft: 'Borrador',
  sent: 'Enviada',
  accepted: 'Aceptada',
  rejected: 'Rechazada',
};

/**
 * Charge categories. The six original values are kept (stored data uses them);
 * Phase 3 adds storage, surcharges, insurance and taxes. Labels follow the
 * standard catalog (domain/charge-catalog.ts): "other" is "Cargos adicionales".
 */
export type ChargeCategory =
  | 'freight'
  | 'origin'
  | 'destination'
  | 'customs'
  | 'local_transport'
  | 'storage'
  | 'surcharge'
  | 'insurance'
  | 'taxes'
  | 'other';

/** Presentation order of charge categories (internal editor and commercial PDF). */
export const CHARGE_CATEGORIES: readonly ChargeCategory[] = [
  'origin',
  'freight',
  'destination',
  'customs',
  'local_transport',
  'storage',
  'surcharge',
  'insurance',
  'taxes',
  'other',
];

export const CHARGE_CATEGORY_LABEL: Record<ChargeCategory, string> = {
  freight: 'Flete',
  origin: 'Cargos de origen',
  destination: 'Cargos de destino',
  customs: 'Agenciamiento aduanal',
  local_transport: 'Transporte interno',
  storage: 'Almacenaje',
  surcharge: 'Recargos',
  insurance: 'Seguros',
  taxes: 'Impuestos y derechos',
  other: 'Cargos adicionales',
};

/**
 * One charge line.
 *
 * Totals (always present, in the line currency, minor units):
 * - `amountMinor` — INTERNAL total cost (never shown to clients).
 * - `saleMinor`   — total price offered to the client for this line.
 *
 * Pricing model v2 (optional; absent on lines created before Phase 2):
 * `unit`, `quantityMilli`, `unitCostMinor`, `unitSaleMinor`, `currency`,
 * `conceptId`. When present, the totals are DERIVED: total = quantity × unit
 * price (see pricing.ts). A line without them is read as a fixed charge with
 * quantity 1 whose unit price equals its stored total, so historical results
 * never change. Quotes created before Quote Studio also lack `category` and
 * `saleMinor` (see normalizeQuote / priceQuote).
 */
export interface CostItem {
  readonly id: string;
  readonly label: string;
  readonly amountMinor: number;
  readonly category?: ChargeCategory;
  readonly saleMinor?: number;
  /** Optional catalog concept identifier (no catalog tariffs are bundled). */
  readonly conceptId?: string | null;
  readonly unit?: BillingUnit;
  /** Quantity in thousandths (2.5 → 2500). */
  readonly quantityMilli?: number;
  readonly unitCostMinor?: number;
  readonly unitSaleMinor?: number;
  /** Line currency; absent = the quote currency. */
  readonly currency?: Currency;
}

export type OperationType = 'import' | 'export' | 'local';

export const OPERATION_TYPE_LABEL: Record<OperationType, string> = {
  import: 'Importación',
  export: 'Exportación',
  local: 'Movimiento local',
};

export type PaymentTerms = 'prepaid' | 'collect';

export const PAYMENT_TERMS_LABEL: Record<PaymentTerms, string> = { prepaid: 'Prepaid', collect: 'Collect' };

export const INCOTERMS = ['EXW', 'FCA', 'FAS', 'FOB', 'CFR', 'CIF', 'CPT', 'CIP', 'DAP', 'DPU', 'DDP'] as const;
export type Incoterm = (typeof INCOTERMS)[number];

/** Commercial / logistics specification of a quote. Every field is optional. */
export interface QuoteDetails {
  readonly contactName: string;
  readonly salesExecutive: string;
  /** ISO date (YYYY-MM-DD). */
  readonly issueDate: string | null;
  readonly validUntil: string | null;
  readonly operationType: OperationType | null;
  readonly incoterm: Incoterm | null;
  readonly paymentTerms: PaymentTerms | null;
  readonly equipment: string;
  readonly transitTime: string;
  readonly commodity: string;
  readonly pieces: number | null;
  readonly packageType: string;
  readonly weightKg: number | null;
  readonly volumeM3: number | null;
  readonly dimensions: string;
  readonly freeDays: number | null;
  /** Conditions printed for the client. Internal notes stay in Quote.notes. */
  readonly terms: string;
}

export const EMPTY_QUOTE_DETAILS: QuoteDetails = {
  contactName: '',
  salesExecutive: '',
  issueDate: null,
  validUntil: null,
  operationType: null,
  incoterm: null,
  paymentTerms: null,
  equipment: '',
  transitTime: '',
  commodity: '',
  pieces: null,
  packageType: '',
  weightKg: null,
  volumeM3: null,
  dimensions: '',
  freeDays: null,
  terms: '',
};

/**
 * `version` increases by one on every local change. `syncedVersion` is the last
 * version acknowledged by the sync server (0 = never synced). They differ while
 * a change is pending in the outbox.
 */
export interface Versioned {
  readonly version: number;
  readonly syncedVersion: number;
}

export interface Quote extends Versioned {
  readonly id: string;
  readonly reference: string;
  readonly customerName: string;
  readonly origin: string;
  readonly destination: string;
  readonly mode: ServiceLine;
  /** Quote currency. Lines in another currency require `exchangeRate`. */
  readonly currency: Currency;
  /**
   * Stored summary: total sale in the quote currency (foreign lines converted
   * with `exchangeRate`). For quotes created before per-line sale prices it is
   * the only sale figure and remains authoritative.
   */
  readonly salePriceMinor: number;
  readonly costItems: readonly CostItem[];
  readonly status: QuoteStatus;
  /** Internal notes (never exported to the client). */
  readonly notes: string;
  /** Absent in quotes created before Quote Studio; use normalizeQuote(). */
  readonly details?: QuoteDetails;
  /**
   * Structured service specification (Phase 2). Absent/null = not specified:
   * legacy quotes are NEVER given an inferred service type.
   */
  readonly service?: QuoteService | null;
  /** User-entered, dated, sourced rate used only for lines in the other currency. */
  readonly exchangeRate?: ExchangeRate | null;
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

export interface ShipmentEvent {
  readonly id: string;
  readonly status: ShipmentStatus;
  readonly note: string;
  readonly occurredAt: string;
}

/** Metadata only: the photo itself stays encrypted on the device (AES-GCM vault). */
export interface EvidenceRef {
  readonly id: string;
  readonly capturedAt: string;
  readonly sizeBytes: number;
  readonly mimeType: string;
}

/**
 * Logistics data copied from the accepted quotation when the shipment is
 * created (Phase 4). It is a SNAPSHOT: later edits of the quotation do not
 * change an operation already in progress. Commercial figures (costs, prices,
 * margin) are deliberately not copied.
 */
export interface ShipmentLogistics {
  readonly quoteReference: string;
  readonly service: QuoteService | null;
  readonly incoterm: Incoterm | null;
  readonly operationType: OperationType | null;
  readonly commodity: string;
  readonly transitTime: string;
  /** Specification rows as agreed (also covers quotes without a structured service). */
  readonly specs: readonly { readonly label: string; readonly value: string }[];
  /** Operational notes from the quotation (internal; never exported to the client). */
  readonly notes: string;
}

export interface Shipment extends Versioned {
  readonly id: string;
  readonly reference: string;
  readonly quoteId: string | null;
  readonly customerName: string;
  readonly origin: string;
  readonly destination: string;
  readonly mode: ServiceLine;
  /** Absent on shipments created before Phase 4. */
  readonly logistics?: ShipmentLogistics | null;
  readonly status: ShipmentStatus;
  readonly events: readonly ShipmentEvent[];
  readonly evidence: readonly EvidenceRef[];
  readonly updatedAt: string;
  readonly isDemoData: boolean;
}

export type SyncEntity = 'quote' | 'shipment';

export type SyncOperationStatus = 'pending' | 'failed' | 'conflict';

export interface SyncOperation {
  /** UUID; doubles as the Idempotency-Key sent to the server. */
  readonly id: string;
  readonly entity: SyncEntity;
  readonly entityId: string;
  /** Full snapshot of the entity after the change (write-ahead log payload). */
  readonly payload: Quote | Shipment;
  /** Version the server is expected to hold before applying this change. */
  readonly baseVersion: number;
  readonly attempts: number;
  readonly status: SyncOperationStatus;
  readonly lastError: string | null;
  readonly createdAt: string;
  readonly nextAttemptAt: string | null;
}

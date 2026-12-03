import type { Quote, Shipment } from '@/domain/entities';

/**
 * Repository contracts. ViewModels depend on these interfaces only; local
 * (SQLCipher) and remote (sync server) sources are coordinated behind them.
 * Reads are always local-first.
 */
export interface QuoteRepository {
  list(): Promise<Quote[]>;
  getById(id: string): Promise<Quote | null>;
}

export interface ShipmentRepository {
  list(): Promise<Shipment[]>;
  getById(id: string): Promise<Shipment | null>;
}

export interface OutboxStats {
  readonly pending: number;
  readonly failed: number;
  readonly conflicts: number;
  readonly oldestPendingAt: string | null;
}

export interface OutboxRepository {
  stats(): Promise<OutboxStats>;
}

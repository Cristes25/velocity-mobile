import type { SQLiteDatabase } from 'expo-sqlite';

import type {
  CostItem,
  Quote,
  QuoteStatus,
  Shipment,
  ShipmentStatus,
  TransportMode,
} from '@/domain/entities';
import { isCurrency } from '@/domain/money';

import type { OutboxRepository, OutboxStats, QuoteRepository, ShipmentRepository } from './contracts';

interface QuoteRow {
  id: string;
  reference: string;
  customer_name: string;
  origin: string;
  destination: string;
  mode: string;
  currency: string;
  sale_price_minor: number;
  status: string;
  version: number;
  created_at: string;
  updated_at: string;
  is_demo_data: number;
}

interface CostItemRow {
  id: string;
  quote_id: string;
  label: string;
  amount_minor: number;
}

interface ShipmentRow {
  id: string;
  reference: string;
  quote_id: string | null;
  origin: string;
  destination: string;
  mode: string;
  status: string;
  version: number;
  updated_at: string;
  is_demo_data: number;
}

function toQuote(row: QuoteRow, items: CostItem[]): Quote {
  if (!isCurrency(row.currency)) throw new Error(`Moneda desconocida en cotización ${row.id}.`);
  return {
    id: row.id,
    reference: row.reference,
    customerName: row.customer_name,
    origin: row.origin,
    destination: row.destination,
    mode: row.mode as TransportMode, // guarded by CHECK constraint
    currency: row.currency,
    salePriceMinor: row.sale_price_minor,
    costItems: items,
    status: row.status as QuoteStatus, // guarded by CHECK constraint
    version: row.version,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    isDemoData: row.is_demo_data === 1,
  };
}

function toShipment(row: ShipmentRow): Shipment {
  return {
    id: row.id,
    reference: row.reference,
    quoteId: row.quote_id,
    origin: row.origin,
    destination: row.destination,
    mode: row.mode as TransportMode,
    status: row.status as ShipmentStatus,
    version: row.version,
    updatedAt: row.updated_at,
    isDemoData: row.is_demo_data === 1,
  };
}

export class SqliteQuoteRepository implements QuoteRepository {
  constructor(private readonly db: SQLiteDatabase) {}

  async list(): Promise<Quote[]> {
    const rows = await this.db.getAllAsync<QuoteRow>('SELECT * FROM quotes ORDER BY updated_at DESC');
    const items = await this.db.getAllAsync<CostItemRow>(
      'SELECT id, quote_id, label, amount_minor FROM quote_cost_items ORDER BY position',
    );
    const byQuote = new Map<string, CostItem[]>();
    for (const item of items) {
      const list = byQuote.get(item.quote_id) ?? [];
      list.push({ id: item.id, label: item.label, amountMinor: item.amount_minor });
      byQuote.set(item.quote_id, list);
    }
    return rows.map((row) => toQuote(row, byQuote.get(row.id) ?? []));
  }

  async getById(id: string): Promise<Quote | null> {
    const row = await this.db.getFirstAsync<QuoteRow>('SELECT * FROM quotes WHERE id = ?', id);
    if (!row) return null;
    const items = await this.db.getAllAsync<CostItemRow>(
      'SELECT id, quote_id, label, amount_minor FROM quote_cost_items WHERE quote_id = ? ORDER BY position',
      id,
    );
    return toQuote(
      row,
      items.map((i) => ({ id: i.id, label: i.label, amountMinor: i.amount_minor })),
    );
  }
}

export class SqliteShipmentRepository implements ShipmentRepository {
  constructor(private readonly db: SQLiteDatabase) {}

  async list(): Promise<Shipment[]> {
    const rows = await this.db.getAllAsync<ShipmentRow>('SELECT * FROM shipments ORDER BY updated_at DESC');
    return rows.map(toShipment);
  }

  async getById(id: string): Promise<Shipment | null> {
    const row = await this.db.getFirstAsync<ShipmentRow>('SELECT * FROM shipments WHERE id = ?', id);
    return row ? toShipment(row) : null;
  }
}

export class SqliteOutboxRepository implements OutboxRepository {
  constructor(private readonly db: SQLiteDatabase) {}

  async stats(): Promise<OutboxStats> {
    const row = await this.db.getFirstAsync<{
      pending: number | null;
      failed: number | null;
      conflicts: number | null;
      oldest: string | null;
    }>(
      `SELECT
         SUM(CASE WHEN status IN ('pending','in_flight') THEN 1 ELSE 0 END) AS pending,
         SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed,
         SUM(CASE WHEN status = 'conflict' THEN 1 ELSE 0 END) AS conflicts,
         MIN(CASE WHEN status IN ('pending','in_flight') THEN created_at END) AS oldest
       FROM sync_outbox`,
    );
    return {
      pending: row?.pending ?? 0,
      failed: row?.failed ?? 0,
      conflicts: row?.conflicts ?? 0,
      oldestPendingAt: row?.oldest ?? null,
    };
  }
}

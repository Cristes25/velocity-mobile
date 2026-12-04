import { quoteSpecRows } from './commercial-quote';
import type { Quote, ShipmentLogistics } from './entities';
import { normalizeQuote } from './quote-rules';

/**
 * Quotation → shipment conversion (Phase 4).
 *
 * The shipment id is DERIVED from the quotation id, so the same accepted
 * quotation always produces the same shipment record:
 * - repeated taps / concurrent calls on one device find the existing record
 *   (checked inside the exclusive transaction);
 * - a sync retry re-sends the same operation id (idempotent on the server);
 * - two devices converting the same quotation write the SAME record id, so
 *   the server answers with a version conflict instead of storing a duplicate.
 * Quote ids are UUIDs (36 chars); the prefix keeps the id within 64 chars.
 */
export function shipmentIdForQuote(quoteId: string): string {
  return `s-${quoteId}`.slice(0, 64);
}

/** Logistics snapshot copied to the shipment. No costs, prices or margins. */
export function shipmentLogisticsFromQuote(input: Quote): ShipmentLogistics {
  const q = normalizeQuote(input);
  const d = q.details!;
  return {
    quoteReference: q.reference,
    service: q.service ?? null,
    incoterm: d.incoterm,
    operationType: d.operationType,
    commodity: d.commodity,
    transitTime: d.transitTime,
    specs: quoteSpecRows(q),
    notes: q.notes,
  };
}

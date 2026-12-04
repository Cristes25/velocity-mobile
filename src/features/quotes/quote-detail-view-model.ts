import type { Observable } from '@/core/observable';
import {
  InvalidTransitionError,
  NotFoundError,
  type QuoteRepository,
  type ShipmentRepository,
} from '@/data/repositories/contracts';
import { type CommercialQuote, toCommercialQuote } from '@/domain/commercial-quote';
import { CHARGE_CATEGORY_LABEL, QUOTE_STATUS_LABEL, type QuoteStatus, type ServiceLine } from '@/domain/entities';
import { managuaToday, type Validity, validityForStatus } from '@/domain/dates';
import { formatDateTime } from '@/domain/format';
import { BILLING_UNIT_RULES } from '@/domain/charges';
import { serviceSummaryLabel } from '@/domain/logistics';
import { formatMoney, formatQuantity } from '@/domain/money';
import { formatPercentBps, priceQuote } from '@/domain/pricing';
import { canEditQuote, nextQuoteStatuses } from '@/domain/quote-rules';
import type { ConnectivityState } from '@/infrastructure/network/connectivity-service';
import type { PillTone } from '@/ui/components/layout';

import { LocalDataViewModel } from '../shared/local-data-view-model';
import { QUOTE_STATUS_TONE } from './quote-list-view-model';

const ID_PATTERN = /^[A-Za-z0-9-]{1,64}$/;

const ACTION_LABEL: Record<QuoteStatus, string> = {
  draft: 'Volver a borrador',
  sent: 'Marcar como enviada',
  accepted: 'Marcar como aceptada',
  rejected: 'Marcar como rechazada',
};

export interface QuoteDetailView {
  readonly id: string;
  readonly reference: string;
  readonly customerName: string;
  readonly origin: string;
  readonly destination: string;
  readonly mode: ServiceLine;
  readonly modeLabel: string;
  readonly status: QuoteStatus;
  readonly statusLabel: string;
  readonly statusTone: PillTone;
  /** Vigente / Próxima a vencer / Vencida — only while the quote is open (draft or sent). */
  readonly validity: Validity | null;
  /** Client-facing summary (same allow-listed DTO used for the PDF). */
  readonly commercial: CommercialQuote;
  readonly ledger: {
    readonly salePrice: string;
    readonly totalCost: string;
    readonly profit: string;
    readonly margin: string;
    readonly markup: string;
    readonly isLoss: boolean;
  };
  /** Internal breakdown (cost and sale per charge). */
  readonly charges: readonly {
    id: string;
    category: string;
    label: string;
    cost: string;
    sale: string | null;
    /** e.g. "2 contenedor(es) × US$ 1,500.00"; null for fixed charges. */
    quantity: string | null;
  }[];
  readonly legacyPricing: boolean;
  readonly notes: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly isDemoData: boolean;
  readonly pendingSync: boolean;
  readonly canEdit: boolean;
  readonly actions: readonly { status: QuoteStatus; label: string }[];
  readonly shipmentId: string | null;
  readonly canCreateShipment: boolean;
  readonly busy: boolean;
  readonly message: string | null;
}

/** Commercial "today" is the calendar date in Nicaragua, not the device time zone. */
function todayIso(): string {
  return managuaToday();
}

export class QuoteDetailViewModel extends LocalDataViewModel<QuoteDetailView> {
  private busy = false;
  private message: string | null = null;

  constructor(
    private readonly quoteId: string,
    private readonly quotes: QuoteRepository,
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

  protected async load(): Promise<QuoteDetailView> {
    if (!ID_PATTERN.test(this.quoteId)) throw new NotFoundError('La cotización solicitada');
    const quote = await this.quotes.getById(this.quoteId);
    if (!quote) throw new NotFoundError('La cotización');
    const shipment = (await this.shipments.list()).find((s) => s.quoteId === quote.id) ?? null;
    const pricing = priceQuote(quote);
    const f = pricing.total;
    const unavailable = 'No disponible';
    return {
      id: quote.id,
      reference: quote.reference,
      customerName: quote.customerName,
      origin: quote.origin,
      destination: quote.destination,
      mode: quote.mode,
      modeLabel: serviceSummaryLabel(quote.mode, quote.service),
      status: quote.status,
      statusLabel: QUOTE_STATUS_LABEL[quote.status],
      statusTone: QUOTE_STATUS_TONE[quote.status],
      validity: validityForStatus(quote.status, quote.details?.validUntil ?? null, todayIso()),
      commercial: toCommercialQuote(quote, todayIso()),
      ledger: {
        salePrice: f ? formatMoney(f.salePrice) : unavailable,
        totalCost: f ? formatMoney(f.totalCost) : unavailable,
        profit: f ? formatMoney(f.profit) : unavailable,
        margin: formatPercentBps(f?.marginBps ?? null),
        markup: formatPercentBps(f?.markupBps ?? null),
        isLoss: f !== null && f.profit.amountMinor < 0,
      },
      charges: pricing.lines.map((l) => ({
        id: l.id,
        category: CHARGE_CATEGORY_LABEL[l.category],
        label: l.label,
        cost: formatMoney(l.totalCost),
        sale: pricing.aggregateSaleOnly || !l.totalSale ? null : formatMoney(l.totalSale),
        quantity:
          l.unit === 'fixed'
            ? null
            : `${formatQuantity(l.quantityMilli)} ${BILLING_UNIT_RULES[l.unit].short} × ${l.unitSale ? formatMoney(l.unitSale) : formatMoney(l.unitCost)}`,
      })),
      legacyPricing: pricing.aggregateSaleOnly,
      notes: quote.notes,
      createdAt: formatDateTime(quote.createdAt),
      updatedAt: formatDateTime(quote.updatedAt),
      isDemoData: quote.isDemoData,
      pendingSync: quote.version !== quote.syncedVersion,
      canEdit: canEditQuote(quote.status),
      actions: nextQuoteStatuses(quote.status).map((s) => ({ status: s, label: ACTION_LABEL[s] })),
      shipmentId: shipment?.id ?? null,
      canCreateShipment: quote.status === 'accepted' && shipment === null,
      busy: this.busy,
      message: this.message,
    };
  }

  private async command(task: () => Promise<unknown>, failure: string): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.message = null;
    this.refresh();
    try {
      await task();
    } catch (error) {
      this.message = error instanceof InvalidTransitionError || error instanceof NotFoundError ? error.message : failure;
    } finally {
      this.busy = false;
      if (this.isAttached) this.refresh();
    }
  }

  changeStatus(status: QuoteStatus): Promise<void> {
    return this.command(() => this.quotes.changeStatus(this.quoteId, status), 'No se pudo cambiar el estado.');
  }

  async createShipment(): Promise<string | null> {
    let created: string | null = null;
    await this.command(async () => {
      created = (await this.shipments.createFromQuote(this.quoteId)).id;
    }, 'No se pudo crear el envío.');
    return created;
  }
}

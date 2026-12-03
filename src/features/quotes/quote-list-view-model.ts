import type { Observable } from '@/core/observable';
import type { QuoteRepository } from '@/data/repositories/contracts';
import { QUOTE_STATUS_LABEL, type Quote, TRANSPORT_MODE_LABEL } from '@/domain/entities';
import { formatMoney } from '@/domain/money';
import { calculateQuoteFinancials, formatPercentBps } from '@/domain/pricing';
import type { ConnectivityState } from '@/infrastructure/network/connectivity-service';

import { LocalDataViewModel } from '../shared/local-data-view-model';

export interface QuoteListItem {
  readonly id: string;
  readonly reference: string;
  readonly customerName: string;
  readonly route: string;
  readonly modeLabel: string;
  readonly statusLabel: string;
  readonly salePrice: string;
  readonly margin: string;
  readonly isLoss: boolean;
  readonly isDemoData: boolean;
}

/** Presentation mapping lives here, not in the view. */
export function toQuoteListItem(quote: Quote): QuoteListItem {
  const financials = calculateQuoteFinancials(
    quote.costItems.map((c) => ({ amountMinor: c.amountMinor, currency: quote.currency })),
    { amountMinor: quote.salePriceMinor, currency: quote.currency },
  );
  return {
    id: quote.id,
    reference: quote.reference,
    customerName: quote.customerName,
    route: `${quote.origin} → ${quote.destination}`,
    modeLabel: TRANSPORT_MODE_LABEL[quote.mode],
    statusLabel: QUOTE_STATUS_LABEL[quote.status],
    salePrice: formatMoney(financials.salePrice),
    margin: formatPercentBps(financials.marginBps),
    isLoss: financials.profit.amountMinor < 0,
    isDemoData: quote.isDemoData,
  };
}

export class QuoteListViewModel extends LocalDataViewModel<QuoteListItem[]> {
  constructor(
    private readonly quotes: QuoteRepository,
    connectivity: Observable<ConnectivityState>,
  ) {
    super(connectivity);
  }

  protected async load(): Promise<QuoteListItem[]> {
    return (await this.quotes.list()).map(toQuoteListItem);
  }
}

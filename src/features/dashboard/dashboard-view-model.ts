import type { Observable } from '@/core/observable';
import type { QuoteRepository, ShipmentRepository } from '@/data/repositories/contracts';
import { computeDashboardMetrics, type DashboardMetrics } from '@/domain/metrics';
import type { ConnectivityState } from '@/infrastructure/network/connectivity-service';

import { LocalDataViewModel } from '../shared/local-data-view-model';

export class DashboardViewModel extends LocalDataViewModel<DashboardMetrics> {
  constructor(
    private readonly quotes: QuoteRepository,
    private readonly shipments: ShipmentRepository,
    connectivity: Observable<ConnectivityState>,
  ) {
    super(connectivity);
  }

  protected async load(): Promise<DashboardMetrics> {
    const [quotes, shipments] = await Promise.all([this.quotes.list(), this.shipments.list()]);
    return computeDashboardMetrics(quotes, shipments);
  }
}

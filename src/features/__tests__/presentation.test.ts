import { EMPTY_QUOTE_DETAILS, type Quote } from '@/domain/entities';
import type { GeneratedDocument, QuoteDocumentService } from '@/infrastructure/documents/quote-document-service';
import { segmentShares } from '@/ui/components/charts';

import { buildDashboardView } from '../dashboard/dashboard-view-model';
import { QuoteStudioViewModel } from '../quotes/quote-studio-view-model';
import { describeSync } from '../shared/sync-status';

const NOW = Date.parse('2026-12-03T12:00:00.000Z');

function quote(partial: Partial<Quote> = {}): Quote {
  return {
    id: '00000000-0000-4000-8000-000000000001',
    reference: 'COT-000001',
    customerName: 'Cliente Demo',
    origin: 'Managua',
    destination: 'León',
    mode: 'land',
    currency: 'USD',
    salePriceMinor: 50000,
    costItems: [{ id: 'c1', category: 'freight', label: 'Flete', amountMinor: 30000, saleMinor: 50000 }],
    status: 'sent',
    notes: 'interno',
    details: EMPTY_QUOTE_DETAILS,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    isDemoData: true,
    version: 1,
    syncedVersion: 1,
    ...partial,
  };
}

describe('describeSync', () => {
  it('keeps offline, server outage and syncing distinct', () => {
    expect(describeSync('offline', 2, 0).kind).toBe('offline');
    expect(describeSync('server_unreachable', 2, 0).kind).toBe('server_down');
    expect(describeSync('syncing', 2, 0).kind).toBe('syncing');
    expect(describeSync('disabled', 0, 0).kind).toBe('not_configured');
    expect(describeSync('timeout', 1, 0).kind).toBe('timeout');
    expect(describeSync('auth_required', 1, 0)).toMatchObject({ kind: 'auth_required', label: 'Inicie sesión · 1' });
    expect(describeSync('server_error', 1, 0).kind).toBe('server_error');
  });

  it('reports pending work when idle and problems above everything else', () => {
    expect(describeSync('idle', 0, 0).kind).toBe('synced');
    expect(describeSync('idle', 3, 0)).toMatchObject({ kind: 'pending', label: '3 pendientes' });
    expect(describeSync('offline', 3, 1).kind).toBe('attention');
  });
});

describe('segmentShares (charts)', () => {
  const d = (key: string, value: number) => ({ key, label: key, value, display: String(value) });

  it('returns no segments when every value is zero or the set is empty', () => {
    expect(segmentShares([])).toEqual([]);
    expect(segmentShares([d('air', 0), d('sea', 0)])).toEqual([]);
  });

  it('omits zero and invalid values and normalises the rest', () => {
    const shares = segmentShares([d('air', 0), d('sea', 3), d('land', 1), d('x', Number.NaN), d('y', -2)]);
    expect(shares.map((s) => s.key)).toEqual(['sea', 'land']);
    expect(shares.reduce((s, x) => s + x.share, 0)).toBeCloseTo(1);
  });
});

describe('buildDashboardView', () => {
  it('handles an empty database without inventing figures', () => {
    const v = buildDashboardView([], [], null, NOW);
    expect(v.isEmpty).toBe(true);
    expect(v.portfolio).toBeNull();
    expect(v.currencies).toEqual([]);
    expect(v.kpis).toEqual({ quotes: 0, accepted: 0, activeShipments: 0, incidents: 0 });
    expect(segmentShares(v.modes)).toEqual([]);
    expect(v.followUps).toEqual([]);
  });

  it('never mixes currencies in the portfolio', () => {
    const quotes = [
      quote(),
      quote({ id: '00000000-0000-4000-8000-000000000002', currency: 'NIO', salePriceMinor: 1_000_000, costItems: [{ id: 'n', category: 'freight', label: 'Flete', amountMinor: 500_000, saleMinor: 1_000_000 }] }),
    ];
    const usd = buildDashboardView(quotes, [], 'USD', NOW);
    const nio = buildDashboardView(quotes, [], 'NIO', NOW);
    expect(usd.currencies).toEqual(expect.arrayContaining(['USD', 'NIO']));
    expect(usd.portfolio?.currency).toBe('USD');
    expect(usd.portfolio?.sales).toContain('500.00');
    expect(nio.portfolio?.currency).toBe('NIO');
    expect(nio.portfolio?.sales).toContain('10,000.00');
  });

  it('lists sent quotes as follow-ups, oldest first', () => {
    const v = buildDashboardView(
      [
        quote({ id: 'a', reference: 'COT-A', updatedAt: '2026-12-02T10:00:00.000Z' }),
        quote({ id: 'b', reference: 'COT-B', updatedAt: '2026-11-30T10:00:00.000Z' }),
        quote({ id: 'c', reference: 'COT-C', status: 'draft' }),
      ],
      [],
      null,
      NOW,
    );
    expect(v.followUps.map((f) => f.reference)).toEqual(['COT-B', 'COT-A']);
  });
});

class FakeDocuments implements QuoteDocumentService {
  created: GeneratedDocument[] = [];
  discarded: string[] = [];
  shared = 0;
  html = '';
  async createPdf(html: string, base: string) {
    this.html = html;
    const doc = { uri: `file:///cache/${base}-${this.created.length}.pdf`, fileName: `${base}.pdf`, sizeBytes: 2048 };
    this.created.push(doc);
    return doc;
  }
  async canShare() {
    return true;
  }
  async share() {
    this.shared += 1;
  }
  async preview() {}
  discard(doc: GeneratedDocument) {
    this.discarded.push(doc.uri);
  }
  purgeAll() {}
}

function repoWith(q: Quote | null) {
  return {
    list: async () => (q ? [q] : []),
    getById: async () => q,
    create: async () => {
      throw new Error('unused');
    },
    update: async () => {
      throw new Error('unused');
    },
    changeStatus: async () => {
      throw new Error('unused');
    },
  };
}

function studio(q: Quote | null = quote()) {
  const docs = new FakeDocuments();
  const repo = repoWith(q);
  const vm = new QuoteStudioViewModel(q?.id ?? '00000000-0000-4000-8000-000000000009', repo, docs, () => '2026-12-03');
  return { vm, docs };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('QuoteStudioViewModel', () => {
  it('builds the commercial preview without internal data', async () => {
    const { vm } = studio();
    vm.attach();
    await flush();
    const s = vm.getState();
    expect(s.status).toBe('ready');
    expect(JSON.stringify(s)).not.toContain('interno');
    expect(JSON.stringify(s)).not.toContain('300.00'); // cost
    vm.detach();
  });

  it('deletes the temporary PDF after sharing', async () => {
    const { vm, docs } = studio();
    vm.attach();
    await flush();
    await vm.share();
    expect(docs.shared).toBe(1);
    expect(docs.discarded).toEqual([docs.created[0]!.uri]);
    expect(docs.html).not.toContain('interno');
    const s = vm.getState();
    expect(s.status === 'ready' && s.document).toBeNull();
    vm.detach();
  });

  it('deletes a generated PDF when the screen is popped', async () => {
    const { vm, docs } = studio();
    vm.attach();
    await flush();
    await vm.generate();
    expect(docs.discarded).toEqual([]);
    vm.detach();
    expect(docs.discarded).toEqual([docs.created[0]!.uri]);
  });

  it('rejects malformed deep-link ids and missing quotes', async () => {
    const bad = new QuoteStudioViewModel('../x', repoWith(quote()), new FakeDocuments(), () => '2026-12-03');
    bad.attach();
    await flush();
    expect(bad.getState().status).toBe('error');
    bad.detach();

    const { vm } = studio(null);
    vm.attach();
    await flush();
    expect(vm.getState().status).toBe('error');
    vm.detach();
  });
});

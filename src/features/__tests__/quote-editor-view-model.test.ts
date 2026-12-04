import { LocalStore } from '@/data/local-store';
import { LocalDraftRepository, LocalQuoteRepository } from '@/data/repositories/local-repositories';
import { runMigrations } from '@/infrastructure/db/migrations';
import { createNodeSqlite, NodeAesGcmCipher } from '@/test-support/node-sqlite';

import { EMPTY_DETAILS_DRAFT } from '@/domain/quote-rules';

import { previewLedger, QuoteEditorViewModel } from '../quotes/quote-editor-view-model';

let counter = 0;
const newId = () => `00000000-0000-4000-8000-${String(++counter).padStart(12, '0')}`;
const clock = { now: () => new Date().toISOString() };

async function waitFor(check: () => boolean | Promise<boolean>, timeoutMs = 2000): Promise<void> {
  const start = Date.now();
  while (!(await check())) {
    if (Date.now() - start > timeoutMs) throw new Error('waitFor timed out');
    await new Promise((r) => setTimeout(r, 10));
  }
}

async function setup() {
  const db = createNodeSqlite();
  await runMigrations(db);
  const local = new LocalStore(db, new NodeAesGcmCipher(), clock, newId);
  const background: (() => void)[] = [];
  const onAppBackground = (cb: () => void) => {
    background.push(cb);
    return () => background.splice(background.indexOf(cb), 1);
  };
  const quotes = new LocalQuoteRepository(local);
  const drafts = new LocalDraftRepository(local);
  const make = (id: string | null = null, now?: () => Date) => new QuoteEditorViewModel(id, quotes, drafts, onAppBackground, newId, now);
  return { db, quotes, drafts, make, background };
}

function editing(vm: QuoteEditorViewModel) {
  const s = vm.getState();
  if (s.status !== 'editing') throw new Error(`expected editing, got ${s.status}`);
  return s;
}

describe('QuoteEditorViewModel', () => {
  it('computes a live ledger preview without throwing on partial input', () => {
    const p = previewLedger({
      customerName: '',
      origin: '',
      destination: '',
      mode: 'air',
      currency: 'USD',
      charges: [
        { id: 'a', category: 'freight', label: 'Flete', cost: '150', sale: '200' },
        { id: 'b', category: 'other', label: 'Seguro', cost: '', sale: '' },
      ],
      details: EMPTY_DETAILS_DRAFT,
      notes: '',
    });
    expect(p.salePrice).toBe('US$ 200.00');
    expect(p.profit).toBe('US$ 50.00');
    expect(p.margin).toBe('25.00 %');
    expect(p.incomplete).toBe(true);
  });

  it('flushes the encrypted draft when the screen is popped and restores it later', async () => {
    const { db, make } = await setup();
    const first = make();
    first.attach();
    await waitFor(() => first.getState().status === 'editing');
    first.setField('customerName', 'Distribuidora Ñandaime');
    first.detach(); // pop before the autosave debounce fires

    await waitFor(() => (db.raw.prepare('SELECT COUNT(*) AS n FROM drafts').get() as { n: number }).n === 1);
    const raw = JSON.stringify(db.raw.prepare('SELECT * FROM drafts').all());
    expect(raw).not.toContain('Distribuidora');

    const second = make();
    second.attach();
    await waitFor(() => second.getState().status === 'editing');
    expect(editing(second).restoredDraft).toBe(true);
    expect(editing(second).draft.customerName).toBe('Distribuidora Ñandaime');
    second.detach();
  });

  it('flushes the draft when the app goes to background', async () => {
    const { db, make, background } = await setup();
    const vm = make();
    vm.attach();
    await waitFor(() => vm.getState().status === 'editing');
    vm.setField('origin', 'Estelí');
    background.forEach((cb) => cb());
    await waitFor(() => (db.raw.prepare('SELECT COUNT(*) AS n FROM drafts').get() as { n: number }).n === 1);
    vm.detach();
  });

  it('validates, saves the quote, queues it for sync and clears the draft', async () => {
    const { db, make, quotes } = await setup();
    const vm = make();
    vm.attach();
    await waitFor(() => vm.getState().status === 'editing');

    await vm.save();
    expect(editing(vm).errors.customerName).toBeDefined();

    vm.setField('customerName', 'Cliente Demo');
    vm.setField('origin', 'Managua');
    vm.setField('destination', 'Chinandega');
    expect(editing(vm).draft.charges).toHaveLength(0); // the Builder starts empty: charges come from the catalog
    const chargeId = vm.addCharge('freight')!;
    vm.setCharge(chargeId, { label: 'Flete terrestre', cost: '350', sale: '500' });
    await vm.save();

    const state = vm.getState();
    expect(state.status).toBe('saved');
    const list = await quotes.list();
    expect(list).toHaveLength(1);
    expect(list[0]!.salePriceMinor).toBe(50000);
    expect(list[0]!.costItems[0]!.saleMinor).toBe(50000);
    expect(list[0]!.costItems[0]!.amountMinor).toBe(35000);
    expect((db.raw.prepare('SELECT COUNT(*) AS n FROM sync_outbox').get() as { n: number }).n).toBe(1);
    vm.detach();
    await new Promise((r) => setTimeout(r, 20));
    expect((db.raw.prepare('SELECT COUNT(*) AS n FROM drafts').get() as { n: number }).n).toBe(0);
  });

  it('rejects malformed ids coming from deep links', async () => {
    const { make } = await setup();
    const vm = make('../../etc');
    vm.attach();
    await waitFor(() => vm.getState().status === 'error');
    vm.detach();
  });

  it('opens with the issue date of today in Managua, not the device date', async () => {
    const { make } = await setup();
    const vm = make(null, () => new Date('2026-12-04T05:30:00Z')); // 3 Dec, 23:30 in Managua
    vm.attach();
    await waitFor(() => vm.getState().status === 'editing');
    expect(editing(vm).draft.details.issueDate).toBe('2026-12-03');
    expect(editing(vm).today).toBe('2026-12-03');
    vm.detach();
  });

  it('sets validity with shortcuts and the calendar, never before the issue date', async () => {
    const { make } = await setup();
    const vm = make(null, () => new Date('2026-12-04T15:00:00Z'));
    vm.attach();
    await waitFor(() => vm.getState().status === 'editing');
    vm.setValidityDays(30);
    expect(editing(vm).draft.details.validUntil).toBe('2027-01-03');
    expect(editing(vm).summary.validity).toMatchObject({ kind: 'valid' });
    vm.setValidUntil('2026-12-01');
    expect(editing(vm).draft.details.validUntil).toBe('2027-01-03'); // rejected, unchanged
    expect(editing(vm).message).toMatch(/antes de la fecha de emisión/);
    vm.setValidUntil('2026-12-06');
    expect(editing(vm).summary.validity).toMatchObject({ kind: 'expiring', detail: 'Vence en 2 días' });
    vm.setIssueDate('2026-12-10'); // the validity would end before the new issue date: cleared, not moved
    expect(editing(vm).draft.details.validUntil).toBe('');
    vm.setValidUntil('not-a-date');
    expect(editing(vm).draft.details.validUntil).toBe('');
    vm.detach();
  });

  it('asks before clearing fields that a new service type would not use', async () => {
    const { make } = await setup();
    const vm = make();
    vm.attach();
    await waitFor(() => vm.getState().status === 'editing');
    vm.setMode('sea');
    vm.setServiceType('fcl');
    vm.addContainer('40HC');
    vm.setServiceField('weightKg', '18000');
    vm.setServiceField('freeDays', '14');

    vm.setServiceType('lcl');
    expect(editing(vm).form.serviceType).toBe('fcl'); // nothing changed yet
    expect(editing(vm).pending?.labels).toEqual(['Contenedores', 'Días libres']);

    vm.cancelPendingChange();
    expect(editing(vm).pending).toBeNull();
    expect(editing(vm).form.containers).toHaveLength(1);

    vm.setServiceType('lcl');
    vm.confirmPendingChange();
    expect(editing(vm).form).toMatchObject({ serviceType: 'lcl', containers: [], freeDays: '', weightKg: '18000' });

    vm.setMode('air'); // LCL weight stays meaningful as air gross weight; no confirmation needed
    expect(editing(vm).pending).toBeNull();
    expect(editing(vm).draft.mode).toBe('air');
    expect(editing(vm).form.serviceType).toBe('');
    vm.detach();
  });

  it('suggests description, unit and quantity from the catalog without touching prices', async () => {
    const { make } = await setup();
    const vm = make();
    vm.attach();
    await waitFor(() => vm.getState().status === 'editing');
    vm.setMode('sea');
    vm.setServiceType('fcl');
    vm.addContainer('40HC');
    vm.updateContainer(editing(vm).form.containers[0]!.id, { quantity: '3' });

    const id = vm.addCharge('freight', 'freight.ocean')!;
    expect(editing(vm).draft.charges[0]).toMatchObject({ label: 'Flete marítimo', unit: 'container', quantity: '3', conceptId: 'freight.ocean' });

    vm.setCharge(id, { cost: '1000', sale: '1250.50' });
    expect(editing(vm).summary.lines[id]).toMatchObject({ totalSale: 'US$ 3,751.50', totalCost: 'US$ 3,000.00', margin: '20.03 %' });

    vm.setChargeConcept(id, 'origin.thc'); // auto description → follows the concept; prices stay
    expect(editing(vm).draft.charges[0]).toMatchObject({ category: 'origin', label: 'Origin THC', unit: 'container', cost: '1000', sale: '1250.50' });

    vm.setCharge(id, { label: 'THC Shanghái (sintético)' });
    vm.setChargeUnit(id, 'shipment');
    vm.setChargeConcept(id, 'origin.vgm'); // user text and user unit are kept
    expect(editing(vm).draft.charges[0]).toMatchObject({ label: 'THC Shanghái (sintético)', unit: 'shipment', conceptId: 'origin.vgm', cost: '1000' });

    vm.setChargeConcept(id, 'origin.custom');
    expect(editing(vm).draft.charges[0]!.label).toBe('THC Shanghái (sintético)');
    const custom = vm.addCharge('other', 'other.custom')!;
    expect(editing(vm).draft.charges.find((c) => c.id === custom)).toMatchObject({ label: '', conceptId: 'other.custom', category: 'other' });

    expect(vm.unitOptionsFor(id)[0]).toEqual({ unit: 'fixed', suggested: true });
    expect(vm.conceptOptions('freight')[0]!.concept.id).toBe('freight.ocean');
    vm.detach();
  });

  it('moves a charge between categories keeping its description and prices', async () => {
    const { make } = await setup();
    const vm = make();
    vm.attach();
    await waitFor(() => vm.getState().status === 'editing');
    const id = vm.addCharge('freight', 'freight.road')!;
    vm.setCharge(id, { cost: '10', sale: '12' });
    vm.setChargeCategory(id, 'local_transport');
    expect(editing(vm).draft.charges[0]).toMatchObject({ category: 'local_transport', conceptId: null, label: 'Flete terrestre', cost: '10', sale: '12' });
    vm.setChargeUnit(id, 'fixed');
    expect(editing(vm).draft.charges[0]!.quantity).toBe('');
    vm.removeCharge(id);
    expect(editing(vm).draft.charges).toHaveLength(0);
    vm.detach();
  });

  it('persists the Builder form (service, rows, rate) in the encrypted draft offline and restores it', async () => {
    const { db, make } = await setup();
    const first = make();
    first.attach();
    await waitFor(() => first.getState().status === 'editing');
    first.setMode('sea');
    first.setServiceType('lcl');
    first.addDimension();
    first.updateDimension(editing(first).form.dimensions[0]!.id, { length: '120' });
    first.setRate('rate', '36.6243');
    const id = first.addCharge('freight', 'freight.ocean')!;
    first.setCharge(id, { sale: '80' });
    first.detach();

    await waitFor(() => (db.raw.prepare('SELECT COUNT(*) AS n FROM drafts').get() as { n: number }).n === 1);
    expect(JSON.stringify(db.raw.prepare('SELECT * FROM drafts').all())).not.toContain('36.6243');

    const second = make();
    second.attach();
    await waitFor(() => second.getState().status === 'editing');
    const s = editing(second);
    expect(s.form.serviceType).toBe('lcl');
    expect(s.form.dimensions[0]).toMatchObject({ length: '120' });
    expect(s.draft.rateForm?.rate).toBe('36.6243');
    expect(s.draft.charges[0]).toMatchObject({ unit: 'wm', sale: '80' });
    second.detach();
  });

  it('saves a structured quote and reopens it for editing with the same values', async () => {
    const { make, quotes } = await setup();
    const vm = make();
    vm.attach();
    await waitFor(() => vm.getState().status === 'editing');
    vm.setField('customerName', 'Cliente Demo');
    vm.setField('origin', 'Miami');
    vm.setField('destination', 'Managua');
    vm.setMode('air');
    vm.setServiceType('express');
    vm.setServiceField('pieces', '2');
    vm.setServiceField('weightKg', '30');
    vm.setServiceField('chargeableWeightKg', '42.5');
    const id = vm.addCharge('freight', 'freight.air')!;
    expect(editing(vm).draft.charges[0]).toMatchObject({ unit: 'kg', quantity: '42.5' });
    vm.setCharge(id, { cost: '3', sale: '4.2' });
    await vm.save();
    expect(vm.getState().status).toBe('saved');
    vm.detach();

    const saved = (await quotes.list())[0]!;
    expect(saved.service?.freight).toMatchObject({ mode: 'air', service: 'express', chargeableWeightKg: 42.5 });
    expect(saved.costItems[0]).toMatchObject({ conceptId: 'freight.air', unit: 'kg', quantityMilli: 42_500, saleMinor: 17_850 });

    const edit = make(saved.id);
    edit.attach();
    await waitFor(() => edit.getState().status === 'editing');
    expect(editing(edit).reference).toBe(saved.reference);
    expect(editing(edit).form).toMatchObject({ serviceType: 'express', pieces: '2', chargeableWeightKg: '42.5' });
    expect(editing(edit).draft.charges[0]).toMatchObject({ unit: 'kg', quantity: '42.5', sale: '4.20' });
    edit.detach();
  });
});


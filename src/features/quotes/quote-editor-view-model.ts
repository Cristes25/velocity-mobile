import type { Unsubscribe } from '@/core/observable';
import { ViewModel } from '@/core/view-model';
import type { DraftRepository, QuoteRepository } from '@/data/repositories/contracts';
import { InvalidTransitionError } from '@/data/repositories/contracts';
import {
  type CatalogContext,
  conceptById,
  type ConceptOption,
  conceptsFor,
  isCustomConcept,
  searchConcepts,
  suggestedUnit,
  unitOptions,
} from '@/domain/charge-catalog';
import { BILLING_UNIT_RULES, BILLING_UNITS, type BillingUnit } from '@/domain/charges';
import { addDays, isIsoDate, managuaToday } from '@/domain/dates';
import type { ChargeCategory, ServiceLine } from '@/domain/entities';
import { type ContainerType, type ServiceType, suggestedChargeQuantity } from '@/domain/logistics';
import { type Currency, formatQuantity } from '@/domain/money';
import {
  canEditQuote,
  type ChargeDraft,
  draftService,
  EMPTY_DETAILS_DRAFT,
  EMPTY_RATE_FORM,
  type QuoteDetailsDraft,
  type QuoteDraft,
  type QuoteDraftErrors,
  quoteToDraft,
  type RateForm,
  validateQuoteDraft,
} from '@/domain/quote-rules';
import {
  clearFields,
  type ContainerRow,
  type DimensionRow,
  EMPTY_SERVICE_FORM,
  incompatibleFields,
  keepServiceType,
  SERVICE_FIELD_LABEL,
  type ServiceFieldKey,
  type ServiceForm,
  serviceFormFromService,
} from '@/domain/service-form';

import { type BuilderSummary, builderSummary } from './quote-builder-summary';

export { previewLedger, type LedgerPreview } from './quote-builder-summary';

/** A mode/service switch waiting for the user to confirm that some fields will be cleared. */
export interface PendingServiceChange {
  readonly mode: ServiceLine;
  readonly serviceType: ServiceType | '';
  readonly fields: readonly ServiceFieldKey[];
  /** Spanish field labels, for the confirmation message. */
  readonly labels: readonly string[];
}

export type QuoteEditorState =
  | { readonly status: 'loading' }
  | { readonly status: 'error'; readonly message: string }
  | {
      readonly status: 'editing';
      readonly draft: QuoteDraft;
      /** Reference of the stored quote (assigned on first save; read-only). */
      readonly reference: string | null;
      /** Service form (always present while editing; built from the stored spec for older drafts). */
      readonly form: ServiceForm;
      readonly errors: QuoteDraftErrors;
      readonly summary: BuilderSummary;
      /** Alias of summary.ledger (compact footer). */
      readonly preview: BuilderSummary['ledger'];
      readonly pending: PendingServiceChange | null;
      /** Calendar date in Managua when the editor opened. */
      readonly today: string;
      readonly saving: boolean;
      readonly restoredDraft: boolean;
      /** The data came from an older format and the sale total was moved to the first charge. */
      readonly upgradedNotice: boolean;
      readonly draftSavedAt: string | null;
      readonly message: string | null;
    }
  | { readonly status: 'saved'; readonly quoteId: string };

const AUTOSAVE_MS = 600;
const ID_PATTERN = /^[A-Za-z0-9-]{1,64}$/;
const MAX_CHARGES = 30;
const MAX_ROWS = 50;

function emptyDraft(today: string): QuoteDraft {
  return {
    customerName: '',
    origin: '',
    destination: '',
    mode: 'land',
    currency: 'USD',
    charges: [],
    details: { ...EMPTY_DETAILS_DRAFT, issueDate: today },
    notes: '',
    serviceForm: { ...EMPTY_SERVICE_FORM },
    rateForm: { ...EMPTY_RATE_FORM },
  };
}

type TextField = 'customerName' | 'origin' | 'destination' | 'notes';
export type ServiceTextField = Exclude<ServiceFieldKey, 'containers' | 'dimensions'>;

/**
 * Quote Builder. The form is autosaved (encrypted) as a draft, flushed when the
 * app goes to background and when the screen is popped, so rotation,
 * backgrounding or a process kill never lose typed data. Catalog suggestions
 * and pricing are applied here and in the domain; the view only renders and
 * forwards events.
 */
export class QuoteEditorViewModel extends ViewModel<QuoteEditorState> {
  private readonly draftKey: string;
  private autosaveTimer: ReturnType<typeof setTimeout> | null = null;
  private dirty = false;

  constructor(
    private readonly quoteId: string | null,
    private readonly quotes: QuoteRepository,
    private readonly drafts: DraftRepository,
    private readonly onAppBackground: (cb: () => void) => Unsubscribe,
    private readonly newId: () => string,
    private readonly now: () => Date = () => new Date(),
  ) {
    super({ status: 'loading' });
    this.draftKey = quoteId ?? 'new';
  }

  protected onAttach(): void {
    this.track(this.onAppBackground(() => void this.flushDraft()));
    this.track(() => {
      // On pop: persist pending input (no state emission after detach).
      void this.flushDraft();
    });
    void this.load();
  }

  private async load(): Promise<void> {
    const run = this.beginRun();
    const today = managuaToday(this.now());
    try {
      if (this.quoteId !== null && !ID_PATTERN.test(this.quoteId)) {
        this.emit({ status: 'error', message: 'El enlace de la cotización no es válido.' });
        return;
      }
      let base = emptyDraft(today);
      let upgraded = false;
      let reference: string | null = null;
      if (this.quoteId) {
        const quote = await this.quotes.getById(this.quoteId);
        if (!run.isCurrent()) return;
        if (!quote) return this.emit({ status: 'error', message: 'La cotización no existe en este dispositivo.' });
        if (!canEditQuote(quote.status)) {
          return this.emit({ status: 'error', message: 'Solo se pueden editar cotizaciones en borrador.' });
        }
        reference = quote.reference;
        const converted = quoteToDraft(quote, this.newId);
        base = converted.draft;
        upgraded = converted.upgraded;
      }
      const saved = await this.drafts.load(this.draftKey);
      if (!run.isCurrent()) return;
      const raw = saved?.draft ?? base;
      // Drafts saved before the Builder have no form: it is built from their typed spec.
      const draft: QuoteDraft = raw.serviceForm ? raw : { ...raw, serviceForm: serviceFormFromService(raw.service, this.newId) };
      const summary = builderSummary(draft, today);
      this.emit({
        status: 'editing',
        draft,
        reference,
        form: draft.serviceForm!,
        errors: {},
        summary,
        preview: summary.ledger,
        pending: null,
        today,
        saving: false,
        restoredDraft: saved !== null,
        upgradedNotice: saved ? saved.upgraded : upgraded,
        draftSavedAt: null,
        message: null,
      });
    } catch {
      if (run.isCurrent()) this.emit({ status: 'error', message: 'No se pudo abrir la cotización.' });
    }
  }

  private editing() {
    const s = this.getState();
    return s.status === 'editing' ? s : null;
  }

  private change(next: QuoteDraft, pending?: PendingServiceChange | null): void {
    const s = this.editing();
    if (!s || s.saving) return;
    this.dirty = true;
    const summary = builderSummary(next, s.today);
    this.emit({
      ...s,
      draft: next,
      form: next.serviceForm ?? EMPTY_SERVICE_FORM,
      summary,
      preview: summary.ledger,
      errors: {},
      message: null,
      pending: pending === undefined ? s.pending : pending,
    });
    this.scheduleAutosave();
  }

  private form(): ServiceForm {
    return this.editing()?.draft.serviceForm ?? EMPTY_SERVICE_FORM;
  }

  private withForm(form: ServiceForm): void {
    const s = this.editing();
    if (s) this.change({ ...s.draft, serviceForm: form });
  }

  catalogContext(): CatalogContext {
    const s = this.editing();
    return { mode: s?.draft.mode ?? 'land', serviceType: this.form().serviceType || null };
  }

  /** Concepts of a category, most relevant to the current mode/service first. */
  conceptOptions(category: ChargeCategory): ConceptOption[] {
    return conceptsFor(category, this.catalogContext());
  }

  searchConcepts(query: string): ConceptOption[] {
    return searchConcepts(query.slice(0, 40), this.catalogContext());
  }

  /** Units for a charge: suggested first, then the concept's units, then the rest. */
  unitOptionsFor(chargeId: string): { unit: BillingUnit; suggested: boolean }[] {
    const charge = this.editing()?.draft.charges.find((c) => c.id === chargeId);
    return unitOptions(conceptById(charge?.conceptId), this.catalogContext(), BILLING_UNITS);
  }

  // ---------- commercial information ----------

  setField(field: TextField, value: string): void {
    const s = this.editing();
    if (s) this.change({ ...s.draft, [field]: value });
  }

  setDetail<K extends keyof QuoteDetailsDraft>(field: K, value: QuoteDetailsDraft[K]): void {
    const s = this.editing();
    if (s) this.change({ ...s.draft, details: { ...s.draft.details, [field]: value } });
  }

  /** Issue date from the calendar. A validity that would end before it is cleared (and the user sees it), never moved. */
  setIssueDate(iso: string): void {
    const s = this.editing();
    if (!s || !isIsoDate(iso)) return;
    const current = s.draft.details.validUntil;
    const validUntil = isIsoDate(current) && current < iso ? '' : current;
    this.change({ ...s.draft, details: { ...s.draft.details, issueDate: iso, validUntil } });
  }

  setValidUntil(iso: string): void {
    const s = this.editing();
    if (!s || !isIsoDate(iso)) return;
    const issue = s.draft.details.issueDate;
    if (isIsoDate(issue) && iso < issue) {
      this.emit({ ...s, message: 'La vigencia no puede terminar antes de la fecha de emisión.' });
      return;
    }
    this.change({ ...s.draft, details: { ...s.draft.details, validUntil: iso } });
  }

  /** Shortcut: valid for N calendar days counted from the issue date (or today). */
  setValidityDays(days: number): void {
    const s = this.editing();
    if (!s || !Number.isInteger(days) || days < 0 || days > 366) return;
    const from = isIsoDate(s.draft.details.issueDate) ? s.draft.details.issueDate : s.today;
    this.change({ ...s.draft, details: { ...s.draft.details, validUntil: addDays(from, days) } });
  }

  clearValidUntil(): void {
    const s = this.editing();
    if (s) this.change({ ...s.draft, details: { ...s.draft.details, validUntil: '' } });
  }

  setCurrency(currency: Currency): void {
    const s = this.editing();
    if (s) this.change({ ...s.draft, currency });
  }

  setRate(field: keyof RateForm, value: string): void {
    const s = this.editing();
    if (s) this.change({ ...s.draft, rateForm: { ...(s.draft.rateForm ?? EMPTY_RATE_FORM), [field]: value } });
  }

  // ---------- logistics information ----------

  /** Changes the service line; asks first when typed fields would no longer apply. */
  setMode(mode: ServiceLine): void {
    const s = this.editing();
    if (!s || mode === s.draft.mode) return;
    this.requestServiceChange(mode, keepServiceType(mode, this.form().serviceType));
  }

  setServiceType(serviceType: ServiceType): void {
    const s = this.editing();
    if (!s || serviceType === this.form().serviceType) return;
    this.requestServiceChange(s.draft.mode, serviceType);
  }

  private requestServiceChange(mode: ServiceLine, serviceType: ServiceType | ''): void {
    const s = this.editing();
    if (!s) return;
    const fields = incompatibleFields(this.form(), s.draft.mode, mode, serviceType);
    if (fields.length > 0) {
      this.emit({ ...s, pending: { mode, serviceType, fields, labels: fields.map((f) => SERVICE_FIELD_LABEL[f]) } });
      return;
    }
    this.applyServiceChange(mode, serviceType, []);
  }

  /** The user accepted clearing the listed fields. */
  confirmPendingChange(): void {
    const s = this.editing();
    if (s?.pending) this.applyServiceChange(s.pending.mode, s.pending.serviceType, s.pending.fields);
  }

  /** The user kept the current selection: nothing changes. */
  cancelPendingChange(): void {
    const s = this.editing();
    if (s?.pending) this.emit({ ...s, pending: null });
  }

  private applyServiceChange(mode: ServiceLine, serviceType: ServiceType | '', clear: readonly ServiceFieldKey[]): void {
    const s = this.editing();
    if (!s) return;
    const serviceForm = { ...clearFields(this.form(), clear), serviceType };
    const details =
      mode === 'local' && s.draft.details.operationType === '' ? { ...s.draft.details, operationType: 'local' as const } : s.draft.details;
    this.change({ ...s.draft, mode, details, serviceForm }, null);
  }

  setServiceField(field: ServiceTextField, value: string): void {
    this.withForm({ ...this.form(), [field]: value });
  }

  setIncludeCustoms(include: boolean): void {
    this.withForm({ ...this.form(), includeCustoms: include });
  }

  addContainer(type: ContainerType = '40HC'): void {
    const form = this.form();
    if (form.containers.length < MAX_ROWS) {
      this.withForm({ ...form, containers: [...form.containers, { id: this.newId(), type, quantity: '1', note: '' }] });
    }
  }

  updateContainer(id: string, patch: Partial<Omit<ContainerRow, 'id'>>): void {
    const form = this.form();
    this.withForm({ ...form, containers: form.containers.map((k) => (k.id === id ? { ...k, ...patch } : k)) });
  }

  removeContainer(id: string): void {
    const form = this.form();
    this.withForm({ ...form, containers: form.containers.filter((k) => k.id !== id) });
  }

  addDimension(): void {
    const form = this.form();
    if (form.dimensions.length >= MAX_ROWS) return;
    const row: DimensionRow = { id: this.newId(), quantity: '1', length: '', width: '', height: '' };
    this.withForm({ ...form, dimensions: [...form.dimensions, row] });
  }

  updateDimension(id: string, patch: Partial<Omit<DimensionRow, 'id'>>): void {
    const form = this.form();
    this.withForm({ ...form, dimensions: form.dimensions.map((d) => (d.id === id ? { ...d, ...patch } : d)) });
  }

  removeDimension(id: string): void {
    const form = this.form();
    this.withForm({ ...form, dimensions: form.dimensions.filter((d) => d.id !== id) });
  }

  // ---------- charges ----------

  /** Adds a charge. With a concept the description, unit and quantity are suggested; prices stay empty. Returns its id. */
  addCharge(category: ChargeCategory = 'freight', conceptId: string | null = null): string | null {
    const s = this.editing();
    if (!s || s.draft.charges.length >= MAX_CHARGES) return null;
    const blank: ChargeDraft = { id: this.newId(), category, label: '', cost: '', sale: '', conceptId: null };
    const line = conceptId && conceptById(conceptId) ? this.withConcept(s.draft, blank, conceptId) : blank;
    this.change({ ...s.draft, charges: [...s.draft.charges, line] });
    return line.id;
  }

  setCharge(id: string, patch: Partial<Pick<ChargeDraft, 'label' | 'cost' | 'sale' | 'quantity' | 'currency'>>): void {
    const s = this.editing();
    if (s) this.change({ ...s.draft, charges: s.draft.charges.map((c) => (c.id === id ? { ...c, ...patch } : c)) });
  }

  /** Moves a charge to another category. Description and prices are kept; a concept of the old category is unlinked. */
  setChargeCategory(id: string, category: ChargeCategory): void {
    const s = this.editing();
    if (!s) return;
    this.change({
      ...s.draft,
      charges: s.draft.charges.map((c) => {
        if (c.id !== id || c.category === category) return c;
        const concept = conceptById(c.conceptId);
        return { ...c, category, conceptId: concept && concept.category !== category ? null : (c.conceptId ?? null) };
      }),
    });
  }

  /**
   * Links a catalog concept. The description is replaced only when it was
   * empty or still the previous concept's name; the unit only when it was the
   * previous suggestion; the quantity only when empty. Prices never change.
   */
  setChargeConcept(id: string, conceptId: string): void {
    const s = this.editing();
    if (!s || !conceptById(conceptId)) return;
    this.change({ ...s.draft, charges: s.draft.charges.map((c) => (c.id === id ? this.withConcept(s.draft, c, conceptId) : c)) });
  }

  private withConcept(draft: QuoteDraft, c: ChargeDraft, conceptId: string): ChargeDraft {
    const ctx: CatalogContext = { mode: draft.mode, serviceType: draft.serviceForm?.serviceType || null };
    const next = conceptById(conceptId)!;
    const prev = conceptById(c.conceptId);
    const labelIsAuto = !c.label.trim() || (prev !== null && !isCustomConcept(prev.id) && c.label === prev.label);
    const unitIsAuto = c.unit === undefined || (prev !== null && c.unit === suggestedUnit(prev, ctx));
    const unit = unitIsAuto ? suggestedUnit(next, ctx) : c.unit!;
    // "Otro — rubro personalizado" never becomes the description: the user writes it.
    const label = labelIsAuto ? (isCustomConcept(conceptId) ? '' : next.label) : c.label;
    const quantity = unit === 'fixed' ? '' : c.quantity;
    return this.prefillQuantity(draft, { ...c, category: next.category, conceptId, label, unit, quantity });
  }

  setChargeUnit(id: string, unit: BillingUnit): void {
    const s = this.editing();
    if (!s) return;
    this.change({
      ...s.draft,
      charges: s.draft.charges.map((c) => {
        if (c.id !== id) return c;
        // A lump sum always has quantity 1; other quantities are kept (and validated) as typed.
        const quantity = unit === 'fixed' ? '' : c.quantity;
        return this.prefillQuantity(s.draft, { ...c, unit, quantity });
      }),
    });
  }

  /** Fills an EMPTY quantity from the cargo specification (containers, units, chargeable kg…). */
  private prefillQuantity(draft: QuoteDraft, c: ChargeDraft): ChargeDraft {
    if (c.quantity?.trim() || !c.unit || c.unit === 'fixed' || c.unit === 'shipment') return c;
    const milli = suggestedChargeQuantity(c.unit, draftService(draft).service?.freight ?? null);
    if (milli === null || milli <= 0) return c;
    if (BILLING_UNIT_RULES[c.unit].decimals === 0 && milli % 1000 !== 0) return c;
    return { ...c, quantity: formatQuantity(milli) };
  }

  /** Quantity the cargo specification suggests for a unit (hint only; null when unknown). */
  suggestedQuantity(unit: BillingUnit): string | null {
    const s = this.editing();
    if (!s || unit === 'fixed' || unit === 'shipment') return null;
    const milli = suggestedChargeQuantity(unit, draftService(s.draft).service?.freight ?? null);
    return milli && milli > 0 ? formatQuantity(milli) : null;
  }

  removeCharge(id: string): void {
    const s = this.editing();
    if (s) this.change({ ...s.draft, charges: s.draft.charges.filter((c) => c.id !== id) });
  }

  dismissMessage(): void {
    const s = this.editing();
    if (s?.message) this.emit({ ...s, message: null });
  }

  // ---------- persistence ----------

  private scheduleAutosave(): void {
    if (this.autosaveTimer) clearTimeout(this.autosaveTimer);
    this.autosaveTimer = setTimeout(() => {
      this.autosaveTimer = null;
      void this.flushDraft();
    }, AUTOSAVE_MS);
  }

  private async flushDraft(): Promise<void> {
    if (this.autosaveTimer) {
      clearTimeout(this.autosaveTimer);
      this.autosaveTimer = null;
    }
    const s = this.editing();
    if (!s || !this.dirty) return;
    this.dirty = false;
    try {
      await this.drafts.save(this.draftKey, s.draft);
      const now = this.editing();
      if (now && this.isAttached) this.emit({ ...now, draftSavedAt: new Date().toISOString() });
    } catch {
      this.dirty = true;
      const now = this.editing();
      if (now && this.isAttached) this.emit({ ...now, message: 'No se pudo guardar el borrador; se reintentará.' });
    }
  }

  async save(): Promise<void> {
    const s = this.editing();
    if (!s || s.saving) return;
    const result = validateQuoteDraft(s.draft);
    if (!result.ok) {
      this.emit({ ...s, errors: result.errors, message: 'Revise los campos marcados.' });
      return;
    }
    this.emit({ ...s, saving: true, message: null });
    try {
      const quote = this.quoteId ? await this.quotes.update(this.quoteId, result.value) : await this.quotes.create(result.value);
      this.dirty = false;
      if (this.autosaveTimer) clearTimeout(this.autosaveTimer);
      await this.drafts.clear(this.draftKey);
      this.emit({ status: 'saved', quoteId: quote.id });
    } catch (error) {
      const now = this.editing();
      if (!now) return;
      this.emit({
        ...now,
        saving: false,
        message:
          error instanceof InvalidTransitionError ? error.message : 'No se pudo guardar la cotización. Sus datos siguen en el borrador.',
      });
    }
  }

  async discardDraft(): Promise<void> {
    this.dirty = false;
    if (this.autosaveTimer) clearTimeout(this.autosaveTimer);
    await this.drafts.clear(this.draftKey);
    this.emit({ status: 'loading' });
    await this.load();
  }
}

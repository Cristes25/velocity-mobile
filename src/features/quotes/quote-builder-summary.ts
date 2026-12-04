import { BILLING_UNIT_RULES, type BillingUnit } from '@/domain/charges';
import { quoteValidity, type Validity } from '@/domain/dates';
import type { CostItem } from '@/domain/entities';
import { type Currency, formatMoney, formatQuantity, money, multiplyByQuantity, parseAmount, parseQuantity } from '@/domain/money';
import { formatPercentBps, priceQuote, type QuoteFinancials } from '@/domain/pricing';
import { draftRate, draftService, type QuoteDraft, validateQuoteDraft } from '@/domain/quote-rules';
import { validateForIssue } from '@/domain/quote-validation';

/**
 * Derived, display-ready figures for the Quote Builder. Pure: computed from
 * the draft with the Phase 2 pricing engine (no business logic in the view and
 * no duplicated formulas). Never throws on partial input.
 */
export interface LedgerPreview {
  readonly salePrice: string;
  readonly totalCost: string;
  readonly profit: string;
  readonly margin: string;
  readonly markup: string;
  readonly isLoss: boolean;
  readonly incomplete: boolean;
}

export interface ChargeLinePreview {
  /** "2 contenedor(es) × US$ 1,200.00" or null while the quantity/price is incomplete. */
  readonly basis: string | null;
  readonly totalCost: string;
  readonly totalSale: string;
  readonly profit: string;
  readonly margin: string;
  readonly isLoss: boolean;
  readonly complete: boolean;
}

export interface CurrencyTotals {
  readonly currency: Currency;
  readonly totalCost: string;
  readonly salePrice: string;
  readonly profit: string;
  readonly margin: string;
  readonly isLoss: boolean;
}

export interface BuilderSummary {
  readonly ledger: LedgerPreview;
  readonly lines: Readonly<Record<string, ChargeLinePreview>>;
  /** Native totals per currency (only meaningful when there are two). */
  readonly byCurrency: readonly CurrencyTotals[];
  /** Lines in a currency other than the quote's exist. */
  readonly usesTwoCurrencies: boolean;
  /** …and there is no usable rate, so no single total is shown. */
  readonly needsRate: boolean;
  readonly validity: Validity | null;
  /** Requirements still missing before the quote can be sent (issue-level validation). */
  readonly issueBlockers: readonly string[];
}

function tolerantAmount(amount: string, currency: Currency): number | null {
  if (!amount.trim()) return null;
  try {
    return parseAmount(amount, currency).amountMinor;
  } catch {
    return null;
  }
}

function tolerantQuantity(quantity: string | undefined, unit: BillingUnit): number | null {
  try {
    return parseQuantity(quantity?.trim() || '1', BILLING_UNIT_RULES[unit].decimals);
  } catch {
    return null;
  }
}

const EMPTY_LINE: ChargeLinePreview = { basis: null, totalCost: '—', totalSale: '—', profit: '—', margin: '—', isLoss: false, complete: false };

function ledgerOf(f: QuoteFinancials | null, incomplete: boolean): LedgerPreview {
  if (!f) return { salePrice: '—', totalCost: '—', profit: '—', margin: '—', markup: '—', isLoss: false, incomplete: true };
  return {
    salePrice: formatMoney(f.salePrice),
    totalCost: formatMoney(f.totalCost),
    profit: formatMoney(f.profit),
    margin: formatPercentBps(f.marginBps),
    markup: formatPercentBps(f.markupBps),
    isLoss: f.profit.amountMinor < 0,
    incomplete,
  };
}

export function builderSummary(draft: QuoteDraft, today: string): BuilderSummary {
  let incomplete = false;
  const lines: Record<string, ChargeLinePreview> = {};
  const items: CostItem[] = [];
  for (const c of draft.charges) {
    const currency = c.currency ?? draft.currency;
    const unit = c.unit ?? 'fixed';
    const cost = tolerantAmount(c.cost, currency);
    const sale = tolerantAmount(c.sale, currency);
    const quantityMilli = tolerantQuantity(c.quantity, unit);
    const complete = sale !== null && quantityMilli !== null && quantityMilli > 0 && (c.cost.trim() === '' || cost !== null);
    if (!complete) incomplete = true;
    const q = quantityMilli ?? 1000;
    try {
      const unitCost = money(cost ?? 0, currency);
      const unitSale = money(sale ?? 0, currency);
      const item: CostItem = {
        id: c.id,
        label: c.label,
        category: c.category,
        currency,
        unit,
        quantityMilli: q,
        unitCostMinor: unitCost.amountMinor,
        unitSaleMinor: unitSale.amountMinor,
        amountMinor: multiplyByQuantity(unitCost, q).amountMinor,
        saleMinor: multiplyByQuantity(unitSale, q).amountMinor,
      };
      items.push(item);
    } catch {
      incomplete = true;
      lines[c.id] = EMPTY_LINE;
    }
  }

  const rate = draftRate(draft).rate;
  let pricing: ReturnType<typeof priceQuote> | null = null;
  try {
    pricing = priceQuote({ currency: draft.currency, costItems: items, salePriceMinor: 0, exchangeRate: rate });
  } catch {
    incomplete = true;
  }

  for (const l of pricing?.lines ?? []) {
    const source = draft.charges.find((c) => c.id === l.id);
    const complete = source ? tolerantAmount(source.sale, l.currency) !== null && tolerantQuantity(source.quantity, l.unit) !== null : false;
    const unitText = l.unitSale ? formatMoney(l.unitSale) : '—';
    lines[l.id] = {
      basis: complete && l.unit !== 'fixed' ? `${formatQuantity(l.quantityMilli)} ${BILLING_UNIT_RULES[l.unit].short} × ${unitText}` : null,
      totalCost: formatMoney(l.totalCost),
      totalSale: l.totalSale ? formatMoney(l.totalSale) : '—',
      profit: l.profit ? formatMoney(l.profit) : '—',
      margin: formatPercentBps(l.marginBps),
      isLoss: (l.profit?.amountMinor ?? 0) < 0,
      complete,
    };
  }

  const byCurrency: CurrencyTotals[] = (pricing?.byCurrency ?? []).map((c) => ({
    currency: c.currency,
    totalCost: formatMoney(c.totalCost),
    salePrice: formatMoney(c.salePrice),
    profit: formatMoney(c.profit),
    margin: formatPercentBps(c.marginBps),
    isLoss: c.profit.amountMinor < 0,
  }));
  const usesTwoCurrencies = items.some((i) => i.currency !== draft.currency);

  return {
    ledger: ledgerOf(pricing?.total ?? null, incomplete),
    lines,
    byCurrency,
    usesTwoCurrencies,
    needsRate: (pricing?.missingRateFor.length ?? 0) > 0,
    validity: quoteValidity(draft.details.validUntil, today),
    issueBlockers: issueBlockers(draft),
  };
}

/**
 * Messages from the CENTRAL issue-level validation (the same rules that block
 * "Enviar" in the repository), shown so the user knows what is still missing.
 */
export function issueBlockers(draft: QuoteDraft): string[] {
  const parsed = validateQuoteDraft(draft);
  if (!parsed.ok) return [];
  const v = parsed.value;
  const result = validateForIssue({
    mode: v.mode,
    currency: v.currency,
    costItems: v.costItems,
    salePriceMinor: v.salePriceMinor,
    details: v.details,
    service: v.service ?? draftService(draft).service,
    exchangeRate: v.exchangeRate ?? null,
  });
  return [...new Set(result.errors.map((e) => e.message))].slice(0, 6);
}

/** Back-compatible ledger preview (used by earlier tests and the compact footer). */
export function previewLedger(draft: QuoteDraft): LedgerPreview {
  return builderSummary(draft, '1970-01-01').ledger;
}

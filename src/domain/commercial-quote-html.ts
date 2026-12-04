import type { CommercialQuote } from './commercial-quote';

/** Escapes text for HTML element and attribute contexts. Every dynamic value goes through it. */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/`/g, '&#96;');
}

const e = escapeHtml;

/** Multiline user text: escape first, then turn newlines into <br>. */
function multiline(value: string): string {
  return e(value).replace(/\r?\n/g, '<br>');
}

/**
 * Original A4 portrait template for the commercial quote. Self-contained:
 * inline CSS, system fonts, no scripts, no images, no external resources.
 */
export function renderCommercialQuoteHtml(q: CommercialQuote): string {
  const specs = q.specs.length
    ? `<section class="block">
        <h2>Especificaciones logísticas</h2>
        <table class="specs"><tbody>
          ${q.specs.map((s) => `<tr><th>${e(s.label)}</th><td>${e(s.value)}</td></tr>`).join('')}
        </tbody></table>
      </section>`
    : '';

  // Rows (not whole groups) avoid page breaks, so long categories flow onto the next page
  // with the repeated table header instead of being clipped.
  const sections = q.sections
    .map(
      (s) => `<tbody>
        <tr class="group-title"><td colspan="5">${e(s.title)}</td></tr>
        ${s.lines
          .map(
            (l) => `<tr class="line"><td class="concept">${e(l.concept)}</td><td class="unit">${e(l.unit ?? '—')}</td><td class="num">${e(l.quantity ?? '—')}</td><td class="num">${e(l.unitPrice ?? '—')}</td><td class="num total-col">${e(l.amount)}</td></tr>`,
          )
          .join('')}
        <tr class="subtotal"><td colspan="4">Subtotal ${e(s.title.toLowerCase())}</td><td class="num">${e(s.subtotal)}</td></tr>
      </tbody>`,
    )
    .join('');

  const totals =
    q.totals.length > 1
      ? `<table class="cur-totals"><tbody>${q.totals
          .map((t) => `<tr><th>Total en ${e(t.currencyLabel)}</th><td class="num">${e(t.amount)}</td></tr>`)
          .join('')}</tbody></table>`
      : '';

  const route = [
    ['Modalidad', q.service.transportMode],
    ['Servicio', q.service.serviceType],
    ['Operación', q.service.operationLabel],
    ['Incoterm', q.service.incoterm],
    ['Condición de pago', q.service.paymentTerms],
  ]
    .filter((pair): pair is [string, string] => !!pair[1])
    .map(([k, v]) => `<div class="chip"><span>${e(k)}</span><strong>${e(v)}</strong></div>`)
    .join('');

  return `<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>Cotización ${e(q.code)}</title>
<style>
  @page { size: A4 portrait; margin: 14mm 14mm 16mm 14mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: -apple-system, 'Helvetica Neue', Helvetica, Roboto, Arial, sans-serif; color: #1C172B; font-size: 10.5pt; line-height: 1.45; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .top { display: flex; justify-content: space-between; align-items: flex-start; padding-bottom: 14px; border-bottom: 2px solid #7C4DEB; }
  .brand { display: flex; align-items: center; gap: 10px; }
  .mark { width: 30px; }
  .mark i { display: block; height: 6px; border-radius: 3px; background: #7C4DEB; transform: skewX(-18deg); margin: 3px 0; }
  .mark i:nth-child(2) { width: 72%; margin-left: 4px; opacity: .8; }
  .mark i:nth-child(3) { width: 46%; margin-left: 8px; opacity: .6; }
  .word { font-size: 22pt; font-weight: 800; letter-spacing: -0.04em; color: #1C172B; }
  .tag { font-size: 8.5pt; color: #6B6280; margin-top: 2px; }
  .doc { text-align: right; }
  .doc .kind { font-size: 8.5pt; letter-spacing: .12em; color: #7C4DEB; font-weight: 700; }
  .doc .code { font-size: 15pt; font-weight: 700; }
  .doc .meta { font-size: 9pt; color: #4A4360; }
  .demo { margin-top: 10px; padding: 6px 10px; border-radius: 6px; background: #F3EEFF; color: #5B3BB8; font-size: 8.5pt; }
  .parties { display: flex; gap: 14px; margin-top: 16px; }
  .card { flex: 1; border: 1px solid #E6E0F5; border-radius: 10px; padding: 10px 12px; }
  .label { font-size: 8pt; color: #6B6280; letter-spacing: .04em; }
  .value { font-weight: 600; }
  .block { margin-top: 18px; }
  .keep { page-break-inside: avoid; break-inside: avoid; }
  h2 { page-break-after: avoid; break-after: avoid; }
  .card .value, .route .end strong { overflow-wrap: anywhere; word-break: break-word; }
  h2 { font-size: 10pt; letter-spacing: .06em; color: #7C4DEB; margin: 0 0 8px; }
  .route { display: flex; align-items: center; gap: 12px; padding: 12px 14px; background: #F8F6FD; border-radius: 10px; }
  .route .end { flex: 0 0 auto; max-width: 38%; }
  .route .end strong { display: block; font-size: 12pt; }
  .route .line { flex: 1; height: 2px; background: linear-gradient(90deg, #7C4DEB, #B9A3FF); }
  .chips { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
  .chip { border: 1px solid #E6E0F5; border-radius: 999px; padding: 3px 10px; font-size: 8.5pt; }
  .chip span { color: #6B6280; margin-right: 4px; }
  table { width: 100%; border-collapse: collapse; }
  .specs th { text-align: left; font-weight: 500; color: #4A4360; width: 38%; padding: 5px 8px 5px 0; border-bottom: 1px solid #EFEBF8; vertical-align: top; }
  .specs td { padding: 5px 0; border-bottom: 1px solid #EFEBF8; font-weight: 600; overflow-wrap: anywhere; word-break: break-word; }
  .specs tr { page-break-inside: avoid; }
  .charges { table-layout: fixed; }
  .charges col.c-concept { width: 40%; } .charges col.c-unit { width: 15%; } .charges col.c-qty { width: 11%; } .charges col.c-price { width: 16%; } .charges col.c-total { width: 18%; }
  .charges thead { display: table-header-group; }
  .charges thead th { text-align: left; font-size: 7.5pt; color: #6B6280; letter-spacing: .04em; padding: 6px 4px 6px 0; border-bottom: 1.5px solid #1C172B; }
  .charges thead th.num { text-align: right; padding-right: 0; padding-left: 4px; }
  .charges tr { page-break-inside: avoid; break-inside: avoid; }
  .group-title { page-break-after: avoid; break-after: avoid; }
  .group-title td { padding: 10px 0 4px; font-weight: 700; color: #5B3BB8; }
  .line td { padding: 5px 4px 5px 0; border-bottom: 1px solid #EFEBF8; vertical-align: top; }
  .concept { overflow-wrap: anywhere; word-break: break-word; }
  .unit { font-size: 9pt; color: #4A4360; overflow-wrap: anywhere; }
  .num { text-align: right; padding-left: 4px !important; padding-right: 0 !important; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
  .total-col { font-weight: 600; }
  .subtotal td { padding: 5px 0 8px; font-size: 9pt; color: #4A4360; font-weight: 600; }
  .cur-totals { margin-top: 10px; }
  .cur-totals th { text-align: left; font-weight: 500; color: #4A4360; padding: 4px 0; border-bottom: 1px solid #EFEBF8; }
  .cur-totals td { font-weight: 700; padding: 4px 0; border-bottom: 1px solid #EFEBF8; }
  .excl { margin: 8px 0 0; padding-left: 16px; font-size: 8.5pt; color: #3B3450; }
  .excl li { margin: 2px 0; }
  .total { display: flex; justify-content: space-between; align-items: center; gap: 12px; page-break-inside: avoid; margin-top: 12px; padding: 14px 18px; border-radius: 12px; background: #1C172B; color: #FFFFFF; }
  .total .t-label { font-size: 9pt; letter-spacing: .08em; color: #CFC4FF; }
  .total .t-cur { font-size: 8.5pt; color: #CFC4FF; }
  .fx { margin: 6px 2px 0; font-size: 8pt; color: #4A4360; }
  .total .t-value { font-size: 18pt; font-weight: 800; font-variant-numeric: tabular-nums; text-align: right; overflow-wrap: anywhere; }
  .terms { font-size: 9pt; color: #3B3450; }
  .sign { display: flex; gap: 18px; margin-top: 26px; page-break-inside: avoid; }
  .sign div { flex: 1; }
  .sign .line { border-bottom: 1px solid #1C172B; height: 40px; }
  .sign .cap { font-size: 8pt; color: #6B6280; margin-top: 4px; }
  .stamp { border: 1.5px dashed #B9A3FF; border-radius: 10px; height: 64px; display: flex; align-items: center; justify-content: center; color: #9A90B5; font-size: 8pt; }
  .foot { margin-top: 26px; padding-top: 8px; border-top: 1px solid #E6E0F5; display: flex; justify-content: space-between; font-size: 7.5pt; color: #8A8199; }
</style></head>
<body>
  <header class="top">
    <div>
      <div class="brand"><div class="mark"><i></i><i></i><i></i></div><div class="word">velocity</div></div>
      <div class="tag">Cotizá mejor. Operá con inteligencia. Mové tu negocio.</div>
    </div>
    <div class="doc">
      <div class="kind">COTIZACIÓN COMERCIAL</div>
      <div class="code">${e(q.code)}</div>
      <div class="meta">Emitida el ${e(q.issueDate)}</div>
      ${q.validUntil ? `<div class="meta">Válida hasta el ${e(q.validUntil)}</div>` : ''}
    </div>
  </header>
  ${q.isDemoData ? '<div class="demo">Documento de demostración generado con datos sintéticos. No constituye una oferta comercial real.</div>' : ''}

  <div class="parties">
    <div class="card"><div class="label">Cliente</div><div class="value">${e(q.customerName)}</div>
      ${q.contactName ? `<div class="label" style="margin-top:6px">Atención</div><div>${e(q.contactName)}</div>` : ''}</div>
    <div class="card"><div class="label">Moneda</div><div class="value">${e(q.currencyLabel)}</div>
      ${q.salesExecutive ? `<div class="label" style="margin-top:6px">Ejecutivo comercial</div><div>${e(q.salesExecutive)}</div>` : ''}</div>
  </div>

  <section class="block keep">
    <h2>Servicio y ruta</h2>
    <div class="route">
      <div class="end"><span class="label">Origen</span><strong>${e(q.service.origin)}</strong></div>
      <div class="line"></div>
      <div class="end" style="text-align:right"><span class="label">Destino</span><strong>${e(q.service.destination)}</strong></div>
    </div>
    <div class="chips">${route}</div>
  </section>

  ${specs}

  <section class="block">
    <h2>Detalle de cargos</h2>
    <table class="charges">
      <colgroup><col class="c-concept"><col class="c-unit"><col class="c-qty"><col class="c-price"><col class="c-total"></colgroup>
      <thead><tr><th>Concepto</th><th>Unidad</th><th class="num">Cantidad</th><th class="num">Precio unitario</th><th class="num">Total</th></tr></thead>
      ${sections}
    </table>
    ${totals}
    <div class="total">
      <div><div class="t-label">TOTAL COTIZADO</div><div class="t-cur">${e(q.totalMinor === null ? 'Por moneda, sin convertir' : q.currencyLabel)}</div></div>
      <div class="t-value">${e(q.total)}</div>
    </div>
    ${q.exchangeNote ? `<p class="fx">${e(q.exchangeNote)}</p>` : ''}
  </section>

  <section class="block">
    <h2>Condiciones y observaciones</h2>
    <div class="terms">${multiline(q.terms ?? '')}</div>
    ${q.exclusions.length ? `<div class="terms" style="margin-top:8px"><strong>No incluye:</strong></div><ul class="excl">${q.exclusions.map((x) => `<li>${e(x)}</li>`).join('')}</ul>` : ''}
  </section>

  <section class="sign">
    <div><div class="line"></div><div class="cap">Nombre y firma de aceptación</div></div>
    <div><div class="line"></div><div class="cap">Fecha</div></div>
    <div><div class="stamp">Sello</div></div>
  </section>

  <footer class="foot">
    <span>velocity · Cotización ${e(q.code)}</span>
    <span>Documento generado localmente en el dispositivo</span>
  </footer>
</body></html>`;
}

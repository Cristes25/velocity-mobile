import { ViewModel } from '@/core/view-model';
import type { QuoteRepository } from '@/data/repositories/contracts';
import { type CommercialQuote, toCommercialQuote } from '@/domain/commercial-quote';
import { renderCommercialQuoteHtml } from '@/domain/commercial-quote-html';
import type { GeneratedDocument, QuoteDocumentService } from '@/infrastructure/documents/quote-document-service';

const ID_PATTERN = /^[A-Za-z0-9-]{1,64}$/;

export type StudioBusy = 'generating' | 'sharing' | 'printing' | null;

export type QuoteStudioState =
  | { readonly status: 'loading' }
  | { readonly status: 'error'; readonly message: string }
  | {
      readonly status: 'ready';
      readonly quote: CommercialQuote;
      readonly document: { readonly fileName: string; readonly sizeLabel: string } | null;
      readonly busy: StudioBusy;
      readonly canShare: boolean;
      readonly message: string | null;
    };

function sizeLabel(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/**
 * Quote Studio: commercial preview, local PDF generation (works offline) and
 * native sharing. The PDF is a temporary plaintext file; it is deleted after
 * sharing and whenever the screen is popped.
 */
export class QuoteStudioViewModel extends ViewModel<QuoteStudioState> {
  private doc: GeneratedDocument | null = null;
  private html: string | null = null;

  constructor(
    private readonly quoteId: string,
    private readonly quotes: QuoteRepository,
    private readonly documents: QuoteDocumentService,
    private readonly today: () => string,
  ) {
    super({ status: 'loading' });
  }

  protected onAttach(): void {
    this.track(() => this.discardDocument());
    void this.load();
  }

  private async load(): Promise<void> {
    const run = this.beginRun();
    if (!ID_PATTERN.test(this.quoteId)) {
      this.emit({ status: 'error', message: 'El enlace de la cotización no es válido.' });
      return;
    }
    try {
      const [quote, canShare] = await Promise.all([
        this.quotes.getById(this.quoteId),
        this.documents.canShare().catch(() => false),
      ]);
      if (!run.isCurrent()) return;
      if (!quote) return this.emit({ status: 'error', message: 'La cotización no existe en este dispositivo.' });
      const dto = toCommercialQuote(quote, this.today());
      this.html = renderCommercialQuoteHtml(dto);
      this.emit({ status: 'ready', quote: dto, document: null, busy: null, canShare, message: null });
    } catch {
      if (run.isCurrent()) this.emit({ status: 'error', message: 'No se pudo preparar la cotización comercial.' });
    }
  }

  private ready() {
    const s = this.getState();
    return s.status === 'ready' ? s : null;
  }

  private patch(p: Partial<Extract<QuoteStudioState, { status: 'ready' }>>): void {
    const s = this.ready();
    if (s && this.isAttached) this.emit({ ...s, ...p });
  }

  private discardDocument(): void {
    if (this.doc) this.documents.discard(this.doc);
    this.doc = null;
  }

  private async ensureDocument(): Promise<GeneratedDocument | null> {
    const s = this.ready();
    if (!s || !this.html) return null;
    if (this.doc) return this.doc;
    this.patch({ busy: 'generating', message: null });
    try {
      const doc = await this.documents.createPdf(this.html, s.quote.code);
      if (!this.isAttached) {
        this.documents.discard(doc);
        return null;
      }
      this.doc = doc;
      this.patch({ busy: null, document: { fileName: doc.fileName, sizeLabel: sizeLabel(doc.sizeBytes) } });
      return doc;
    } catch {
      this.patch({ busy: null, message: 'No se pudo generar el PDF. Intente de nuevo.' });
      return null;
    }
  }

  async generate(): Promise<void> {
    if (this.ready()?.busy) return;
    this.discardDocument();
    this.patch({ document: null });
    await this.ensureDocument();
  }

  /** Shares the PDF, then deletes the temporary copy kept by Velocity. */
  async share(): Promise<void> {
    if (this.ready()?.busy) return;
    const doc = await this.ensureDocument();
    if (!doc) return;
    this.patch({ busy: 'sharing' });
    try {
      await this.documents.share(doc);
      this.discardDocument();
      this.patch({ busy: null, document: null, message: 'Documento compartido. La copia temporal se eliminó de Velocity.' });
    } catch {
      this.patch({ busy: null, message: 'No se pudo abrir el menú para compartir.' });
    }
  }

  async printPreview(): Promise<void> {
    if (this.ready()?.busy) return;
    const doc = await this.ensureDocument();
    if (!doc) return;
    this.patch({ busy: 'printing' });
    try {
      await this.documents.preview(doc);
      this.patch({ busy: null });
    } catch {
      this.patch({ busy: null, message: 'No se pudo abrir la vista de impresión.' });
    }
  }
}

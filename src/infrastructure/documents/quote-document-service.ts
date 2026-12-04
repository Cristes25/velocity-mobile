import { Directory, File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

/**
 * Generates and shares client PDFs. Port used by ViewModels; the Expo
 * implementation below is the only place that touches expo-print/expo-sharing.
 *
 * Security: a PDF must exist as a plain file for the OS share sheet to read it.
 * It is written to the app cache under `quote-exports/`, deleted right after
 * sharing / when the screen closes, and the folder is purged on every launch.
 */
export interface GeneratedDocument {
  readonly uri: string;
  readonly fileName: string;
  readonly sizeBytes: number;
}

export interface QuoteDocumentService {
  createPdf(html: string, fileBaseName: string): Promise<GeneratedDocument>;
  canShare(): Promise<boolean>;
  share(doc: GeneratedDocument): Promise<void>;
  /** Opens the OS print preview (lets the user view/print without sharing). */
  preview(doc: GeneratedDocument): Promise<void>;
  discard(doc: GeneratedDocument): void;
  purgeAll(): void;
}

export class DocumentError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'DocumentError';
  }
}

const EXPORT_DIR = 'quote-exports';
/** A4 in PostScript points (72 dpi). */
const A4 = { width: 595, height: 842 };

function safeBaseName(name: string): string {
  return name.replace(/[^A-Za-z0-9-]/g, '').slice(0, 40) || 'cotizacion';
}

export class ExpoQuoteDocumentService implements QuoteDocumentService {
  private directory(): Directory {
    const dir = new Directory(Paths.cache, EXPORT_DIR);
    if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
    return dir;
  }

  async createPdf(html: string, fileBaseName: string): Promise<GeneratedDocument> {
    let printed: File | null = null;
    try {
      const result = await Print.printToFileAsync({ html, width: A4.width, height: A4.height });
      printed = new File(result.uri);
      const fileName = `${safeBaseName(fileBaseName)}.pdf`;
      const target = new File(this.directory(), fileName);
      if (target.exists) target.delete();
      printed.move(target);
      return { uri: target.uri, fileName, sizeBytes: target.size ?? 0 };
    } catch (cause) {
      try {
        if (printed?.exists) printed.delete();
      } catch {
        // best effort
      }
      throw new DocumentError('No se pudo generar el PDF.', { cause });
    }
  }

  canShare(): Promise<boolean> {
    return Sharing.isAvailableAsync();
  }

  async share(doc: GeneratedDocument): Promise<void> {
    try {
      await Sharing.shareAsync(doc.uri, {
        mimeType: 'application/pdf',
        UTI: 'com.adobe.pdf',
        dialogTitle: `Compartir ${doc.fileName}`,
      });
    } catch (cause) {
      throw new DocumentError('No se pudo abrir el menú para compartir.', { cause });
    }
  }

  async preview(doc: GeneratedDocument): Promise<void> {
    try {
      await Print.printAsync({ uri: doc.uri });
    } catch (cause) {
      throw new DocumentError('No se pudo abrir la vista de impresión.', { cause });
    }
  }

  discard(doc: GeneratedDocument): void {
    try {
      const file = new File(doc.uri);
      if (file.exists) file.delete();
    } catch {
      // Best effort; purgeAll() runs again on next launch.
    }
  }

  purgeAll(): void {
    try {
      const dir = new Directory(Paths.cache, EXPORT_DIR);
      if (dir.exists) dir.delete();
    } catch {
      // Cache may be cleared by the OS at any time; nothing to do.
    }
  }
}

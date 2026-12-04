import { ViewModel } from '@/core/view-model';
import { InvalidTransitionError, NotFoundError, type ShipmentRepository } from '@/data/repositories/contracts';

export type EvidenceCaptureState =
  | { readonly status: 'ready'; readonly message: string | null }
  | { readonly status: 'processing' }
  | { readonly status: 'saved' };

interface EvidenceVault {
  importAndShred(id: string, plaintextUri: string): Promise<number>;
  discardPlaintext(plaintextUri: string): void;
  remove(id: string): void;
}

const ID_PATTERN = /^[A-Za-z0-9-]{1,64}$/;

/**
 * Turns a camera capture into protected evidence: the temporary plaintext file
 * is encrypted into the vault and deleted, then only metadata is committed to
 * the shipment (and queued for sync). If the commit fails the encrypted file
 * is removed so no orphan evidence remains.
 */
export class EvidenceCameraViewModel extends ViewModel<EvidenceCaptureState> {
  constructor(
    private readonly shipmentId: string,
    private readonly shipments: ShipmentRepository,
    private readonly vault: EvidenceVault,
    private readonly newId: () => string,
    private readonly clock: () => string = () => new Date().toISOString(),
  ) {
    super({ status: 'ready', message: ID_PATTERN.test(shipmentId) ? null : 'El envío solicitado no es válido.' });
  }

  protected onAttach(): void {}

  get isValidTarget(): boolean {
    return ID_PATTERN.test(this.shipmentId);
  }

  captureFailed(): void {
    this.emit({ status: 'ready', message: 'No se pudo tomar la fotografía. Intente de nuevo.' });
  }

  async processCapture(plaintextUri: string): Promise<void> {
    if (this.getState().status !== 'ready' || !this.isValidTarget) {
      this.vault.discardPlaintext(plaintextUri);
      return;
    }
    this.emit({ status: 'processing' });
    const id = this.newId();
    let stored = false;
    try {
      const sizeBytes = await this.vault.importAndShred(id, plaintextUri);
      stored = true;
      await this.shipments.addEvidence(this.shipmentId, {
        id,
        capturedAt: this.clock(),
        sizeBytes,
        mimeType: 'image/jpeg',
      });
      this.emit({ status: 'saved' });
    } catch (error) {
      if (stored) {
        try {
          this.vault.remove(id);
        } catch {
          // The orphan file is ciphertext only; nothing readable remains.
        }
      }
      const message =
        error instanceof InvalidTransitionError || error instanceof NotFoundError
          ? error.message
          : error instanceof Error && error.name === 'VaultError'
            ? error.message
            : 'No se pudo guardar la evidencia.';
      this.emit({ status: 'ready', message });
    }
  }
}

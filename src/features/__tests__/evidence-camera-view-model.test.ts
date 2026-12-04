import { InvalidTransitionError, type ShipmentRepository } from '@/data/repositories/contracts';

import { EvidenceCameraViewModel } from '../shipments/evidence-camera-view-model';

function fakeVault() {
  return {
    importAndShred: jest.fn(async () => 2048),
    discardPlaintext: jest.fn(),
    remove: jest.fn(),
  };
}

function fakeShipments(addEvidence: ShipmentRepository['addEvidence']): ShipmentRepository {
  return {
    list: jest.fn(),
    getById: jest.fn(),
    createFromQuote: jest.fn(),
    changeStatus: jest.fn(),
    addEvidence,
  } as unknown as ShipmentRepository;
}

const SHIPMENT = '11111111-1111-4111-8111-111111111111';

describe('EvidenceCameraViewModel', () => {
  it('encrypts the capture and stores only metadata on the shipment', async () => {
    const vault = fakeVault();
    const addEvidence = jest.fn(async () => ({}) as never);
    const vm = new EvidenceCameraViewModel(SHIPMENT, fakeShipments(addEvidence), vault, () => 'photo-1', () => '2026-12-03T12:00:00.000Z');
    vm.attach();
    await vm.processCapture('file:///cache/tmp.jpg');
    expect(vault.importAndShred).toHaveBeenCalledWith('photo-1', 'file:///cache/tmp.jpg');
    expect(addEvidence).toHaveBeenCalledWith(SHIPMENT, {
      id: 'photo-1',
      capturedAt: '2026-12-03T12:00:00.000Z',
      sizeBytes: 2048,
      mimeType: 'image/jpeg',
    });
    expect(vm.getState().status).toBe('saved');
    vm.detach();
  });

  it('removes the encrypted file when the shipment rejects the evidence', async () => {
    const vault = fakeVault();
    const addEvidence = jest.fn(async () => {
      throw new InvalidTransitionError('Cada envío admite hasta 10 fotografías de evidencia.');
    });
    const vm = new EvidenceCameraViewModel(SHIPMENT, fakeShipments(addEvidence), vault, () => 'photo-2');
    vm.attach();
    await vm.processCapture('file:///cache/tmp.jpg');
    expect(vault.remove).toHaveBeenCalledWith('photo-2');
    expect(vm.getState()).toEqual({ status: 'ready', message: 'Cada envío admite hasta 10 fotografías de evidencia.' });
    vm.detach();
  });

  it('discards the plaintext capture for an invalid target', async () => {
    const vault = fakeVault();
    const vm = new EvidenceCameraViewModel('bad/id', fakeShipments(jest.fn()), vault, () => 'p');
    vm.attach();
    await vm.processCapture('file:///cache/tmp.jpg');
    expect(vault.discardPlaintext).toHaveBeenCalledWith('file:///cache/tmp.jpg');
    expect(vault.importAndShred).not.toHaveBeenCalled();
    vm.detach();
  });
});

import type {
  DiscoveredDevice,
  GetAppAndVersionResponse,
} from '@ledgerhq/device-management-kit';
import {
  DeviceManagementKit,
  DeviceManagementKitBuilder,
} from '@ledgerhq/device-management-kit';
import { firstValueFrom } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';
import type { BuildTransactionResult, GetPublicKeyResult } from '../commands';
import { mockDmkTransportFactory, MockKadenaDevice } from '../mock';
import { KadenaSigner, SignerKadenaBuilder } from '../signer';

describe('KadenaSigner with DeviceManagementKit', (): void => {
  let mockDevice: MockKadenaDevice;
  let dmk: DeviceManagementKit;
  let sessionId: string;
  let signer: KadenaSigner;

  beforeEach(async (): Promise<void> => {
    mockDevice = new MockKadenaDevice();
    dmk = new DeviceManagementKitBuilder()
      .addTransport(mockDmkTransportFactory(mockDevice))
      .build();

    const discovered: DiscoveredDevice = await firstValueFrom(
      dmk.startDiscovering({}),
    );
    sessionId = await dmk.connect({ device: discovered });

    signer = new SignerKadenaBuilder({ dmk, sessionId }).build();
  });

  it('builds KadenaSigner correctly via builder', (): void => {
    expect(signer).toBeInstanceOf(KadenaSigner);
    expect(signer.sessionId).toBe(sessionId);
    expect(signer.dmk).toBe(dmk);
  });

  it('retrieves app version', async (): Promise<void> => {
    mockDevice.version = { major: 1, minor: 4, patch: 2 };
    const version: GetAppAndVersionResponse = await signer.getVersion();
    expect(version).toMatchObject({ name: 'Kadena', version: '1.4.2' });
  });

  it('retrieves public key and address silently', async (): Promise<void> => {
    const res: GetPublicKeyResult = await signer.getPublicKey("m/44'/626'/0'");
    expect(res.publicKey.length).toBe(64);
    expect(res.address).toBe(`k:${res.publicKey}`);
  });

  it('retrieves address via getAddress helper', async (): Promise<void> => {
    const addr: string = await signer.getAddress("m/44'/626'/0'");
    expect(addr.startsWith('k:')).toBe(true);
  });

  it('verifies address with prompt', async (): Promise<void> => {
    const res: GetPublicKeyResult = await signer.verifyAddress("m/44'/626'/1'");
    expect(res.publicKey.length).toBe(64);
    expect(res.address).toBe(`k:${res.publicKey}`);
    expect(mockDevice.history.some((h) => h.ins === 0x01)).toBe(true);
  });

  it('signs 32-byte hash with Uint8Array, 64-char hex string, and string payload', async (): Promise<void> => {
    const hash: Uint8Array = new Uint8Array(32).fill(0x5a);
    const sig1: Uint8Array = await signer.signHash("m/44'/626'/0'", hash);
    expect(sig1.length).toBe(64);

    const hexHash: string = '5a'.repeat(32);
    const sig2: Uint8Array = await signer.signHash("m/44'/626'/0'", hexHash);
    expect(sig2.length).toBe(64);

    const str32: string = '12345678901234567890123456789012';
    const sig3: Uint8Array = await signer.signHash("m/44'/626'/0'", str32);
    expect(sig3.length).toBe(64);
  });

  it('throws error when hash has invalid length', async (): Promise<void> => {
    await expect(
      signer.signHash("m/44'/626'/0'", new Uint8Array(20)),
    ).rejects.toThrow('Invalid hash length');
  });

  it('signs single chunk transaction via signTx and signTransaction alias', async (): Promise<void> => {
    const tx: string = '(coin.transfer "k:alice" "k:bob" 10.0)';
    const signature: Uint8Array = await signer.signTx("m/44'/626'/0'", tx);
    expect(signature.length).toBe(64);

    const sigAlias: Uint8Array = await signer.signTransaction(
      "m/44'/626'/0'",
      tx,
    );
    expect(sigAlias.length).toBe(64);
  });

  it('signs multi-chunk transaction when payload exceeds APDU limit', async (): Promise<void> => {
    const longCode: string = `(defun test-module-long-pact-code () "${'A'.repeat(600)}")`;
    const signature: Uint8Array = await signer.signTx(
      "m/44'/626'/0'",
      longCode,
    );
    expect(signature.length).toBe(64);

    const txExchanges = mockDevice.history.filter(
      (h): boolean => h.ins === 0x03,
    );
    expect(txExchanges.length).toBeGreaterThanOrEqual(3);
    expect(txExchanges[txExchanges.length - 1]!.p1).toBe(0x80);
  });

  it('signs structured transfer transaction (single chunk and multi-chunk)', async (): Promise<void> => {
    const res: BuildTransactionResult = await signer.signTransferTx({
      recipient:
        'k:1111111111111111111111111111111111111111111111111111111111111111',
      amount: '5.0',
      chainId: 0,
      network: 'mainnet01',
    });

    expect(res.signature.length).toBe(128);
    expect(res.pubkey.length).toBe(64);
    expect(res.pact_command.cmd).toContain('coin.transfer');

    // Multi-chunk transfer
    const resBig: BuildTransactionResult = await signer.signTransferTx({
      recipient:
        'k:1111111111111111111111111111111111111111111111111111111111111111',
      amount: '5.0',
      chainId: 0,
      network: 'mainnet01',
      module: 'very-long-module-name-that-causes-chunking-'.repeat(8),
      namespace: 'custom-long-namespace-'.repeat(5),
    });
    expect(resBig.signature.length).toBe(128);
  });

  it('signs structured transfer-create transaction', async (): Promise<void> => {
    const res: BuildTransactionResult = await signer.signTransferCreateTx({
      recipient:
        'k:2222222222222222222222222222222222222222222222222222222222222222',
      amount: '12.34',
      chainId: 1,
      network: 'mainnet01',
    });

    expect(res.signature.length).toBe(128);
    expect(res.pact_command.cmd).toContain('coin.transfer-create');
  });

  it('signs structured transfer-crosschain transaction', async (): Promise<void> => {
    const res: BuildTransactionResult = await signer.signTransferCrossChainTx({
      recipient:
        'k:3333333333333333333333333333333333333333333333333333333333333333',
      targetChain: 2,
      amount: '100.0',
      chainId: 0,
      network: 'mainnet01',
    });

    expect(res.signature.length).toBe(128);
    expect(res.pact_command.cmd).toContain('coin.transfer-crosschain');
  });

  it('throws when cross-chain transfer recipient chain is identical to sender chain', async (): Promise<void> => {
    await expect(
      signer.signTransferCrossChainTx({
        recipient:
          'k:3333333333333333333333333333333333333333333333333333333333333333',
        targetChain: 0,
        amount: '100.0',
        chainId: 0,
        network: 'mainnet01',
      }),
    ).rejects.toThrow(
      "Recipient chainId is same as sender's in a cross-chain transfer.",
    );
  });

  it('handles device locked error appropriately', async (): Promise<void> => {
    mockDevice.simulateDeviceLocked = true;
    await expect(signer.getPublicKey("m/44'/626'/0'")).rejects.toThrow(
      'Ledger device is locked',
    );
  });

  it('handles user rejection error appropriately', async (): Promise<void> => {
    mockDevice.simulateUserRejection = true;
    await expect(
      signer.signHash("m/44'/626'/0'", new Uint8Array(32)),
    ).rejects.toThrow('User rejected the request');
  });

  it('handles version and signing failures gracefully', async (): Promise<void> => {
    mockDevice.simulateAppNotOpen = true;
    await expect(signer.getVersion()).rejects.toThrow();
    await expect(signer.signTx("m/44'/626'/0'", 'tx')).rejects.toThrow();
    await expect(
      signer.signTransferTx({
        recipient: 'k:addr',
        amount: 1,
        chainId: 0,
        network: 'n',
      }),
    ).rejects.toThrow();
  });
});

import type {
  DiscoveredDevice,
  GetAppAndVersionResponse,
  TransportFactory,
} from '@ledgerhq/device-management-kit';
import {
  DeviceManagementKit,
  DeviceManagementKitBuilder,
} from '@ledgerhq/device-management-kit';
import { firstValueFrom } from 'rxjs';
import { describe, expect, it, test } from 'vitest';
import type { GetPublicKeyResult } from '../commands';
import { KadenaCommandError } from '../errors';
import { KadenaLedgerClient } from '../KadenaLedgerClient';
import { mockDmkTransportFactory, MockKadenaDevice } from '../mock';
import type { BuildTransactionResult } from '../types';

describe('KadenaLedgerClient', (): void => {
  async function createTestClient(
    mockDevice: MockKadenaDevice = new MockKadenaDevice(),
  ): Promise<KadenaLedgerClient> {
    const factory: TransportFactory = mockDmkTransportFactory(mockDevice);
    return KadenaLedgerClient.createWithTransport(factory);
  }

  describe('initialization and transport connection', (): void => {
    test('initializes via createWithTransport and queries version', async (): Promise<void> => {
      const client: KadenaLedgerClient = await createTestClient();
      const version: GetAppAndVersionResponse = await client.getVersion();
      expect(version).toMatchObject({ name: 'Kadena', version: '1.2.0' });
    });

    it('constructs directly with { dmk, sessionId } and queries version', async (): Promise<void> => {
      const mockDevice: MockKadenaDevice = new MockKadenaDevice();
      const dmk: DeviceManagementKit = new DeviceManagementKitBuilder()
        .addTransport(mockDmkTransportFactory(mockDevice))
        .build();

      const discovered: DiscoveredDevice = await firstValueFrom(
        dmk.startDiscovering({}),
      );
      const sessionId: string = await dmk.connect({ device: discovered });

      const client: KadenaLedgerClient = new KadenaLedgerClient({
        dmk,
        sessionId,
      });
      expect(client).toBeInstanceOf(KadenaLedgerClient);
      const version: GetAppAndVersionResponse = await client.getVersion();
      expect(version).toMatchObject({ name: 'Kadena', version: '1.2.0' });
      await expect(client.close()).resolves.toBeUndefined();
    });
  });

  describe('public key and address derivation', (): void => {
    test('retrieves public key and address without prompt and with prompt', async (): Promise<void> => {
      const client: KadenaLedgerClient = await createTestClient();
      const resultNoPrompt: GetPublicKeyResult = await client.getPublicKey(
        "m/44'/626'/0'",
        false,
      );
      expect(resultNoPrompt.publicKey).toHaveLength(64);
      expect(resultNoPrompt.address).toBe(`k:${resultNoPrompt.publicKey}`);

      const resultPrompt: GetPublicKeyResult = await client.getPublicKey(
        "m/44'/626'/0'",
        true,
      );
      expect(resultPrompt.publicKey).toBe(resultNoPrompt.publicKey);

      const address: string = await client.getAddress("m/44'/626'/0'");
      expect(address).toBe(`k:${resultNoPrompt.publicKey}`);
    });

    test('verifies address with on-screen prompt', async (): Promise<void> => {
      const mockDevice: MockKadenaDevice = new MockKadenaDevice();
      const client: KadenaLedgerClient = await createTestClient(mockDevice);
      const verified: GetPublicKeyResult =
        await client.verifyAddress("m/44'/626'/1'");
      expect(verified.publicKey).toHaveLength(64);
      expect(verified.address).toBe(`k:${verified.publicKey}`);
      expect(mockDevice.history.some((h) => h.ins === 0x01)).toBe(true);
    });
  });

  describe('hash signing', (): void => {
    test('signs 32-byte hash with Uint8Array, 64-char hex string, and string payload', async (): Promise<void> => {
      const client: KadenaLedgerClient = await createTestClient();
      const hash: Uint8Array = new Uint8Array(32).fill(0x5a);
      const sig1: Uint8Array = await client.signHash("m/44'/626'/0'", hash);
      expect(sig1).toHaveLength(64);

      const hexHash: string = '5a'.repeat(32);
      const sig2: Uint8Array = await client.signHash("m/44'/626'/0'", hexHash);
      expect(sig2).toHaveLength(64);

      const str32: string = '12345678901234567890123456789012';
      const sig3: Uint8Array = await client.signHash("m/44'/626'/0'", str32);
      expect(sig3).toHaveLength(64);
    });

    test('throws error when hash has invalid length', async (): Promise<void> => {
      const client: KadenaLedgerClient = await createTestClient();
      await expect(
        client.signHash("m/44'/626'/0'", new Uint8Array(20)),
      ).rejects.toThrow('Invalid hash length');
    });
  });

  describe('transaction signing', (): void => {
    test('signs single chunk transaction via signTx and signTransaction', async (): Promise<void> => {
      const client: KadenaLedgerClient = await createTestClient();
      const tx: string = '(coin.transfer "k:alice" "k:bob" 10.0)';
      const sig1: Uint8Array = await client.signTx("m/44'/626'/0'", tx);
      expect(sig1).toHaveLength(64);

      const sig2: Uint8Array = await client.signTransaction(
        "m/44'/626'/0'",
        tx,
      );
      expect(sig2).toEqual(sig1);
    });

    test('signs multi-chunk transaction when payload exceeds APDU limit', async (): Promise<void> => {
      const mockDevice: MockKadenaDevice = new MockKadenaDevice();
      const client: KadenaLedgerClient = await createTestClient(mockDevice);
      const longCode: string = `(defun test-module-long-pact-code () "${'A'.repeat(600)}")`;
      const signature: Uint8Array = await client.signTx(
        "m/44'/626'/0'",
        longCode,
      );
      expect(signature).toHaveLength(64);

      const txExchanges = mockDevice.history.filter(
        (h): boolean => h.ins === 0x03,
      );
      expect(txExchanges.length).toBeGreaterThanOrEqual(3);
      expect(txExchanges.every((h): boolean => h.p1 === 0x00)).toBe(true);
    });
  });

  describe('structured transfer signing', (): void => {
    test('signs structured transfer transaction (single chunk and multi-chunk)', async (): Promise<void> => {
      const client: KadenaLedgerClient = await createTestClient();

      const t1: BuildTransactionResult = await client.signTransferTx({
        recipient:
          'k:1111111111111111111111111111111111111111111111111111111111111111',
        amount: '5.0',
        chainId: 0,
        network: 'mainnet01',
      });
      expect(t1.signature).toHaveLength(128);
      expect(t1.pubkey).toHaveLength(64);
      expect(t1.pactPayload.cmd).toContain('coin.transfer');

      const t2: BuildTransactionResult = await client.signTransferTx({
        recipient:
          'k:1111111111111111111111111111111111111111111111111111111111111111',
        amount: '5.0',
        chainId: 0,
        network: 'mainnet01',
        module: 'very-long-module-name-that-causes-chunking-'.repeat(8),
        namespace: 'custom-long-namespace-'.repeat(5),
      });
      expect(t2.signature).toHaveLength(128);
    });

    test('signs structured transfer-create transaction', async (): Promise<void> => {
      const client: KadenaLedgerClient = await createTestClient();
      const res: BuildTransactionResult = await client.signTransferCreateTx({
        recipient:
          'k:2222222222222222222222222222222222222222222222222222222222222222',
        amount: '12.34',
        chainId: 1,
        network: 'mainnet01',
      });

      expect(res.signature).toHaveLength(128);
      expect(res.pactPayload.cmd).toContain('coin.transfer-create');
    });

    test('signs structured transfer-crosschain transaction', async (): Promise<void> => {
      const client: KadenaLedgerClient = await createTestClient();
      const res: BuildTransactionResult = await client.signTransferCrossChainTx(
        {
          recipient:
            'k:3333333333333333333333333333333333333333333333333333333333333333',
          targetChain: 2,
          amount: '100.0',
          chainId: 0,
          network: 'mainnet01',
        },
      );

      expect(res.signature).toHaveLength(128);
      expect(res.pactPayload.cmd).toContain('coin.transfer-crosschain');
    });

    test('throws when cross-chain transfer recipient chain is identical to sender chain', async (): Promise<void> => {
      const client: KadenaLedgerClient = await createTestClient();
      await expect(
        client.signTransferCrossChainTx({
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
  });

  describe('error handling', (): void => {
    test('handles device locked error appropriately', async (): Promise<void> => {
      const devLocked: MockKadenaDevice = new MockKadenaDevice();
      devLocked.simulateDeviceLocked = true;
      const client: KadenaLedgerClient = await createTestClient(devLocked);
      await expect(client.getPublicKey("m/44'/626'/0'")).rejects.toThrow(
        'Ledger device is locked',
      );
    });

    test('handles user rejection error appropriately', async (): Promise<void> => {
      const devReject: MockKadenaDevice = new MockKadenaDevice();
      devReject.simulateUserRejection = true;
      const client: KadenaLedgerClient = await createTestClient(devReject);
      await expect(
        client.signHash("m/44'/626'/0'", new Uint8Array(32)),
      ).rejects.toThrow('User rejected the request');
    });

    test('handles version and signing failures gracefully', async (): Promise<void> => {
      const devClosed: MockKadenaDevice = new MockKadenaDevice();
      devClosed.simulateAppNotOpen = true;
      const client: KadenaLedgerClient = await createTestClient(devClosed);

      try {
        await client.getVersion();
        expect.unreachable('Should have thrown');
      } catch (err: unknown) {
        expect(err instanceof KadenaCommandError).toBeTruthy();
        if (err instanceof KadenaCommandError) {
          expect(err.message).toBe(
            'Kadena app is not open on the Ledger device.',
          );
        }
      }

      await expect(client.signTx("m/44'/626'/0'", 'tx')).rejects.toThrow();
      await expect(
        client.signTransferTx({
          recipient: 'k:addr',
          amount: 1,
          chainId: 0,
          network: 'n',
        }),
      ).rejects.toThrow();
    });

    test('handles device locked in getVersion as KadenaCommandError', async (): Promise<void> => {
      const devLocked: MockKadenaDevice = new MockKadenaDevice();
      devLocked.simulateDeviceLocked = true;
      const client: KadenaLedgerClient = await createTestClient(devLocked);

      try {
        await client.getVersion();
        expect.unreachable('Should have thrown');
      } catch (err: unknown) {
        expect(err instanceof KadenaCommandError).toBe(true);
        expect(String(err)).toBe(
          'Ledger device is locked. Please unlock it with your PIN.',
        );
        if (err instanceof KadenaCommandError) {
          expect(err.errorCode).toBe('5515');
          expect(err.message).toBe(
            'Ledger device is locked. Please unlock it with your PIN.',
          );
        }
      }
    });
  });
});

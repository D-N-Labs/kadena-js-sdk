import type {
  GetAppAndVersionResponse,
  TransportFactory,
} from '@ledgerhq/device-management-kit';
import { describe, expect, test } from 'vitest';
import type { BuildTransactionResult, GetPublicKeyResult } from '../commands';
import { KadenaLedgerClient } from '../KadenaLedgerClient';
import { mockDmkTransportFactory } from '../mock/MockDmkTransport';
import { MockKadenaDevice } from '../mock/MockKadenaDevice';
import { KadenaSigner } from '../signer/KadenaSigner';

describe('KadenaLedgerClient', (): void => {
  async function createTestClient(
    mockDevice: MockKadenaDevice = new MockKadenaDevice(),
  ): Promise<KadenaLedgerClient> {
    const factory: TransportFactory = mockDmkTransportFactory(mockDevice);
    return KadenaLedgerClient.createWithTransport(factory);
  }

  test('retrieves app version successfully via transport interface', async (): Promise<void> => {
    const client: KadenaLedgerClient = await createTestClient();
    const version: GetAppAndVersionResponse = await client.getVersion();
    expect(version).toMatchObject({ name: 'Kadena', version: '1.2.0' });
    expect(client.signer).toBeInstanceOf(KadenaSigner);
  });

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
    const client: KadenaLedgerClient = await createTestClient();
    const verified: GetPublicKeyResult =
      await client.verifyAddress("m/44'/626'/0'");
    expect(verified.publicKey).toHaveLength(64);
    expect(verified.address).toBe(`k:${verified.publicKey}`);
  });

  test('signs 32-byte hash and returns 64-byte signature', async (): Promise<void> => {
    const client: KadenaLedgerClient = await createTestClient();
    const hash: Uint8Array = new Uint8Array(32).fill(42);
    const signature: Uint8Array = await client.signHash("m/44'/626'/0'", hash);
    expect(signature).toHaveLength(64);
  });

  test('signs transaction payload via signTx and signTransaction', async (): Promise<void> => {
    const client: KadenaLedgerClient = await createTestClient();
    const tx: string = '{"exec":{"code":"(+ 1 2)","data":{}}}';
    const sig1: Uint8Array = await client.signTx("m/44'/626'/0'", tx);
    expect(sig1).toHaveLength(64);

    const sig2: Uint8Array = await client.signTransaction("m/44'/626'/0'", tx);
    expect(sig2).toEqual(sig1);
  });

  test('signs structured transfers (transfer, transfer-create, transfer-crosschain)', async (): Promise<void> => {
    const client: KadenaLedgerClient = await createTestClient();

    const t1: BuildTransactionResult = await client.signTransferTx({
      recipient: 'k:1111',
      amount: 10,
      chainId: 0,
      network: 'mainnet01',
    });
    expect(t1.signature).toBeDefined();
    expect(t1.pact_command.cmd).toContain('coin.transfer');

    const t2: BuildTransactionResult = await client.signTransferCreateTx({
      recipient: 'k:2222',
      amount: '20.0',
      chainId: 0,
      network: 'mainnet01',
    });
    expect(t2.signature).toBeDefined();
    expect(t2.pact_command.cmd).toContain('coin.transfer-create');

    const t3: BuildTransactionResult = await client.signTransferCrossChainTx({
      recipient: 'k:3333',
      amount: 5,
      chainId: 0,
      targetChain: 1,
      network: 'mainnet01',
    });
    expect(t3.signature).toBeDefined();
    expect(t3.pact_command.cmd).toContain('coin.transfer-crosschain');

    await expect(
      client.signTransferCrossChainTx({
        recipient: 'k:3333',
        amount: 5,
        chainId: 0,
        targetChain: 0,
        network: 'mainnet01',
      }),
    ).rejects.toThrow(
      "Recipient chainId is same as sender's in a cross-chain transfer.",
    );
  });

  test('throws on user rejection, app closed, or device locked', async (): Promise<void> => {
    const devReject: MockKadenaDevice = new MockKadenaDevice();
    devReject.simulateUserRejection = true;
    const clientReject: KadenaLedgerClient = await createTestClient(devReject);
    await expect(clientReject.getPublicKey("m/44'/626'/0'")).rejects.toThrow();

    const devClosed: MockKadenaDevice = new MockKadenaDevice();
    devClosed.simulateAppNotOpen = true;
    const clientClosed: KadenaLedgerClient = await createTestClient(devClosed);
    await expect(clientClosed.getVersion()).rejects.toThrow();

    const devLocked: MockKadenaDevice = new MockKadenaDevice();
    devLocked.simulateDeviceLocked = true;
    const clientLocked: KadenaLedgerClient = await createTestClient(devLocked);
    await expect(clientLocked.getPublicKey("m/44'/626'/0'")).rejects.toThrow();
  });

  test('initializes with KadenaSigner directly and closes session', async (): Promise<void> => {
    const client: KadenaLedgerClient = await createTestClient();
    const directClient: KadenaLedgerClient = new KadenaLedgerClient(
      client.signer,
    );
    expect(directClient.signer).toBe(client.signer);

    await expect(directClient.close()).resolves.toBeUndefined();
  });
});

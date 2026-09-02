import type { HexString } from '@dn-labs/kadena-types/encoding';
import { hexToBin } from '@dn-labs/kadena-utils/crypto';
import type { IHardwareAccount } from '@dn-labs/wallet-sdk';
import type {
  GetAppAndVersionResponse,
  TransportFactory,
} from '@ledgerhq/device-management-kit';
import { describe, expect, test } from 'vitest';
import type { BuildTransactionResult } from '../commands';
import { KadenaLedgerClient } from '../KadenaLedgerClient';
import { LedgerWallet } from '../LedgerWallet';
import { mockDmkTransportFactory, MockKadenaDevice } from '../mock';

describe('LedgerWallet', (): void => {
  async function createTestWallet(
    mockDevice: MockKadenaDevice = new MockKadenaDevice(),
  ): Promise<LedgerWallet> {
    const factory: TransportFactory = mockDmkTransportFactory(mockDevice);
    return LedgerWallet.fromTransport(factory);
  }

  test('initializes and queries app version via transport factory', async (): Promise<void> => {
    const wallet: LedgerWallet = await createTestWallet();
    const version: GetAppAndVersionResponse = await wallet.getVersion();
    expect(version).toMatchObject({ name: 'Kadena', version: '1.2.0' });
    expect(wallet.signer).toBeDefined();
  });

  test('retrieves public key directly for index 0 and custom index', async (): Promise<void> => {
    const wallet: LedgerWallet = await createTestWallet();

    const pk0: HexString = await wallet.getPublicKey();
    const pk1: HexString = await wallet.getPublicKey(1);
    const pk2: HexString = await wallet.getPublicKey({ index: 2 });

    expect(pk0).toHaveLength(64);
    expect(pk1).toHaveLength(64);
    expect(pk2).toHaveLength(64);
    expect(pk0).not.toBe(pk1);
  });

  test('creates IHardwareAccount with correct type and properties', async (): Promise<void> => {
    const wallet: LedgerWallet = await createTestWallet();

    const account: IHardwareAccount = await wallet.getAccount(0);

    expect(account.type).toBe('hardware');
    expect(account.index).toBe(0);
    expect(account.publicKey).toHaveLength(64);
    expect(account.address).toBe(`k:${account.publicKey}`);
    expect(account.scheme.id).toBe('kadena-ledger');
  });

  test('IHardwareAccount throws when attempting to export private key', async (): Promise<void> => {
    const wallet: LedgerWallet = await createTestWallet();

    const account: IHardwareAccount = await wallet.getAccount(0);

    expect((): void => {
      // @ts-expect-error getKeyPair does not exist on IHardwareAccount type, but testing runtime safeguard
      account.getKeyPair();
    }).toThrow('Account does not have an exportable keypair (type: hardware).');
  });

  test('IHardwareAccount signs payload and verifiably validates with verify()', async (): Promise<void> => {
    const wallet: LedgerWallet = await createTestWallet();

    const account: IHardwareAccount = await wallet.getAccount(0);
    const payload: string =
      '(transfer-create "k:sender" "k:receiver" (read-keyset "guard") 1)';

    const signature: Uint8Array = await account.sign(payload);
    expect(signature).toHaveLength(64);

    const isValid: boolean = account.verify(payload, signature);
    expect(isValid).toBe(true);

    const isInvalid: boolean = account.verify('tampered payload', signature);
    expect(isInvalid).toBe(false);
  });

  test('LedgerWallet.sign() signs directly using wallet derivation options', async (): Promise<void> => {
    const wallet: LedgerWallet = await createTestWallet();

    const payload: Uint8Array = new Uint8Array([10, 20, 30]);
    const sig: Uint8Array = await wallet.sign(payload, { index: 3 });
    const pk: HexString = await wallet.getPublicKey(3);

    const isValid: boolean = wallet.verify(payload, sig, hexToBin(pk));
    expect(isValid).toBe(true);
  });

  test('handles user rejection gracefully during account signing', async (): Promise<void> => {
    const mockDev: MockKadenaDevice = new MockKadenaDevice();
    const wallet: LedgerWallet = await createTestWallet(mockDev);

    const account: IHardwareAccount = await wallet.getAccount(0);

    mockDev.simulateUserRejection = true;
    await expect(account.sign('payload')).rejects.toThrow();
  });

  test('signs transfer, transferCreate, and transferCrossChain via LedgerWallet', async (): Promise<void> => {
    const wallet: LedgerWallet = await createTestWallet();

    const res1: BuildTransactionResult = await wallet.signTransfer({
      recipient: 'k:1111',
      amount: '10.0',
      chainId: 0,
      network: 'mainnet01',
    });
    expect(res1.signature).toBeDefined();

    const res2: BuildTransactionResult = await wallet.signTransferCreate({
      recipient: 'k:2222',
      amount: '20.0',
      chainId: 0,
      network: 'mainnet01',
    });
    expect(res2.signature).toBeDefined();

    const res3: BuildTransactionResult = await wallet.signTransferCrossChain({
      recipient: 'k:3333',
      amount: '30.0',
      chainId: 0,
      targetChain: 1,
      network: 'mainnet01',
    });
    expect(res3.signature).toBeDefined();
  });

  test('supports pathParams object in verifyAddress, getAccount, and sign', async (): Promise<void> => {
    const mockDev: MockKadenaDevice = new MockKadenaDevice();
    const factory: TransportFactory = mockDmkTransportFactory(mockDev);
    const client: KadenaLedgerClient =
      await KadenaLedgerClient.createWithTransport(factory);
    const wallet: LedgerWallet = new LedgerWallet(client);

    expect(wallet.client).toBe(client);
    expect(wallet.scheme.id).toBe('kadena-ledger');

    const addr: { publicKey: HexString; address: string } =
      await wallet.verifyAddress({ pathParams: { index: 2 } });
    expect(addr.publicKey).toHaveLength(64);

    const acc: IHardwareAccount = await wallet.getAccount({
      pathParams: { index: 2 },
      prompt: false,
    });
    expect(acc.index).toBe(2);

    const hashSig: Uint8Array = await acc.sign(new Uint8Array(32).fill(0x77));
    expect(hashSig).toHaveLength(64);

    const directHashSig: Uint8Array = await wallet.sign(
      new Uint8Array(32).fill(0x88),
      {
        pathParams: { index: 1 },
      },
    );
    expect(directHashSig).toHaveLength(64);
  });

  test('guards against operations on closed wallet', async (): Promise<void> => {
    const wallet: LedgerWallet = await createTestWallet();

    await wallet.close();

    await expect(wallet.getVersion()).rejects.toThrow(
      'LedgerWallet has been closed.',
    );
    await expect(wallet.getAccount(0)).rejects.toThrow(
      'LedgerWallet has been closed.',
    );
    await expect(wallet.getPublicKey(0)).rejects.toThrow(
      'LedgerWallet has been closed.',
    );
    await expect(wallet.sign('test')).rejects.toThrow(
      'LedgerWallet has been closed.',
    );
  });

  test('exposes client, signer, and scheme getters', async (): Promise<void> => {
    const wallet: LedgerWallet = await createTestWallet();

    expect(wallet.client).toBeDefined();
    expect(wallet.signer).toBeDefined();
    expect(wallet.scheme.id).toBe('kadena-ledger');
  });
});

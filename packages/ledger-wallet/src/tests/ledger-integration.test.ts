import type { HexString } from '@dn-labs/kadena-types/encoding';
import { hexToBin, toHex } from '@dn-labs/kadena-utils/crypto';
import type { IHardwareAccount } from '@dn-labs/wallet-sdk';
import type {
  GetAppAndVersionResponse,
  TransportFactory,
} from '@ledgerhq/device-management-kit';
import { describe, expect, test } from 'vitest';
import type { BuildTransactionResult, GetPublicKeyResult } from '../commands';
import { KadenaLedgerClient } from '../KadenaLedgerClient';
import { LedgerWallet } from '../LedgerWallet';
import { mockDmkTransportFactory, MockKadenaDevice } from '../mock';

describe('Ledger Kadena Integration Suite', (): void => {
  async function createClient(
    mockDevice: MockKadenaDevice = new MockKadenaDevice(),
  ): Promise<KadenaLedgerClient> {
    const factory: TransportFactory = mockDmkTransportFactory(mockDevice);
    return KadenaLedgerClient.createWithTransport(factory);
  }

  async function createWallet(
    mockDevice: MockKadenaDevice = new MockKadenaDevice(),
  ): Promise<LedgerWallet> {
    const factory: TransportFactory = mockDmkTransportFactory(mockDevice);
    return LedgerWallet.fromTransport(factory);
  }

  describe('Transport Interface & Handshake', (): void => {
    test('exchanges GET_APP_AND_VERSION and parses app and version', async (): Promise<void> => {
      const client: KadenaLedgerClient = await createClient();
      const version: GetAppAndVersionResponse = await client.getVersion();
      expect(version).toMatchObject({ name: 'Kadena', version: '1.2.0' });
    });

    test('exchanges GET_PUBLIC_KEY for silent address derivation', async (): Promise<void> => {
      const client: KadenaLedgerClient = await createClient();
      const result: GetPublicKeyResult = await client.getPublicKey(
        "m/44'/626'/0'",
        false,
      );
      expect(result.publicKey).toHaveLength(64);
      expect(result.address).toBe(`k:${result.publicKey}`);
    });

    test('exchanges PROMPT_PUBLIC_KEY for on-screen user verification', async (): Promise<void> => {
      const client: KadenaLedgerClient = await createClient();
      const result: GetPublicKeyResult =
        await client.verifyAddress("m/44'/626'/0'");
      expect(result.publicKey).toHaveLength(64);
      expect(result.address).toBe(`k:${result.publicKey}`);
    });
  });

  describe('Cryptographic Hash Signing', (): void => {
    test('signs 32-byte transaction hash and verifies against device public key', async (): Promise<void> => {
      const client: KadenaLedgerClient = await createClient();
      const path: string = "m/44'/626'/0'";

      const { publicKey }: GetPublicKeyResult = await client.getPublicKey(path);

      // 32-byte Blake2b / SHA-256 hash
      const txHash: Uint8Array = new Uint8Array(32);
      for (let i: number = 0; i < 32; i++) txHash[i] = (i * 13 + 7) & 0xff;

      const signature: Uint8Array = await client.signHash(path, txHash);
      expect(signature).toHaveLength(64);

      // Verify signature
      const wallet: LedgerWallet = new LedgerWallet(client);
      const isValid: boolean = wallet.verify(
        txHash,
        signature,
        hexToBin(publicKey),
      );
      expect(isValid).toBe(true);

      const isInvalid: boolean = wallet.verify(
        new Uint8Array(32).fill(0),
        signature,
        hexToBin(publicKey),
      );
      expect(isInvalid).toBe(false);
    });

    test('accepts 64-char hex string as hash input', async (): Promise<void> => {
      const client: KadenaLedgerClient = await createClient();
      const path: string = "m/44'/626'/0'";

      const hexHash: HexString = toHex(
        '11223344556677889900aabbccddeeff11223344556677889900aabbccddeeff',
      );
      const signature: Uint8Array = await client.signHash(path, hexHash);
      expect(signature).toHaveLength(64);
    });

    test('rejects hash input that is not 32 bytes', async (): Promise<void> => {
      const client: KadenaLedgerClient = await createClient();

      await expect(
        client.signHash("m/44'/626'/0'", new Uint8Array(16)),
      ).rejects.toThrow('Invalid hash length');
    });
  });

  describe('Transaction Signing with Transport APDU Streaming', (): void => {
    test('signs small transaction payload in a single chunk', async (): Promise<void> => {
      const client: KadenaLedgerClient = await createClient();
      const path: string = "m/44'/626'/0'";

      const smallTx: string =
        '{"code":"(coin.transfer \\"sender\\" \\"receiver\\" 1.0)"}';
      const signature: Uint8Array = await client.signTx(path, smallTx);

      expect(signature).toHaveLength(64);
    });

    test('signs large transaction (> 500 bytes) across multiple APDU chunks', async (): Promise<void> => {
      const client: KadenaLedgerClient = await createClient();
      const path: string = "m/44'/626'/0'";

      // Generate large transaction payload (> 600 bytes)
      const largeTx: string = JSON.stringify({
        networkId: 'mainnet01',
        payload: {
          exec: {
            data: {
              keyset: {
                keys: [
                  toHex('a'.repeat(64)),
                  toHex('b'.repeat(64)),
                  toHex('c'.repeat(64)),
                ],
                pred: 'keys-all',
              },
            },
            code: '(coin.transfer-crosschain "sender" "receiver" (read-keyset "keyset") "1" 100.0)'.repeat(
              5,
            ),
          },
        },
      });

      expect(new TextEncoder().encode(largeTx).length).toBeGreaterThan(500);

      const signature: Uint8Array = await client.signTx(path, largeTx);
      expect(signature).toHaveLength(64);
    });
  });

  describe('Ledger Hardware Account Seam', (): void => {
    test('creates standard IHardwareAccount matching wallet-sdk interface', async (): Promise<void> => {
      const wallet: LedgerWallet = await createWallet();
      const account: IHardwareAccount = await wallet.getAccount({
        index: 1,
      });

      expect(account.type).toBe('hardware');
      expect(account.index).toBe(1);
      expect(account.address.startsWith('k:')).toBe(true);

      const sig: Uint8Array = await account.sign(
        'hardware transaction payload',
      );
      expect(sig).toHaveLength(64);
      expect(account.verify('hardware transaction payload', sig)).toBe(true);

      expect((): void => {
        // @ts-expect-error verifying runtime protection
        account.getKeyPair();
      }).toThrow(
        'Account does not have an exportable keypair (type: hardware).',
      );
    });

    test('supports verifyAddress directly from LedgerWallet', async (): Promise<void> => {
      const wallet: LedgerWallet = await createWallet();
      const result: { publicKey: HexString; address: string } =
        await wallet.verifyAddress({
          index: 2,
        });
      expect(result.address).toBe(`k:${result.publicKey}`);
    });
  });

  describe('Error Handling via Transport', (): void => {
    test('handles User Rejection during signing', async (): Promise<void> => {
      const mockDev: MockKadenaDevice = new MockKadenaDevice();
      mockDev.simulateUserRejection = true;
      const wallet: LedgerWallet = await createWallet(mockDev);

      await expect(wallet.sign('payload')).rejects.toThrow();
    });

    test('handles App Not Open error', async (): Promise<void> => {
      const mockDev: MockKadenaDevice = new MockKadenaDevice();
      mockDev.simulateAppNotOpen = true;
      const wallet: LedgerWallet = await createWallet(mockDev);

      await expect(wallet.getVersion()).rejects.toThrow();
    });

    test('handles Device Locked error', async (): Promise<void> => {
      const mockDev: MockKadenaDevice = new MockKadenaDevice();
      mockDev.simulateDeviceLocked = true;
      const wallet: LedgerWallet = await createWallet(mockDev);

      await expect(wallet.getPublicKey()).rejects.toThrow();
    });
  });

  describe('Structured Transfer Signing', (): void => {
    test('signs coin.transfer transaction with on-device details', async (): Promise<void> => {
      const wallet: LedgerWallet = await createWallet();

      const result: BuildTransactionResult = await wallet.signTransfer({
        recipient:
          'k:ba516f4d1e08920153833777f98e7276949baf2f5eead8ee64a0f8bf3c880860',
        amount: '1.5',
        chainId: 0,
        network: 'mainnet01',
      });

      expect(result.pubkey).toHaveLength(64);
      expect(result.signature).toHaveLength(128);
      expect(result.pact_command.cmd).toContain('coin.transfer');
      expect(result.pact_command.cmd).toContain('1.5');
      expect(result.pact_command.hash).toBeDefined();
      expect(result.pact_command.sigs[0]?.sig).toBe(result.signature);
    });

    test('signs coin.transfer-create transaction', async (): Promise<void> => {
      const wallet: LedgerWallet = await createWallet();

      const result: BuildTransactionResult = await wallet.signTransferCreate({
        recipient:
          'ba516f4d1e08920153833777f98e7276949baf2f5eead8ee64a0f8bf3c880860',
        amount: 10,
        chainId: 1,
        network: 'testnet06',
      });

      expect(result.pact_command.cmd).toContain('coin.transfer-create');
      expect(result.pact_command.cmd).toContain('10.0');
    });

    test('signs cross-chain transfer transaction', async (): Promise<void> => {
      const wallet: LedgerWallet = await createWallet();

      const result: BuildTransactionResult =
        await wallet.signTransferCrossChain({
          recipient:
            'k:ba516f4d1e08920153833777f98e7276949baf2f5eead8ee64a0f8bf3c880860',
          amount: '5.0',
          chainId: 0,
          targetChain: 1,
          network: 'mainnet01',
        });

      expect(result.pact_command.cmd).toContain('coin.transfer-crosschain');
      expect(result.pact_command.cmd).toContain('"1"');
    });

    test('rejects cross-chain transfer if sender and recipient chains are identical', async (): Promise<void> => {
      const wallet: LedgerWallet = await createWallet();

      await expect(
        wallet.signTransferCrossChain({
          recipient:
            'k:ba516f4d1e08920153833777f98e7276949baf2f5eead8ee64a0f8bf3c880860',
          amount: '5.0',
          chainId: 0,
          targetChain: 0,
          network: 'mainnet01',
        }),
      ).rejects.toThrow(
        "Recipient chainId is same as sender's in a cross-chain transfer.",
      );
    });
  });
});

import type { HexString } from '@dn-labs/kadena-types/encoding';
import {
  binToHex,
  hash,
  hashBin,
  hexToBin,
} from '@dn-labs/kadena-utils/crypto';
import type { IHardwareAccount } from '@dn-labs/wallet-sdk';
import type { GetAppAndVersionResponse } from '@ledgerhq/device-management-kit';
import { describe, expect, test, vi } from 'vitest';
import {
  INS_GET_PUBLIC_KEY,
  INS_GET_VERSION,
  INS_PROMPT_PUBLIC_KEY,
  INS_SIGN_HASH,
  INS_SIGN_TRANSFER_CREATE_TX,
  INS_SIGN_TRANSFER_CROSSCHAIN_TX,
  INS_SIGN_TRANSFER_TX,
  INS_SIGN_TX,
  P1_FIRST_CHUNK,
  P1_LAST_CHUNK,
  SW_DATA_INVALID,
  SW_DEVICE_LOCKED,
  SW_USER_REJECTED,
} from '../constants';
import { KadenaCommandError } from '../errors';
import { LedgerWallet } from '../LedgerWallet';
import type { BuildTransactionResult, GetPublicKeyResult } from '../types';
import {
  createInMemoryTransport,
  type InMemoryTransportAdapter,
  type RecordedApduFrame,
} from './fakes';

describe('LedgerWallet (with InMemoryApduTransport)', (): void => {
  test('initializes via LedgerWallet.fromTransport and queries app version', async (): Promise<void> => {
    const transport: InMemoryTransportAdapter = createInMemoryTransport({
      appName: 'Kadena',
      appVersion: '2.0.0',
    });

    const wallet: LedgerWallet = await LedgerWallet.fromTransport(transport);
    try {
      const version: GetAppAndVersionResponse = await wallet.getVersion();
      expect(version).toEqual({ name: 'Kadena', version: '2.0.0' });
    } finally {
      await wallet.close();
    }
  });

  test('retrieves deterministic Ed25519 public keys for index 0 and custom indices', async (): Promise<void> => {
    const transport: InMemoryTransportAdapter = createInMemoryTransport();
    const wallet: LedgerWallet = await LedgerWallet.fromTransport(transport);

    try {
      const pk0: HexString = await wallet.getPublicKey();
      const pk1: HexString = await wallet.getPublicKey({ index: 1 });
      const pkPromptFalse: HexString = await wallet.getPublicKey({
        prompt: false,
      });

      expect(pk0).toHaveLength(64);
      expect(pk1).toHaveLength(64);
      expect(pk0).toBe(transport.getPublicKey(0));
      expect(pk1).toBe(transport.getPublicKey(1));
      expect(pkPromptFalse).toBe(pk0);
      expect(pk0).not.toBe(pk1);
      expect(
        transport.sentApdus.map(
          (apduFrame: RecordedApduFrame) => apduFrame.ins,
        ),
      ).toEqual([INS_GET_PUBLIC_KEY, INS_GET_PUBLIC_KEY, INS_GET_PUBLIC_KEY]);
    } finally {
      await wallet.close();
    }
  });

  test('verifies address on-device via INS_PROMPT_PUBLIC_KEY and derives IHardwareAccount', async (): Promise<void> => {
    const transport: InMemoryTransportAdapter = createInMemoryTransport();
    const wallet: LedgerWallet = await LedgerWallet.fromTransport(transport);

    try {
      const verified: GetPublicKeyResult = await wallet.verifyAddress({
        index: 2,
      });
      expect(verified.publicKey).toBe(transport.getPublicKey(2));
      expect(verified.address).toBe(`k:${verified.publicKey}`);
      expect(transport.sentApdus[0]?.ins).toBe(INS_PROMPT_PUBLIC_KEY);

      const account: IHardwareAccount = await wallet.getAccount({
        index: 2,
        prompt: false,
      });
      expect(account.type).toBe('hardware');
      expect(account.index).toBe(2);
      expect(account.publicKey).toBe(verified.publicKey);
      expect(account.address).toBe(verified.address);
      expect(account.scheme.id).toBe('kadena-ledger');

      expect((): void => {
        // @ts-expect-error getKeyPair does not exist on IHardwareAccount type
        account.getKeyPair();
      }).toThrow('account.getKeyPair is not a function');
    } finally {
      await wallet.close();
    }
  });

  test('signs 32-byte hashes and raw transactions via wallet.sign and account.sign with cryptographic verification', async (): Promise<void> => {
    const transport: InMemoryTransportAdapter = createInMemoryTransport();
    const wallet: LedgerWallet = await LedgerWallet.fromTransport(transport);

    try {
      const pubKey0: HexString = await wallet.getPublicKey({ index: 0 });
      const pubKey1: HexString = await wallet.getPublicKey({ index: 1 });
      transport.clearSentApdus();

      const rawHash: Uint8Array = hashBin('kadena-blind-hash-payload');
      const rawHashHex: string = binToHex(rawHash);
      const hashSig: Uint8Array = await wallet.sign(rawHash, { index: 0 });
      expect(hashSig).toHaveLength(64);
      expect(transport.sentApdus[0]?.ins).toBe(INS_SIGN_HASH);
      expect(transport.sentApdus[0]?.data.subarray(0, 32)).toEqual(rawHash);
      expect(wallet.verify(rawHash, hashSig, hexToBin(pubKey0))).toBe(true);
      expect(wallet.verify(rawHash, hashSig, pubKey0)).toBe(true);
      expect(wallet.verify(rawHashHex, hashSig, pubKey0)).toBe(true);
      expect(wallet.verify(rawHash, hashSig, pubKey1)).toBe(false);

      const hexHashSig: Uint8Array = await wallet.sign(rawHashHex, {
        index: 0,
      });
      expect(transport.sentApdus[1]?.ins).toBe(INS_SIGN_HASH);
      expect(transport.sentApdus[1]?.data.subarray(0, 32)).toEqual(rawHash);
      expect(hexHashSig).toEqual(hashSig);

      const rawTx = '(coin.transfer "k:sender" "k:receiver" 25.0)';
      const txSig: Uint8Array = await wallet.sign(rawTx, { index: 1 });
      expect(txSig).toHaveLength(64);
      expect(transport.sentApdus[2]?.ins).toBe(INS_SIGN_TX);
      expect(wallet.verify(rawTx, txSig, hexToBin(pubKey1))).toBe(true);
      expect(wallet.verify(rawTx, txSig, pubKey1)).toBe(true);
      expect(wallet.verify('tampered-tx', txSig, pubKey1)).toBe(false);

      const account1: IHardwareAccount = await wallet.getAccount({ index: 1 });
      transport.clearSentApdus();
      const accountHashSig: Uint8Array = await account1.sign(rawHash);
      expect(transport.sentApdus[0]?.ins).toBe(INS_SIGN_HASH);
      expect(account1.verify(rawHash, accountHashSig)).toBe(true);

      const accountHexHashSig: Uint8Array = await account1.sign(rawHashHex);
      expect(transport.sentApdus[1]?.ins).toBe(INS_SIGN_HASH);
      expect(accountHexHashSig).toEqual(accountHashSig);

      const accountTxSig: Uint8Array = await account1.sign(rawTx);
      expect(transport.sentApdus[2]?.ins).toBe(INS_SIGN_TX);
      expect(account1.verify(rawTx, accountTxSig)).toBe(true);

      const shortBytes: Uint8Array = new Uint8Array([1, 2, 3, 4, 5]);
      const shortSig: Uint8Array = await account1.sign(shortBytes);
      expect(transport.sentApdus[3]?.ins).toBe(INS_SIGN_TX);
      expect(account1.verify(shortBytes, shortSig)).toBe(true);
    } finally {
      await wallet.close();
    }
  });

  test('signs transfer, transferCreate, and transferCrossChain and verifies Pact command hashes and signatures', async (): Promise<void> => {
    const transport: InMemoryTransportAdapter = createInMemoryTransport();
    const wallet: LedgerWallet = await LedgerWallet.fromTransport(transport);

    try {
      const expectedPubKey: HexString = await wallet.getPublicKey({ index: 0 });
      const recipient =
        'ba516f4d1e08920153833777f98e7276949baf2f5eead8ee64a0f8bf3c880860';

      const transferRes: BuildTransactionResult = await wallet.signTransfer({
        recipient: `k:${recipient}`,
        amount: '10.5',
        chainId: 0,
        network: 'mainnet01',
        creationTime: 1700000000,
      });

      expect(transferRes.pubkey).toBe(expectedPubKey);
      expect(transferRes.signature).toHaveLength(128);
      expect(transferRes.pactPayload.cmd).toContain('coin.transfer');
      expect(hash(transferRes.pactPayload.cmd)).toBe(
        transferRes.pactPayload.hash,
      );
      expect(
        wallet.verify(
          transferRes.pactPayload.hash,
          transferRes.signature,
          transferRes.pubkey,
        ),
      ).toBe(true);
      expect(
        wallet.verify(
          transferRes.pactPayload.cmd,
          hexToBin(transferRes.signature),
          hexToBin(transferRes.pubkey),
        ),
      ).toBe(true);

      const createRes: BuildTransactionResult = await wallet.signTransferCreate(
        {
          recipient,
          amount: 20,
          chainId: 1,
          network: 'testnet04',
          namespace: 'free',
          module: 'token',
          creationTime: 1700000100,
        },
      );

      expect(createRes.pubkey).toBe(expectedPubKey);
      expect(createRes.pactPayload.cmd).toContain('free.token.transfer-create');
      expect(createRes.pactPayload.cmd).toContain('20.0');
      expect(hash(createRes.pactPayload.cmd)).toBe(createRes.pactPayload.hash);
      expect(
        wallet.verify(
          createRes.pactPayload.hash,
          createRes.signature,
          createRes.pubkey,
        ),
      ).toBe(true);

      const crossChainRes: BuildTransactionResult =
        await wallet.signTransferCrossChain({
          recipient: `k:${recipient}`,
          amount: '30.25',
          chainId: 0,
          targetChain: 2,
          network: 'mainnet01',
          creationTime: 1700000200,
        });

      expect(crossChainRes.pubkey).toBe(expectedPubKey);
      expect(crossChainRes.pactPayload.cmd).toContain(
        'coin.transfer-crosschain',
      );
      expect(hash(crossChainRes.pactPayload.cmd)).toBe(
        crossChainRes.pactPayload.hash,
      );
      expect(
        wallet.verify(
          crossChainRes.pactPayload.hash,
          crossChainRes.signature,
          crossChainRes.pubkey,
        ),
      ).toBe(true);
    } finally {
      await wallet.close();
    }
  });

  test('reuses normalized creationTime and parameters when device approval spans multiple seconds', async (): Promise<void> => {
    vi.useFakeTimers();
    try {
      const initialTimestampMs: number = 1700000000900; // 1700000000.900s
      vi.setSystemTime(new Date(initialTimestampMs));

      const transport: InMemoryTransportAdapter = createInMemoryTransport({
        onApdu: (): void => {
          // Simulate user taking 4 seconds to review and approve on the device screen
          vi.advanceTimersByTime(4000);
        },
      });
      const wallet: LedgerWallet = await LedgerWallet.fromTransport(transport);

      try {
        const recipient =
          'ba516f4d1e08920153833777f98e7276949baf2f5eead8ee64a0f8bf3c880860';

        const transferRes: BuildTransactionResult = await wallet.signTransfer({
          recipient: `k:${recipient}`,
          amount: 15,
          chainId: 0,
          network: 'mainnet01',
        });

        expect(transferRes.pactPayload.cmd).toContain(
          '"creationTime":1700000000',
        );
        expect(transferRes.pactPayload.cmd).toContain(
          `\\"k:${recipient}\\" 15.0`,
        );
        expect(
          wallet.verify(
            transferRes.pactPayload.hash,
            transferRes.signature,
            transferRes.pubkey,
          ),
        ).toBe(true);

        const currentCreateSec: number = Math.floor(Date.now() / 1000);
        const createRes: BuildTransactionResult =
          await wallet.signTransferCreate({
            recipient: `k:${recipient}`,
            amount: '25',
            chainId: 1,
            network: 'testnet04',
            gasPrice: 0.00001,
            gasLimit: 3000,
            ttl: 900,
            nonce: 'delayed-approval-nonce',
          });

        expect(createRes.pactPayload.cmd).toContain(
          `"creationTime":${currentCreateSec}`,
        );
        expect(createRes.pactPayload.cmd).toContain('25.0');
        expect(
          wallet.verify(
            createRes.pactPayload.hash,
            createRes.signature,
            createRes.pubkey,
          ),
        ).toBe(true);

        const currentCrossSec: number = Math.floor(Date.now() / 1000);
        const crossChainRes: BuildTransactionResult =
          await wallet.signTransferCrossChain({
            path: "m/44'/626'/1'",
            recipient: `k:${recipient}`,
            amount: 50,
            chainId: 2,
            targetChain: 0,
            network: 'mainnet01',
          });

        expect(crossChainRes.pubkey).toBe(transport.getPublicKey(1));
        expect(crossChainRes.pactPayload.cmd).toContain(
          `"creationTime":${currentCrossSec}`,
        );
        expect(
          wallet.verify(
            crossChainRes.pactPayload.hash,
            crossChainRes.signature,
            crossChainRes.pubkey,
          ),
        ).toBe(true);
      } finally {
        await wallet.close();
      }
    } finally {
      vi.useRealTimers();
    }
  });

  test('streams multi-chunk APDU frames with P1=0x00 and P1=0x80 across signTx and structured transfer commands', async (): Promise<void> => {
    const transport: InMemoryTransportAdapter = createInMemoryTransport();
    const wallet: LedgerWallet = await LedgerWallet.fromTransport(transport);

    try {
      const pubKey0: HexString = await wallet.getPublicKey({ index: 0 });
      transport.clearSentApdus();

      const largeRawTx: string = `(coin.transfer "k:${'a'.repeat(64)}" "k:${'b'.repeat(64)}" 100.0) ; ${'x'.repeat(450)}`;
      const rawSig: Uint8Array = await wallet.sign(largeRawTx, { index: 0 });
      expect(rawSig).toHaveLength(64);
      expect(transport.sentApdus.length).toBe(3);
      expect(
        transport.sentApdus.map((apduFrame: RecordedApduFrame) => apduFrame.p1),
      ).toEqual([P1_FIRST_CHUNK, P1_FIRST_CHUNK, P1_LAST_CHUNK]);
      expect(wallet.verify(largeRawTx, rawSig, pubKey0)).toBe(true);

      const recipient: string = 'c'.repeat(64);
      const longNonce: string = `nonce-${'n'.repeat(180)}`;

      transport.clearSentApdus();
      const multiChunkTransfer: BuildTransactionResult =
        await wallet.signTransfer({
          recipient: `k:${recipient}`,
          amount: 42,
          chainId: 0,
          network: 'mainnet01',
          namespace: 'free',
          module: 'custom-fungible-token-contract',
          nonce: longNonce,
        });
      expect(transport.sentApdus.length).toBe(2);
      expect(
        transport.sentApdus.map((apduFrame: RecordedApduFrame) => apduFrame.p1),
      ).toEqual([P1_FIRST_CHUNK, P1_LAST_CHUNK]);
      expect(
        wallet.verify(
          multiChunkTransfer.pactPayload.hash,
          multiChunkTransfer.signature,
          multiChunkTransfer.pubkey,
        ),
      ).toBe(true);

      transport.clearSentApdus();
      const multiChunkCreate: BuildTransactionResult =
        await wallet.signTransferCreate({
          recipient: `k:${recipient}`,
          amount: '77.25',
          chainId: 0,
          network: 'mainnet01',
          namespace: 'free',
          module: 'custom-fungible-token-contract',
          nonce: longNonce,
        });
      expect(transport.sentApdus.length).toBe(2);
      expect(
        transport.sentApdus.map(
          (apduFrame: RecordedApduFrame): number => apduFrame.p1,
        ),
      ).toEqual([P1_FIRST_CHUNK, P1_LAST_CHUNK]);
      expect(
        wallet.verify(
          multiChunkCreate.pactPayload.hash,
          multiChunkCreate.signature,
          multiChunkCreate.pubkey,
        ),
      ).toBe(true);

      transport.clearSentApdus();
      const multiChunkCrossChain: BuildTransactionResult =
        await wallet.signTransferCrossChain({
          recipient: `k:${recipient}`,
          amount: 99,
          chainId: 0,
          targetChain: 1,
          network: 'mainnet01',
          namespace: 'free',
          module: 'custom-fungible-token-contract',
          nonce: longNonce,
        });
      expect(transport.sentApdus.length).toBe(2);
      expect(
        transport.sentApdus.map(
          (apduFrame: RecordedApduFrame): number => apduFrame.p1,
        ),
      ).toEqual([P1_FIRST_CHUNK, P1_LAST_CHUNK]);
      expect(
        wallet.verify(
          multiChunkCrossChain.pactPayload.hash,
          multiChunkCrossChain.signature,
          multiChunkCrossChain.pubkey,
        ),
      ).toBe(true);
    } finally {
      await wallet.close();
    }
  });

  test('stops streaming immediately and throws KadenaCommandError when an intermediate chunk returns a non-0x9000 status word', async (): Promise<void> => {
    const transport: InMemoryTransportAdapter = createInMemoryTransport();
    const wallet: LedgerWallet = await LedgerWallet.fromTransport(transport);

    try {
      const largeRawTx: string = 'x'.repeat(550); // 3 chunks

      transport.clearSentApdus();
      transport.setChunkError(INS_SIGN_TX, 0, SW_DATA_INVALID);
      let caughtChunk0: unknown;
      try {
        await wallet.sign(largeRawTx);
      } catch (err: unknown) {
        caughtChunk0 = err;
      }
      expect(caughtChunk0).toBeInstanceOf(KadenaCommandError);
      expect((caughtChunk0 as KadenaCommandError).errorCode).toBe('6984');
      expect(transport.sentApdus.length).toBe(1);

      transport.clearErrors();
      transport.clearSentApdus();
      transport.setChunkError(INS_SIGN_TX, 1, SW_USER_REJECTED);
      let caughtChunk1: unknown;
      try {
        await wallet.sign(largeRawTx);
      } catch (err: unknown) {
        caughtChunk1 = err;
      }
      expect(caughtChunk1).toBeInstanceOf(KadenaCommandError);
      expect((caughtChunk1 as KadenaCommandError).errorCode).toBe('6985');
      expect(transport.sentApdus.length).toBe(2);

      transport.clearErrors();
      transport.clearSentApdus();
      transport.setChunkError(INS_SIGN_TRANSFER_TX, 0, SW_DATA_INVALID);
      let caughtTransferChunk0: unknown;
      try {
        await wallet.signTransfer({
          recipient: `k:${'c'.repeat(64)}`,
          amount: 10,
          chainId: 0,
          network: 'mainnet01',
          nonce: `nonce-${'n'.repeat(180)}`,
        });
      } catch (err: unknown) {
        caughtTransferChunk0 = err;
      }
      expect(caughtTransferChunk0).toBeInstanceOf(KadenaCommandError);
      expect((caughtTransferChunk0 as KadenaCommandError).errorCode).toBe(
        '6984',
      );
      expect(transport.sentApdus.length).toBe(1);
    } finally {
      await wallet.close();
    }
  });

  test('validates that text payload fields do not exceed 255 UTF-8 bytes before transmitting APDU frames', async (): Promise<void> => {
    const transport: InMemoryTransportAdapter = createInMemoryTransport();
    const wallet: LedgerWallet = await LedgerWallet.fromTransport(transport);

    try {
      transport.clearSentApdus();
      await expect(
        wallet.signTransfer({
          recipient: 'k:1111',
          amount: 10,
          chainId: 0,
          network: 'mainnet01',
          nonce: 'a'.repeat(256),
        }),
      ).rejects.toThrow(
        'Text payload length (256 bytes) exceeds maximum allowed length of 255 bytes.',
      );
      expect(transport.sentApdus.length).toBe(0);

      // Multi-byte UTF-8 characters (86 * 3-byte characters = 258 bytes, even though string.length is 86)
      await expect(
        wallet.signTransfer({
          recipient: 'k:1111',
          amount: 10,
          chainId: 0,
          network: 'mainnet01',
          nonce: '€'.repeat(86),
        }),
      ).rejects.toThrow(
        'Text payload length (258 bytes) exceeds maximum allowed length of 255 bytes.',
      );
      expect(transport.sentApdus.length).toBe(0);
    } finally {
      await wallet.close();
    }
  });

  test('propagates configured APDU error status words across instructions', async (): Promise<void> => {
    const transport: InMemoryTransportAdapter = createInMemoryTransport();
    const wallet: LedgerWallet = await LedgerWallet.fromTransport(transport);

    try {
      transport.setInstructionError(INS_GET_VERSION, SW_DEVICE_LOCKED, {
        once: true,
      });
      await expect(wallet.getVersion()).rejects.toThrow(KadenaCommandError);

      transport.setInstructionError(INS_PROMPT_PUBLIC_KEY, SW_USER_REJECTED, {
        once: true,
      });
      await expect(wallet.verifyAddress({ index: 0 })).rejects.toThrow(
        'User rejected',
      );

      transport.setInstructionError(INS_SIGN_TRANSFER_TX, SW_USER_REJECTED, {
        once: true,
      });
      await expect(
        wallet.signTransfer({
          recipient: 'k:1111',
          amount: '1.0',
          chainId: 0,
          network: 'mainnet01',
        }),
      ).rejects.toThrow('User rejected');

      transport.setInstructionError(
        INS_SIGN_TRANSFER_CREATE_TX,
        SW_USER_REJECTED,
        { once: true },
      );
      await expect(
        wallet.signTransferCreate({
          recipient: 'k:1111',
          amount: '1.0',
          chainId: 0,
          network: 'mainnet01',
        }),
      ).rejects.toThrow('User rejected');

      transport.setInstructionError(
        INS_SIGN_TRANSFER_CROSSCHAIN_TX,
        SW_USER_REJECTED,
        { once: true },
      );
      await expect(
        wallet.signTransferCrossChain({
          recipient: 'k:1111',
          amount: '1.0',
          chainId: 0,
          targetChain: 1,
          network: 'mainnet01',
        }),
      ).rejects.toThrow('User rejected');
    } finally {
      await wallet.close();
    }
  });

  test('guards against operations on a closed wallet', async (): Promise<void> => {
    const wallet: LedgerWallet = await LedgerWallet.fromTransport(
      createInMemoryTransport(),
    );
    const account: IHardwareAccount = await wallet.getAccount();
    expect(wallet.isClosed).toBe(false);

    await wallet.close();
    expect(wallet.isClosed).toBe(true);

    await expect(wallet.getVersion()).rejects.toThrow(
      'LedgerWallet has been closed.',
    );
    await expect(wallet.getAccount()).rejects.toThrow(
      'LedgerWallet has been closed.',
    );
    await expect(wallet.getPublicKey()).rejects.toThrow(
      'LedgerWallet has been closed.',
    );
    await expect(wallet.verifyAddress()).rejects.toThrow(
      'LedgerWallet has been closed.',
    );
    await expect(wallet.sign('test')).rejects.toThrow(
      'LedgerWallet has been closed.',
    );
    await expect(account.sign('test')).rejects.toThrow(
      'LedgerWallet has been closed.',
    );
    await expect(
      wallet.signTransfer({
        recipient: 'k:1111',
        amount: '1.0',
        chainId: 0,
        network: 'mainnet01',
      }),
    ).rejects.toThrow('LedgerWallet has been closed.');
    await expect(
      wallet.signTransferCreate({
        recipient: 'k:1111',
        amount: '1.0',
        chainId: 0,
        network: 'mainnet01',
      }),
    ).rejects.toThrow('LedgerWallet has been closed.');
    await expect(
      wallet.signTransferCrossChain({
        recipient: 'k:1111',
        amount: '1.0',
        chainId: 0,
        targetChain: 1,
        network: 'mainnet01',
      }),
    ).rejects.toThrow('LedgerWallet has been closed.');
  });

  test('supports account index and validated BIP-32 path across signTransfer, signTransferCreate, signTransferCrossChain, and derivation methods', async (): Promise<void> => {
    const transport: InMemoryTransportAdapter = createInMemoryTransport();
    const wallet: LedgerWallet = await LedgerWallet.fromTransport(transport);

    try {
      const recipient =
        'ba516f4d1e08920153833777f98e7276949baf2f5eead8ee64a0f8bf3c880860';

      const pkByPath: HexString = await wallet.getPublicKey({
        path: "m/44'/626'/2'",
      });
      expect(pkByPath).toBe(transport.getPublicKey(2));

      const accountByPath: IHardwareAccount = await wallet.getAccount({
        path: "m/44'/626'/3'",
      });
      expect(accountByPath.index).toBe(3);
      expect(accountByPath.publicKey).toBe(transport.getPublicKey(3));

      const transferIndex2: BuildTransactionResult = await wallet.signTransfer({
        index: 2,
        recipient: `k:${recipient}`,
        amount: 10,
        chainId: 0,
        network: 'mainnet01',
      });
      expect(transferIndex2.pubkey).toBe(transport.getPublicKey(2));
      expect(
        wallet.verify(
          transferIndex2.pactPayload.hash,
          transferIndex2.signature,
          transferIndex2.pubkey,
        ),
      ).toBe(true);

      const createIndex3: BuildTransactionResult =
        await wallet.signTransferCreate({
          index: 3,
          recipient,
          amount: 20,
          chainId: 0,
          network: 'mainnet01',
        });
      expect(createIndex3.pubkey).toBe(transport.getPublicKey(3));
      expect(
        wallet.verify(
          createIndex3.pactPayload.hash,
          createIndex3.signature,
          createIndex3.pubkey,
        ),
      ).toBe(true);

      const crossChainIndex4: BuildTransactionResult =
        await wallet.signTransferCrossChain({
          index: 4,
          recipient,
          amount: 30,
          chainId: 0,
          targetChain: 1,
          network: 'mainnet01',
        });
      expect(crossChainIndex4.pubkey).toBe(transport.getPublicKey(4));
      expect(
        wallet.verify(
          crossChainIndex4.pactPayload.hash,
          crossChainIndex4.signature,
          crossChainIndex4.pubkey,
        ),
      ).toBe(true);

      transport.clearSentApdus();
      await expect(
        wallet.signTransfer({
          index: -1,
          recipient,
          amount: 10,
          chainId: 0,
          network: 'mainnet01',
        }),
      ).rejects.toThrow('Invalid child index');
      await expect(
        wallet.signTransfer({
          path: "m/44'/60'/0'",
          recipient,
          amount: 10,
          chainId: 0,
          network: 'mainnet01',
        }),
      ).rejects.toThrow('Invalid Kadena derivation path');
      expect(transport.sentApdus.length).toBe(0);
    } finally {
      await wallet.close();
    }
  });
});

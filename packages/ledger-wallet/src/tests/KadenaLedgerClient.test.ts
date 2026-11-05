import { binToHex, hashBin, verifySig } from '@dn-labs/kadena-utils/crypto';
import type { GetAppAndVersionResponse } from '@ledgerhq/device-management-kit';
import { describe, expect, test } from 'vitest';
import {
  INS_GET_PUBLIC_KEY,
  INS_GET_VERSION,
  INS_SIGN_HASH,
  INS_SIGN_TRANSFER_TX,
  INS_SIGN_TX,
  SW_DEVICE_LOCKED,
  SW_USER_REJECTED,
} from '../constants';
import { KadenaCommandError } from '../errors';
import { KadenaLedgerClient } from '../KadenaLedgerClient';
import type { BuildTransactionResult, GetPublicKeyResult } from '../types';
import {
  createInMemoryTransport,
  type InMemoryTransportAdapter,
} from './fakes';

describe('KadenaLedgerClient (with InMemoryApduTransport)', (): void => {
  test('returns version on success, disconnects on close, and normalizes errors', async (): Promise<void> => {
    const transport: InMemoryTransportAdapter = createInMemoryTransport({
      appName: 'Kadena',
      appVersion: '2.0.0',
    });
    const client: KadenaLedgerClient =
      await KadenaLedgerClient.createWithTransport(transport);

    try {
      const version: GetAppAndVersionResponse = await client.getVersion();
      expect(version).toEqual({ name: 'Kadena', version: '2.0.0' });

      transport.setInstructionError(INS_GET_VERSION, SW_DEVICE_LOCKED, {
        once: true,
      });
      let lockedErr: unknown;
      try {
        await client.getVersion();
      } catch (err: unknown) {
        lockedErr = err;
      }
      expect(lockedErr).toBeInstanceOf(KadenaCommandError);
      expect((lockedErr as KadenaCommandError).errorCode).toBe('5515');
    } finally {
      await client.close();
    }
  });

  test('retrieves public key, address, verifies address, and normalizes errors', async (): Promise<void> => {
    const transport: InMemoryTransportAdapter = createInMemoryTransport();
    const client: KadenaLedgerClient =
      await KadenaLedgerClient.createWithTransport(transport);

    try {
      const expectedPk: string = transport.getPublicKey(0);
      const result: GetPublicKeyResult =
        await client.getPublicKey("m/44'/626'/0'");
      expect(result).toEqual({
        publicKey: expectedPk,
        address: `k:${expectedPk}`,
      });

      const addr: string = await client.getAddress("m/44'/626'/0'");
      expect(addr).toBe(`k:${expectedPk}`);

      const verified: GetPublicKeyResult =
        await client.verifyAddress("m/44'/626'/0'");
      expect(verified).toEqual(result);

      transport.setInstructionError(INS_GET_PUBLIC_KEY, SW_USER_REJECTED, {
        once: true,
      });
      let caughtErr: unknown;
      try {
        await client.getPublicKey("m/44'/626'/0'");
      } catch (err: unknown) {
        caughtErr = err;
      }
      expect(caughtErr).toBeInstanceOf(KadenaCommandError);
      expect((caughtErr as KadenaCommandError).errorCode).toBe('6985');

      transport.setNextTransportError(new Error('USB disconnect'));
      let transportErr: unknown;
      try {
        await client.getPublicKey("m/44'/626'/0'");
      } catch (err: unknown) {
        transportErr = err;
      }
      expect(transportErr).toBeInstanceOf(KadenaCommandError);
      expect((transportErr as KadenaCommandError).errorCode).toBe('5223');
    } finally {
      await client.close();
    }
  });

  test('signs 32-byte Uint8Array, 64-char hex string, and 32-char UTF-8 string via signHash', async (): Promise<void> => {
    const transport: InMemoryTransportAdapter = createInMemoryTransport();
    const client: KadenaLedgerClient =
      await KadenaLedgerClient.createWithTransport(transport);

    try {
      const pubKey0: string = transport.getPublicKey(0);
      const rawHash: Uint8Array = hashBin('client-sign-hash-test');
      const sig1: Uint8Array = await client.signHash("m/44'/626'/0'", rawHash);
      expect(verifySig(rawHash, sig1, pubKey0)).toBe(true);

      const sig2: Uint8Array = await client.signHash(
        "m/44'/626'/0'",
        binToHex(rawHash),
      );
      expect(sig2).toEqual(sig1);

      const ascii32 = '12345678901234567890123456789012';
      const sig3: Uint8Array = await client.signHash("m/44'/626'/0'", ascii32);
      expect(verifySig(new TextEncoder().encode(ascii32), sig3, pubKey0)).toBe(
        true,
      );

      await expect(
        client.signHash("m/44'/626'/0'", new Uint8Array(20)),
      ).rejects.toThrow('Invalid hash length');

      transport.setInstructionError(INS_SIGN_HASH, SW_USER_REJECTED, {
        once: true,
      });
      await expect(client.signHash("m/44'/626'/0'", rawHash)).rejects.toThrow(
        KadenaCommandError,
      );
    } finally {
      await client.close();
    }
  });

  test('signs single-chunk and multi-chunk raw transactions and structured transfers', async (): Promise<void> => {
    const transport: InMemoryTransportAdapter = createInMemoryTransport();
    const client: KadenaLedgerClient =
      await KadenaLedgerClient.createWithTransport(transport);

    try {
      const pubKey0: string = transport.getPublicKey(0);
      const shortTx = '(coin.transfer "k:a" "k:b" 1.0)';
      const sigShort: Uint8Array = await client.signTransaction(
        "m/44'/626'/0'",
        shortTx,
      );
      expect(verifySig(hashBin(shortTx), sigShort, pubKey0)).toBe(true);

      const largeTx: string = 'x'.repeat(500);
      const sigLarge: Uint8Array = await client.signTx(
        "m/44'/626'/0'",
        largeTx,
      );
      expect(verifySig(hashBin(largeTx), sigLarge, pubKey0)).toBe(true);

      const t1: BuildTransactionResult = await client.signTransferTx({
        index: 1,
        recipient: 'k:1111',
        amount: '5.0',
        chainId: 0,
        network: 'mainnet01',
      });
      expect(t1.pubkey).toBe(transport.getPublicKey(1));

      const t2: BuildTransactionResult = await client.signTransferCreateTx({
        recipient: 'k:2222',
        amount: '10.0',
        chainId: 0,
        network: 'mainnet01',
      });
      expect(t2.pubkey).toBe(pubKey0);

      const t3: BuildTransactionResult = await client.signTransferCrossChainTx({
        recipient: 'k:3333',
        amount: '15.0',
        chainId: 0,
        targetChain: 1,
        network: 'mainnet01',
      });
      expect(t3.pubkey).toBe(pubKey0);

      await expect(
        client.signTransferCrossChainTx({
          recipient: 'k:3333',
          amount: '15.0',
          chainId: 0,
          targetChain: 0,
          network: 'mainnet01',
        }),
      ).rejects.toThrow(
        "Recipient chainId is same as sender's in a cross-chain transfer.",
      );

      transport.setInstructionError(INS_SIGN_TX, SW_USER_REJECTED, {
        once: true,
      });
      await expect(client.signTx("m/44'/626'/0'", 'short')).rejects.toThrow(
        KadenaCommandError,
      );

      transport.setInstructionError(INS_SIGN_TRANSFER_TX, 0x6f99, {
        once: true,
      });
      let unknownSwErr: unknown;
      try {
        await client.signTransferTx({
          recipient: 'k:1111',
          amount: 1,
          chainId: 0,
          network: 'mainnet01',
        });
      } catch (err: unknown) {
        unknownSwErr = err;
      }
      expect(unknownSwErr).toBeInstanceOf(KadenaCommandError);
    } finally {
      await client.close();
    }
  });
});

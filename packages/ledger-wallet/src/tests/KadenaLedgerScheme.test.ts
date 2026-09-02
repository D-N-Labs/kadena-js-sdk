import type { HexString } from '@dn-labs/kadena-types/encoding';
import {
  SignatureAlgorithm,
  type IPublicKey,
} from '@dn-labs/kadena-types/signing';
import { hexToBin, toHex } from '@dn-labs/kadena-utils/crypto';
import {
  CoinType,
  MAX_HARDENED_INDEX,
  type IHardwareConnection,
} from '@dn-labs/wallet-sdk';
import type { TransportFactory } from '@ledgerhq/device-management-kit';
import { describe, expect, test } from 'vitest';
import { KadenaLedgerClient } from '../KadenaLedgerClient';
import { KadenaLedgerScheme } from '../KadenaLedgerScheme';
import { mockDmkTransportFactory, MockKadenaDevice } from '../mock';

describe('KadenaLedgerScheme', (): void => {
  const scheme: KadenaLedgerScheme = new KadenaLedgerScheme();

  async function createConnection(): Promise<IHardwareConnection> {
    const factory: TransportFactory = mockDmkTransportFactory(
      new MockKadenaDevice(),
    );
    const client: KadenaLedgerClient =
      await KadenaLedgerClient.createWithTransport(factory);
    return { deviceId: 'ledger-1', transport: client.signer };
  }

  test('holds proper scheme metadata', (): void => {
    expect(scheme.id).toBe('kadena-ledger');
    expect(scheme.coinType).toBe(CoinType.Kadena);
    expect(scheme.algorithm).toBe(SignatureAlgorithm.Ed25519);
  });

  test('formats address with k: prefix', (): void => {
    const dummyPk: HexString = toHex('1'.repeat(64));
    expect(scheme.getAddress(dummyPk)).toBe(`k:${dummyPk}`);
  });

  test('builds standard Kadena derivation paths', (): void => {
    expect(scheme.buildPath({ index: 0 })).toBe("m/44'/626'/0'");
    expect(scheme.buildPath({ index: 5 })).toBe("m/44'/626'/5'");
    expect(scheme.buildPath({ index: MAX_HARDENED_INDEX })).toBe(
      `m/44'/626'/${MAX_HARDENED_INDEX}'`,
    );
  });

  test('rejects invalid path indices in buildPath', (): void => {
    expect((): string => scheme.buildPath({ index: -1 })).toThrow(
      'Invalid child index',
    );
    expect((): string => scheme.buildPath({ index: 1.5 })).toThrow(
      'Invalid child index',
    );
    expect((): string =>
      scheme.buildPath({ index: MAX_HARDENED_INDEX + 1 }),
    ).toThrow('Invalid child index');
  });

  test('validates derivation paths correctly', (): void => {
    expect(scheme.validatePath("m/44'/626'/0'")).toBe(true);
    expect(scheme.validatePath("m/44'/626'/10'")).toBe(true);
    expect(scheme.validatePath('m/44/626/0')).toBe(true);
    expect(scheme.validatePath('m/44h/626h/0h')).toBe(true);
    expect(scheme.validatePath("m/44'/60'/0'")).toBe(false);
    expect(scheme.validatePath("m/44'/626'/0'/0'")).toBe(false);
    expect(scheme.validatePath('invalid')).toBe(false);
  });

  test('derives keypair (public key material) from hardware connection', async (): Promise<void> => {
    const connection: IHardwareConnection = await createConnection();
    const result: IPublicKey = await scheme.deriveKeyPair(connection, {
      index: 0,
    });

    expect(result.publicKey).toHaveLength(64);
  });

  test('derives keypair with string path and validates path', async (): Promise<void> => {
    const connection: IHardwareConnection = await createConnection();
    const result: IPublicKey = await scheme.deriveKeyPair(
      connection,
      "m/44'/626'/2'",
    );

    expect(result.publicKey).toHaveLength(64);

    await expect(
      scheme.deriveKeyPair(connection, "m/44'/60'/0'"),
    ).rejects.toThrow('Invalid Kadena derivation path');
  });

  test('signs message via hardware connection with string or binary payload', async (): Promise<void> => {
    const connection: IHardwareConnection = await createConnection();
    const sigStr: Uint8Array = await scheme.sign('test-message', connection);
    const sigBin: Uint8Array = await scheme.sign(
      new Uint8Array([1, 2, 3]),
      connection,
    );

    expect(sigStr).toHaveLength(64);
    expect(sigBin).toHaveLength(64);
  });

  test('verifies genuine Ed25519 signature', async (): Promise<void> => {
    const connection: IHardwareConnection = await createConnection();
    const { publicKey }: IPublicKey = await scheme.deriveKeyPair(connection, {
      index: 0,
    });
    const payload: Uint8Array = new Uint8Array([1, 2, 3, 4]);
    const signature: Uint8Array = await scheme.sign(payload, connection);

    const isValid: boolean = scheme.verify(
      payload,
      signature,
      hexToBin(publicKey),
    );
    expect(isValid).toBe(true);

    const isInvalid: boolean = scheme.verify(
      new Uint8Array([9, 9, 9]),
      signature,
      hexToBin(publicKey),
    );
    expect(isInvalid).toBe(false);

    const isStringValid: boolean = scheme.verify(
      'test-message',
      await scheme.sign('test-message', connection),
      hexToBin(publicKey),
    );
    expect(isStringValid).toBe(true);
  });
});

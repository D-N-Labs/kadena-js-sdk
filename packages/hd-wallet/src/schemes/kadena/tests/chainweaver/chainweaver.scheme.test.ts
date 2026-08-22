import {
  CoinType,
  IAccount,
  IKeyPair,
  SchemeAlgorithm,
} from '@dn-labs/kadena-types/wallet';
import { hexToBin, toHex } from '@dn-labs/kadena-utils/crypto';
import { mnemonicToSeed } from '@scure/bip39';
import { describe, expect, test } from 'vitest';
import { CHAINWEAVER_MNEMONIC } from '../../../../tests/fixtures';
import { KadenaChainweaverScheme } from '../../KadenaChainweaver.scheme';
import { CHAINWEAVER_VECTORS } from './chainweaver.fixtures';

describe('Chainweaver Scheme', (): void => {
  const scheme = new KadenaChainweaverScheme();

  test('metadata matches expectations', (): void => {
    expect(scheme.id).toBe('kadena-chainweaver');
    expect(scheme.coinType).toBe(CoinType.Kadena);
    expect(scheme.algorithm).toBe(SchemeAlgorithm.Bip32Ed25519);
  });

  test('builds index path', (): void => {
    expect(scheme.buildPath({ index: 0 })).toBe('0');
    expect(scheme.buildPath({ index: 5 })).toBe('5');
  });

  test('validates negative index', (): void => {
    expect(() => scheme.buildPath({ index: -1 })).toThrow(
      'Invalid child index: -1',
    );
    expect(() => scheme.buildPath({ index: 1.5 })).toThrow(
      'Invalid child index: 1.5',
    );
  });

  test.each(CHAINWEAVER_VECTORS)(
    'derives expected public key and address for index $index',
    async ({ index, publicKey, address }): Promise<void> => {
      const seed: Uint8Array = await mnemonicToSeed(CHAINWEAVER_MNEMONIC);
      const account: IAccount = scheme.getAccount(seed, index);

      expect(account.publicKey).toBe(publicKey);
      expect(account.address).toBe(address);
    },
  );

  test('derives keypair from IPathParams, string index, or full path', async (): Promise<void> => {
    const seed: Uint8Array = await mnemonicToSeed(CHAINWEAVER_MNEMONIC);
    const keyFromParams: IKeyPair = scheme.deriveKeyPair(seed, { index: 0 });
    const keyFromString: IKeyPair = scheme.deriveKeyPair(seed, '0');
    const keyFromPath: IKeyPair = scheme.deriveKeyPair(seed, "m/44'/626'/0'");

    expect(keyFromParams).toEqual(keyFromString);
    expect(keyFromParams).toEqual(keyFromPath);
    expect(keyFromParams.publicKey).toBe(CHAINWEAVER_VECTORS[0].publicKey);
  });

  test('defaults getAccount to index 0', async (): Promise<void> => {
    const seed: Uint8Array = await mnemonicToSeed(CHAINWEAVER_MNEMONIC);
    const accDefault = scheme.getAccount(seed);
    const accZero = scheme.getAccount(seed, 0);

    expect(accDefault.publicKey).toBe(accZero.publicKey);
    expect(accDefault.address).toBe(accZero.address);
    expect(accDefault.index).toBe(0);
    expect(accDefault.scheme).toBe('kadena-chainweaver');
  });

  test('throws for short seed', (): void => {
    expect(
      (): IKeyPair => scheme.deriveKeyPair(new Uint8Array(8), '0'),
    ).toThrow('Seed is too short for derivation.');
  });

  test('throws for invalid path or negative index in extractIndex', async (): Promise<void> => {
    const seed: Uint8Array = await mnemonicToSeed(CHAINWEAVER_MNEMONIC);
    expect(() => scheme.deriveKeyPair(seed, { index: -1 })).toThrow(
      'Invalid child index: -1',
    );
    expect(() => scheme.deriveKeyPair(seed, '-5')).toThrow(
      'Invalid child index: -5',
    );
    expect(() => scheme.deriveKeyPair(seed, 'invalid-path-no-digits')).toThrow(
      'Invalid derivation path or index for Chainweaver',
    );
  });

  test('throws when secret key is less than 64 bytes in sign', (): void => {
    expect(() =>
      scheme.sign(new Uint8Array(10), {
        publicKey: toHex('00'),
        secretKey: toHex('00'),
      }),
    ).toThrow('BIP32-Ed25519 secret key must be at least 64 bytes (eL || eR).');
  });

  test('derives keypair, signs, and verifies payload', async (): Promise<void> => {
    const seed: Uint8Array = await mnemonicToSeed(CHAINWEAVER_MNEMONIC);
    const keyPair: IKeyPair = scheme.deriveKeyPair(seed, '0');
    expect(keyPair.publicKey).toBe(CHAINWEAVER_VECTORS[0].publicKey);

    const payload: Uint8Array = new TextEncoder().encode('chainweaver payload');
    const signature: Uint8Array = scheme.sign(payload, keyPair);

    expect(signature).toHaveLength(64);
    expect(scheme.verify(payload, signature, hexToBin(keyPair.publicKey))).toBe(
      true,
    );
    expect(
      scheme.verify(
        new TextEncoder().encode('other payload'),
        signature,
        hexToBin(keyPair.publicKey),
      ),
    ).toBe(false);
  });
});

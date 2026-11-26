import type { HexString } from '@dn-labs/kadena-types/encoding';
import type { IKeyPair } from '@dn-labs/kadena-types/signing';
import { binToHex, hexToBin, toHex } from '@dn-labs/kadena-utils/crypto';
import type { IAccount } from '@dn-labs/wallet-sdk';
import { describe, expect, test } from 'vitest';
import {
  MAX_HARDENED_INDEX,
  MNEMONIC_12_SEED_HEX,
} from '../../../../tests/fixtures';
import { KadenaSlip10Scheme } from '../../KadenaSlip10.scheme';

const seed = (): Uint8Array => hexToBin(MNEMONIC_12_SEED_HEX);
const KADENA_PATH_0 = "m/44'/626'/0'";

describe('KadenaSlip10Scheme.deriveKeyPair seed validation', (): void => {
  test.each([16, 32, 64])(
    'accepts a %i-byte seed, within the range SLIP-0010 allows',
    (length: number): void => {
      const keyPair: IKeyPair = new KadenaSlip10Scheme().deriveKeyPair(
        new Uint8Array(length).fill(3),
        KADENA_PATH_0,
      );

      expect(keyPair.secretKey).toMatch(/^[0-9a-f]{64}$/);
    },
  );

  test.each([0, 1, 15, 65, 128])(
    'rejects a %i-byte seed as outside 128..512 bits',
    (length: number): void => {
      expect((): IKeyPair =>
        new KadenaSlip10Scheme().deriveKeyPair(
          new Uint8Array(length),
          KADENA_PATH_0,
        ),
      ).toThrow('wrong seed length');
    },
  );

  test('derives different keys for seeds differing in a single bit', (): void => {
    const scheme = new KadenaSlip10Scheme();
    const flipped: Uint8Array = seed();
    flipped[0] ^= 0x01;

    expect(scheme.deriveKeyPair(seed(), KADENA_PATH_0).secretKey).not.toBe(
      scheme.deriveKeyPair(flipped, KADENA_PATH_0).secretKey,
    );
  });
});

describe('KadenaSlip10Scheme.deriveKeyPair path validation', (): void => {
  test.each([
    [
      "44'/626'/0'",
      `Invalid Kadena SLIP-10 derivation path: "44'/626'/0'". Expected format: m/44'/626'/<index>'.`,
    ],
    [
      '',
      `Invalid Kadena SLIP-10 derivation path: "". Expected format: m/44'/626'/<index>'.`,
    ],
    [
      'not-a-path',
      `Invalid Kadena SLIP-10 derivation path: "not-a-path". Expected format: m/44'/626'/<index>'.`,
    ],
    ["m/44'/626'/0'/", 'Invalid Kadena SLIP-10 derivation path'],
    ["m / 44' / 626' / 0'", 'Invalid Kadena SLIP-10 derivation path'],
    ["m/44'/abc'/0'", 'Invalid Kadena SLIP-10 derivation path'],
    ["m/44'/1'/0'", 'Invalid Kadena SLIP-10 derivation path'],
    ["m/44'/626'/0'/0'", 'Invalid Kadena SLIP-10 derivation path'],
  ])('rejects the path %o', (path: string, message: string): void => {
    expect(() => new KadenaSlip10Scheme().deriveKeyPair(seed(), path)).toThrow(
      message,
    );
  });

  test('accepts an uppercase master prefix', (): void => {
    const scheme = new KadenaSlip10Scheme();

    expect(scheme.deriveKeyPair(seed(), "M/44'/626'/0'")).toEqual(
      scheme.deriveKeyPair(seed(), KADENA_PATH_0),
    );
  });

  test('rejects non-Kadena coin types and deeper paths', (): void => {
    const scheme = new KadenaSlip10Scheme();

    expect(() => scheme.deriveKeyPair(seed(), "m/44'/1'/0'")).toThrow(
      'Invalid Kadena SLIP-10 derivation path',
    );
    expect(() => scheme.deriveKeyPair(seed(), "m/44'/626'/0'/0'")).toThrow(
      'Invalid Kadena SLIP-10 derivation path',
    );
  });
});

describe('KadenaSlip10Scheme index bounds', (): void => {
  test('derives at the highest hardenable index', (): void => {
    const scheme = new KadenaSlip10Scheme();
    const account: IAccount = scheme.getAccount(seed(), MAX_HARDENED_INDEX);

    expect(account.publicKey).toMatch(/^[0-9a-f]{64}$/);
    expect(account.publicKey).toBe(
      scheme.deriveKeyPair(
        seed(),
        scheme.buildPath({ index: MAX_HARDENED_INDEX }),
      ).publicKey,
    );
  });

  test('rejects an index at 2^31, which cannot be hardened', (): void => {
    expect(() =>
      new KadenaSlip10Scheme().getAccount(seed(), MAX_HARDENED_INDEX + 1),
    ).toThrow('Invalid child index');
  });

  test.each([-1, -2147483648])(
    'rejects the negative index %i',
    (index: number) => {
      expect(() => new KadenaSlip10Scheme().getAccount(seed(), index)).toThrow(
        `Invalid child index: ${index}`,
      );
    },
  );

  test.each([1.5, 0.1])(
    'rejects the non-integer index %d',
    (index: number): void => {
      expect(() => new KadenaSlip10Scheme().getAccount(seed(), index)).toThrow(
        `Invalid child index: ${index}`,
      );
    },
  );
});

describe('KadenaSlip10Scheme input immutability', (): void => {
  test('deriveKeyPair leaves the caller seed untouched', (): void => {
    const bytes: Uint8Array = seed();

    new KadenaSlip10Scheme().deriveKeyPair(bytes, KADENA_PATH_0);

    expect(binToHex(bytes)).toBe(MNEMONIC_12_SEED_HEX);
  });

  test('getAccount leaves the caller seed untouched', (): void => {
    const bytes: Uint8Array = seed();

    new KadenaSlip10Scheme().getAccount(bytes, 0);

    expect(binToHex(bytes)).toBe(MNEMONIC_12_SEED_HEX);
  });

  test('sign leaves the payload untouched', (): void => {
    const scheme = new KadenaSlip10Scheme();
    const keyPair: IKeyPair = scheme.deriveKeyPair(seed(), KADENA_PATH_0);
    const hexString = '00112233445566778899aabbccddeeff' as HexString;
    const payload: Uint8Array = hexToBin(hexString);

    scheme.sign(payload, keyPair);

    expect(binToHex(payload)).toBe('00112233445566778899aabbccddeeff');
  });

  test('verify leaves the payload and signature untouched', (): void => {
    const scheme = new KadenaSlip10Scheme();
    const keyPair: IKeyPair = scheme.deriveKeyPair(seed(), KADENA_PATH_0);
    const hexString: HexString = toHex('cafebabe');
    const payload: Uint8Array = hexToBin(hexString);
    const signature: Uint8Array = scheme.sign(payload, keyPair);
    const signatureHex: string = binToHex(signature);

    scheme.verify(payload, signature, hexToBin(keyPair.publicKey));

    expect(binToHex(payload)).toBe('cafebabe');
    expect(binToHex(signature)).toBe(signatureHex);
  });

  test('sign does not mutate the keypair it was given', (): void => {
    const scheme = new KadenaSlip10Scheme();
    const keyPair: IKeyPair = scheme.deriveKeyPair(seed(), KADENA_PATH_0);
    const snapshot: IKeyPair = { ...keyPair };

    const hexString: HexString = toHex('abcd');
    scheme.sign(hexToBin(hexString), keyPair);

    expect(keyPair).toEqual(snapshot);
  });
});

describe('KadenaSlip10Scheme statelessness', (): void => {
  test('separate instances derive identical keys', (): void => {
    expect(
      new KadenaSlip10Scheme().deriveKeyPair(seed(), KADENA_PATH_0),
    ).toEqual(new KadenaSlip10Scheme().deriveKeyPair(seed(), KADENA_PATH_0));
  });

  test('a signature from one instance verifies on another', (): void => {
    const signer = new KadenaSlip10Scheme();
    const verifier = new KadenaSlip10Scheme();
    const keyPair: IKeyPair = signer.deriveKeyPair(seed(), KADENA_PATH_0);
    const hexString: HexString = toHex('c0ffee');
    const payload: Uint8Array = hexToBin(hexString);

    expect(
      verifier.verify(
        payload,
        signer.sign(payload, keyPair),
        hexToBin(keyPair.publicKey),
      ),
    ).toBeTruthy();
  });

  test('interleaved derivations across indices do not drift', (): void => {
    const scheme = new KadenaSlip10Scheme();
    const first: string = scheme.getAccount(seed(), 0).publicKey;

    scheme.getAccount(seed(), 5);
    scheme.deriveKeyPair(seed(), "m/44'/626'/9'");
    scheme.getAccount(seed(), 1);

    expect(scheme.getAccount(seed(), 0).publicKey).toBe(first);
  });
});

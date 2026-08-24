import {
  CoinType,
  SchemeAlgorithm,
  type IAccount,
  type IKeyPair,
  type IScheme,
} from '@dn-labs/kadena-types/wallet';
import { binToHex, hexToBin, toHex } from '@dn-labs/kadena-utils/crypto';
import { describe, expect, test } from 'vitest';
import {
  KADENA_ACCOUNT_VECTORS_12,
  MAX_HARDENED_INDEX,
  MNEMONIC_12_SEED_HEX,
  SLIP10_VECTOR_1,
  SLIP10_VECTOR_1_SEED_HEX,
} from '../../../../tests/fixtures';
import { KADENA_PREFIX } from '../../kadena.constants';
import { KadenaSlip10Scheme } from '../../KadenaSlip10.scheme';

const seed = (): Uint8Array => hexToBin(MNEMONIC_12_SEED_HEX);

describe('KadenaSlip10Scheme metadata', (): void => {
  test('declares the Kadena SLIP-44 coinType', (): void => {
    expect(new KadenaSlip10Scheme().coinType).toBe(CoinType.Kadena);
    expect(new KadenaSlip10Scheme().coinType).toBe(626);
  });

  test('declares ed25519 as its algorithm', (): void => {
    expect(new KadenaSlip10Scheme().algorithm).toBe(SchemeAlgorithm.Ed25519);
  });
});

describe('KadenaSlip10Scheme buildPath', (): void => {
  test.each([
    [0, "m/44'/626'/0'"],
    [1, "m/44'/626'/1'"],
    [42, "m/44'/626'/42'"],
    [MAX_HARDENED_INDEX, `m/44'/626'/${MAX_HARDENED_INDEX}'`],
  ])(
    'builds a hardened path for index %i',
    (index: number, expected: string): void => {
      expect(new KadenaSlip10Scheme().buildPath({ index })).toBe(expected);
    },
  );

  test('ignores account and change params, which Kadena does not use', (): void => {
    const scheme: IScheme = new KadenaSlip10Scheme();

    expect(scheme.buildPath({ index: 5, account: 9, change: 1 })).toBe(
      "m/44'/626'/5'",
    );
  });
});

describe('KadenaSlip10Scheme.deriveKeyPair', () => {
  test.each(SLIP10_VECTOR_1)(
    'matches SLIP-0010 ed25519 test vector 1 at $path',
    ({ path, publicKey, secretKey }): void => {
      expect(
        new KadenaSlip10Scheme().deriveKeyPair(
          hexToBin(SLIP10_VECTOR_1_SEED_HEX),
          path,
        ),
      ).toEqual({ publicKey, secretKey });
    },
  );

  test.each(KADENA_ACCOUNT_VECTORS_12)(
    'derives the expected keypair on the Kadena path for index $index',
    ({ index, publicKey, secretKey }): void => {
      const scheme = new KadenaSlip10Scheme();

      expect(scheme.deriveKeyPair(seed(), scheme.buildPath({ index }))).toEqual(
        { publicKey, secretKey },
      );
      expect(scheme.deriveKeyPair(seed(), { index })).toEqual({
        publicKey,
        secretKey,
      });
    },
  );

  test('returns 32-byte keys as lowercase hex', (): void => {
    const keyPair: IKeyPair = new KadenaSlip10Scheme().deriveKeyPair(
      seed(),
      "m/44'/626'/0'",
    );

    expect(keyPair.publicKey).toMatch(/^[0-9a-f]{64}$/);
    expect(keyPair.secretKey).toMatch(/^[0-9a-f]{64}$/);
  });

  test('is deterministic for the same seed and path', (): void => {
    const scheme = new KadenaSlip10Scheme();

    expect(scheme.deriveKeyPair(seed(), "m/44'/626'/0'")).toEqual(
      scheme.deriveKeyPair(seed(), "m/44'/626'/0'"),
    );
  });

  test('derives different keys for different paths', (): void => {
    const scheme = new KadenaSlip10Scheme();

    expect(scheme.deriveKeyPair(seed(), "m/44'/626'/0'").secretKey).not.toBe(
      scheme.deriveKeyPair(seed(), "m/44'/626'/1'").secretKey,
    );
  });

  test('derives different keys for different seeds', (): void => {
    const scheme = new KadenaSlip10Scheme();

    expect(scheme.deriveKeyPair(seed(), "m/44'/626'/0'").secretKey).not.toBe(
      scheme.deriveKeyPair(new Uint8Array(64).fill(1), "m/44'/626'/0'")
        .secretKey,
    );
  });

  test('forces hardened derivation for unhardened path segments', (): void => {
    const scheme = new KadenaSlip10Scheme();

    expect(scheme.deriveKeyPair(seed(), 'm/44/626/0')).toEqual(
      scheme.deriveKeyPair(seed(), "m/44'/626'/0'"),
    );
  });

  test('rejects a malformed derivation path', (): void => {
    expect(
      (): IKeyPair =>
        new KadenaSlip10Scheme().deriveKeyPair(seed(), 'not-a-path'),
    ).toThrow();
  });

  test('rejects a seed that is too short for SLIP-0010', (): void => {
    expect(
      (): IKeyPair =>
        new KadenaSlip10Scheme().deriveKeyPair(
          new Uint8Array(4),
          "m/44'/626'/0'",
        ),
    ).toThrow();
  });
});

describe('KadenaSlip10Scheme.getAccount', (): void => {
  test.each(KADENA_ACCOUNT_VECTORS_12)(
    'returns the k: account for index $index',
    ({ index, publicKey, address }): void => {
      const account = new KadenaSlip10Scheme().getAccount(seed(), index);
      expect(account.publicKey).toBe(publicKey);
      expect(account.address).toBe(address);
      expect(account.index).toBe(index);
      expect(account.scheme).toBe('kadena-slip10');
      expect(account.coinType).toBe(CoinType.Kadena);
    },
  );

  test('defaults to index 0', (): void => {
    const scheme = new KadenaSlip10Scheme();
    const accDefault = scheme.getAccount(seed());
    const accZero = scheme.getAccount(seed(), 0);

    expect(accDefault.publicKey).toBe(accZero.publicKey);
    expect(accDefault.address).toBe(accZero.address);
    expect(accDefault.index).toBe(0);
  });

  test('prefixes the address with the Kadena single-key prefix', (): void => {
    const account: IAccount = new KadenaSlip10Scheme().getAccount(seed(), 0);

    expect(KADENA_PREFIX).toBe('k:');
    expect(account.address).toBe(`${KADENA_PREFIX}${account.publicKey}`);
    expect(account.address.startsWith('k:')).toBe(true);
  });

  test('exposes the same public key as deriveKeyPair on the matching path', (): void => {
    const scheme = new KadenaSlip10Scheme();

    expect(scheme.getAccount(seed(), 3).publicKey).toBe(
      scheme.deriveKeyPair(seed(), scheme.buildPath({ index: 3 })).publicKey,
    );
  });

  test('never leaks the secret key', (): void => {
    const account = new KadenaSlip10Scheme().getAccount(seed(), 0);
    expect('secretKey' in account).toBe(false);
    expect(Object.keys(account).sort()).toEqual([
      'address',
      'coinType',
      'index',
      'publicKey',
      'scheme',
    ]);
  });
});

describe('KadenaSlip10Scheme.sign', (): void => {
  const scheme = new KadenaSlip10Scheme();
  const keyPair: IKeyPair = scheme.deriveKeyPair(seed(), "m/44'/626'/0'");
  const payload: Uint8Array = hexToBin(
    toHex('00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff'),
  );

  test('returns a 64-byte signature', (): void => {
    const signature: Uint8Array = scheme.sign(payload, keyPair);

    expect(signature).toBeInstanceOf(Uint8Array);
    expect(signature).toHaveLength(64);
  });

  test('signs the payload bytes it was handed, verifiably', (): void => {
    const signature: Uint8Array = scheme.sign(payload, keyPair);

    expect(scheme.verify(payload, signature, hexToBin(keyPair.publicKey))).toBe(
      true,
    );
  });

  test('is deterministic, as ed25519 requires', (): void => {
    expect(binToHex(scheme.sign(payload, keyPair))).toBe(
      binToHex(scheme.sign(payload, keyPair)),
    );
  });

  test.each([0, 1, 2, 31, 32, 33, 64, 255])(
    'round-trips a %i-byte payload',
    (length: number) => {
      const bytes = new Uint8Array(length);
      for (let i = 0; i < length; i++) bytes[i] = (i * 7 + 1) & 0xff;

      expect(
        scheme.verify(
          bytes,
          scheme.sign(bytes, keyPair),
          hexToBin(keyPair.publicKey),
        ),
      ).toBe(true);
    },
  );

  test('round-trips a payload containing high bytes and NUL', (): void => {
    const bytes: Uint8Array = hexToBin(toHex('00ff00ff8000017f'));

    expect(
      scheme.verify(
        bytes,
        scheme.sign(bytes, keyPair),
        hexToBin(keyPair.publicKey),
      ),
    ).toBe(true);
  });

  test('produces different signatures for different payloads', (): void => {
    expect(binToHex(scheme.sign(hexToBin(toHex('aa')), keyPair))).not.toBe(
      binToHex(scheme.sign(hexToBin(toHex('ab')), keyPair)),
    );
  });

  test('produces different signatures for different keypairs', (): void => {
    const other: IKeyPair = scheme.deriveKeyPair(seed(), "m/44'/626'/1'");

    expect(binToHex(scheme.sign(payload, keyPair))).not.toBe(
      binToHex(scheme.sign(payload, other)),
    );
  });

  test('throws when the secret key is not valid hex of the right length', (): void => {
    expect(
      (): Uint8Array =>
        scheme.sign(payload, {
          publicKey: keyPair.publicKey,
          secretKey: toHex('zz'),
        }),
    ).toThrow();
  });
});

describe('KadenaSlip10Scheme.verify', (): void => {
  const scheme = new KadenaSlip10Scheme();
  const keyPair: IKeyPair = scheme.deriveKeyPair(seed(), "m/44'/626'/0'");
  const publicKey: Uint8Array = hexToBin(keyPair.publicKey);
  const payload: Uint8Array = hexToBin(toHex('cafebabe'));

  test('accepts a genuine signature', (): void => {
    expect(
      scheme.verify(payload, scheme.sign(payload, keyPair), publicKey),
    ).toBe(true);
  });

  test('rejects a signature over a different payload', (): void => {
    expect(
      scheme.verify(
        hexToBin(toHex('cafebabf')),
        scheme.sign(payload, keyPair),
        publicKey,
      ),
    ).toBe(false);
  });

  test('rejects a signature made by another key', (): void => {
    const other: IKeyPair = scheme.deriveKeyPair(seed(), "m/44'/626'/1'");

    expect(scheme.verify(payload, scheme.sign(payload, other), publicKey)).toBe(
      false,
    );
  });

  test('rejects a signature verified against the wrong public key', (): void => {
    const other: IKeyPair = scheme.deriveKeyPair(seed(), "m/44'/626'/1'");

    expect(
      scheme.verify(
        payload,
        scheme.sign(payload, keyPair),
        hexToBin(other.publicKey),
      ),
    ).toBe(false);
  });

  test.each([0, 31, 63])(
    'rejects a bit-flipped signature at byte %i',
    (index: number): void => {
      const tampered: Uint8Array = scheme.sign(payload, keyPair);
      tampered[index] ^= 0x01;

      expect(scheme.verify(payload, tampered, publicKey)).toBe(false);
    },
  );

  test('rejects an all-zero signature', (): void => {
    expect(scheme.verify(payload, new Uint8Array(64), publicKey)).toBe(false);
  });

  test('throws rather than returning false for a wrong-length signature', (): void => {
    expect((): boolean =>
      scheme.verify(payload, new Uint8Array(32), publicKey),
    ).toThrow('bad signature size');
  });

  test('throws rather than returning false for a wrong-length public key', (): void => {
    expect((): boolean =>
      scheme.verify(payload, scheme.sign(payload, keyPair), new Uint8Array(16)),
    ).toThrow('bad public key size');
  });
});

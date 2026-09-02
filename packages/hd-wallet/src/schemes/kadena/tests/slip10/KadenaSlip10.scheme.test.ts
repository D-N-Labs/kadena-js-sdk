import {
  type IKeyPair,
  SignatureAlgorithm,
} from '@dn-labs/kadena-types/signing';
import { binToHex, hexToBin, toHex } from '@dn-labs/kadena-utils/crypto';
import { CoinType, type IAccount, type IScheme } from '@dn-labs/wallet-sdk';
import { describe, expect, test } from 'vitest';
import {
  KADENA_ACCOUNT_VECTORS_12,
  MAX_HARDENED_INDEX,
  MNEMONIC_12_SEED_HEX,
} from '../../../../tests/fixtures';

import { KADENA_ADDRESS_PREFIX } from '@dn-labs/wallet-sdk';
import { KadenaSlip10Scheme } from '../../KadenaSlip10.scheme';

const seed = (): Uint8Array => hexToBin(MNEMONIC_12_SEED_HEX);

describe('KadenaSlip10Scheme metadata', (): void => {
  test('declares the Kadena SLIP-44 coinType', (): void => {
    expect(new KadenaSlip10Scheme().coinType).toBe(CoinType.Kadena);
    expect(new KadenaSlip10Scheme().coinType).toBe(626);
  });

  test('declares ed25519 as its algorithm', (): void => {
    expect(new KadenaSlip10Scheme().algorithm).toBe(SignatureAlgorithm.Ed25519);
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

    // @ts-expect-error
    expect(scheme.buildPath({ index: 5, account: 9, change: 1 })).toBe(
      "m/44'/626'/5'",
    );
  });
});

describe('KadenaSlip10Scheme.deriveKeyPair', (): void => {
  test.each(KADENA_ACCOUNT_VECTORS_12)(
    'derives the expected keypair on the Kadena path for index $index',
    ({ index, publicKey, secretKey }): void => {
      const scheme = new KadenaSlip10Scheme();

      expect(scheme.deriveKeyPair(seed(), scheme.buildPath({ index }))).toEqual(
        { algorithm: SignatureAlgorithm.Ed25519, publicKey, secretKey },
      );
      expect(scheme.deriveKeyPair(seed(), { index })).toEqual({
        algorithm: SignatureAlgorithm.Ed25519,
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
    expect((): IKeyPair =>
      new KadenaSlip10Scheme().deriveKeyPair(seed(), 'not-a-path'),
    ).toThrow();
  });

  test('rejects a seed that is too short for SLIP-0010', (): void => {
    expect((): IKeyPair =>
      new KadenaSlip10Scheme().deriveKeyPair(
        new Uint8Array(4),
        "m/44'/626'/0'",
      ),
    ).toThrow();
  });
});

describe('KadenaSlip10Scheme validatePath', (): void => {
  const scheme = new KadenaSlip10Scheme();

  test.each([
    ["m/44'/626'/0'", true],
    ["m/44'/626'/1'", true],
    ["m/44'/626'/42'", true],
    [`m/44'/626'/${MAX_HARDENED_INDEX}'`, true],
    ['m/44/626/0', true],
    ['m/44h/626h/0h', true],
    ['M/44/626/0', true],
    ["m/44'/60'/0'", false],
    ["m/44'/1'/0'", false],
    ["m/44'/626'/0'/0'", false],
    [`m/44'/626'/${MAX_HARDENED_INDEX + 1}'`, false],
    ['not-a-path', false],
    ['', false],
  ])('validates %s as %s', (path: string, expected: boolean): void => {
    expect(scheme.validatePath(path)).toBe(expected);
  });
});

describe('KadenaSlip10Scheme.getAccount', (): void => {
  test.each(KADENA_ACCOUNT_VECTORS_12)(
    'returns the k: account for index $index',
    ({ index, publicKey, address }): void => {
      const account: IAccount = new KadenaSlip10Scheme().getAccount(
        seed(),
        index,
      );
      expect(account.publicKey).toBe(publicKey);
      expect(account.address).toBe(address);
      expect(account.index).toBe(index);
      expect(account.scheme.id).toBe('kadena-slip10');
      expect(account.scheme.coinType).toBe(CoinType.Kadena);
    },
  );

  test('defaults to index 0', (): void => {
    const scheme = new KadenaSlip10Scheme();
    const accDefault: IAccount = scheme.getAccount(seed());
    const accZero: IAccount = scheme.getAccount(seed(), 0);

    expect(accDefault.publicKey).toBe(accZero.publicKey);
    expect(accDefault.address).toBe(accZero.address);
    expect(accDefault.index).toBe(0);
  });

  test('prefixes the address with the Kadena single-key prefix', (): void => {
    const account: IAccount = new KadenaSlip10Scheme().getAccount(seed(), 0);

    expect(KADENA_ADDRESS_PREFIX).toBe('k:');
    expect(account.address).toBe(
      `${KADENA_ADDRESS_PREFIX}${account.publicKey}`,
    );
    expect(account.address.startsWith('k:')).toBeTruthy();
  });

  test('exposes the same public key as deriveKeyPair on the matching path', (): void => {
    const scheme = new KadenaSlip10Scheme();

    expect(scheme.getAccount(seed(), 3).publicKey).toBe(
      scheme.deriveKeyPair(seed(), scheme.buildPath({ index: 3 })).publicKey,
    );
  });

  test('never leaks the secret key', (): void => {
    const account: IAccount = new KadenaSlip10Scheme().getAccount(seed(), 0);
    expect('secretKey' in account).toBeFalsy();
    expect(Object.keys(account).sort()).toEqual([
      'address',
      'index',
      'publicKey',
      'scheme',
      'type',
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

    expect(
      scheme.verify(payload, signature, hexToBin(keyPair.publicKey)),
    ).toBeTruthy();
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
      ).toBeTruthy();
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
    ).toBeTruthy();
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

  test('signs string and Uint8Array payloads identically', (): void => {
    const text = 'hello kadena slip10';
    const textBytes: Uint8Array = new TextEncoder().encode(text);

    const sigString: Uint8Array = scheme.sign(text, keyPair);
    const sigBytes: Uint8Array = scheme.sign(textBytes, keyPair);

    expect(sigString).toEqual(sigBytes);
    expect(
      scheme.verify(text, sigString, hexToBin(keyPair.publicKey)),
    ).toBeTruthy();
  });

  test('throws when the secret key is not valid hex of the right length', (): void => {
    expect((): Uint8Array =>
      scheme.sign(payload, {
        algorithm: SignatureAlgorithm.Ed25519,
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
    ).toBeTruthy();
  });

  test('rejects a signature over a different payload', (): void => {
    expect(
      scheme.verify(
        hexToBin(toHex('cafebabf')),
        scheme.sign(payload, keyPair),
        publicKey,
      ),
    ).toBeFalsy();
  });

  test('rejects a signature made by another key', (): void => {
    const other: IKeyPair = scheme.deriveKeyPair(seed(), "m/44'/626'/1'");

    expect(
      scheme.verify(payload, scheme.sign(payload, other), publicKey),
    ).toBeFalsy();
  });

  test('rejects a signature verified against the wrong public key', (): void => {
    const other: IKeyPair = scheme.deriveKeyPair(seed(), "m/44'/626'/1'");

    expect(
      scheme.verify(
        payload,
        scheme.sign(payload, keyPair),
        hexToBin(other.publicKey),
      ),
    ).toBeFalsy();
  });

  test.each([0, 31, 63])(
    'rejects a bit-flipped signature at byte %i',
    (index: number): void => {
      const tampered: Uint8Array = scheme.sign(payload, keyPair);
      tampered[index] ^= 0x01;

      expect(scheme.verify(payload, tampered, publicKey)).toBeFalsy();
    },
  );

  test('rejects an all-zero signature', (): void => {
    expect(scheme.verify(payload, new Uint8Array(64), publicKey)).toBeFalsy();
  });

  test('rejects a wrong-length signature', (): void => {
    expect(scheme.verify(payload, new Uint8Array(32), publicKey)).toBeFalsy();
  });

  test('rejects a wrong-length public key', (): void => {
    expect(
      scheme.verify(payload, scheme.sign(payload, keyPair), new Uint8Array(16)),
    ).toBeFalsy();
  });
});

import type { HexString } from '@dn-labs/kadena-types/encoding';
import {
  SignatureAlgorithm,
  type SignatureWithHash,
  type IKeyPair,
} from '@dn-labs/kadena-types/signing';
import {
  binToHex,
  hash,
  hashBin,
  hexToBin,
  restoreKeyPairFromSecretKey,
  sign,
  signHash,
  toHex,
} from '@dn-labs/kadena-utils/crypto';
import { type IAccount } from '@dn-labs/wallet-sdk';
import { describe, expect, test } from 'vitest';
import {
  KADENA_ACCOUNT_VECTORS_12,
  KADENA_ACCOUNT_VECTORS_24,
  MAX_HARDENED_INDEX,
  MNEMONIC_12_SEED_HEX,
  MNEMONIC_24_SEED_HEX,
} from '../../../../tests/fixtures';
import { KadenaSlip10Scheme } from '../../KadenaSlip10.scheme';

const seed = (): Uint8Array => hexToBin(MNEMONIC_12_SEED_HEX);
const seed24 = (): Uint8Array => hexToBin(MNEMONIC_24_SEED_HEX);
const KADENA_PATH_0 = "m/44'/626'/0'";

const sigOf = (command: { sig?: string }): HexString => {
  expect(command.sig).toBeTypeOf('string');
  return toHex(command.sig as string);
};

describe('KadenaSlip10Scheme ed25519 keypair integrity', (): void => {
  test.each(KADENA_ACCOUNT_VECTORS_12)(
    'the public key at index $index is the genuine ed25519 pair of the secret key',
    ({ index, publicKey, secretKey }): void => {
      const restored: IKeyPair = restoreKeyPairFromSecretKey(toHex(secretKey));

      expect(restored.publicKey).toBe(publicKey);
      expect(new KadenaSlip10Scheme().getAccount(seed(), index).publicKey).toBe(
        restored.publicKey,
      );
    },
  );

  test('exposes the 32-byte ed25519 seed, not a 64-byte expanded secret key', (): void => {
    const keyPair: IKeyPair = new KadenaSlip10Scheme().deriveKeyPair(
      seed(),
      KADENA_PATH_0,
    );

    expect(hexToBin(keyPair.secretKey)).toHaveLength(32);
    expect(hexToBin(keyPair.publicKey)).toHaveLength(32);
  });
});

describe('KadenaSlip10Scheme interoperability with kadena-utils signing', (): void => {
  const scheme = new KadenaSlip10Scheme();
  const keyPair: IKeyPair = scheme.deriveKeyPair(seed(), KADENA_PATH_0);
  const command: string = JSON.stringify({
    networkId: 'mainnet01',
    payload: {
      exec: {
        code: '(coin.details "k:abc")',
        data: {},
      },
    },
  });

  test('verifies a signature produced by the utils blake2b signing path', (): void => {
    const signed: SignatureWithHash = sign(command, keyPair);

    expect(
      scheme.verify(
        hashBin(command),
        hexToBin(sigOf(signed)),
        hexToBin(keyPair.publicKey),
      ),
    ).toBeTruthy();
  });

  test('produces byte-identical signatures to the utils signing path', (): void => {
    expect(binToHex(scheme.sign(hashBin(command), keyPair))).toBe(
      sign(command, keyPair).sig,
    );
  });

  test('agrees with sign given the same digest as base64url', (): void => {
    const { sig } = signHash(hash(command), keyPair);

    expect(binToHex(scheme.sign(hashBin(command), keyPair))).toBe(sig);
  });

  test('carries the signer public key through the utils path unchanged', (): void => {
    expect(sign(command, keyPair).pubKey).toBe(keyPair.publicKey);
  });

  test('a signature over one command does not verify against another', (): void => {
    const other: string = JSON.stringify({ networkId: 'testnet06' });

    expect(
      scheme.verify(
        hashBin(other),
        hexToBin(sigOf(sign(command, keyPair))),
        hexToBin(keyPair.publicKey),
      ),
    ).toBeFalsy();
  });
});

describe('KadenaSlip10Scheme payload encoding regressions', (): void => {
  const scheme = new KadenaSlip10Scheme();
  const keyPair: IKeyPair = scheme.deriveKeyPair(seed(), KADENA_PATH_0);
  const publicKey: Uint8Array = hexToBin(keyPair.publicKey);

  test('does not reinterpret a payload whose hex form is also valid base64', (): void => {
    const payload: Uint8Array = hexToBin(
      toHex('30313233343536373839616263646566'),
    );

    expect(
      scheme.verify(payload, scheme.sign(payload, keyPair), publicKey),
    ).toBeTruthy();
  });

  test('signs payloads that differ only in trailing zero bytes distinctly', (): void => {
    const short: Uint8Array = hexToBin(toHex('00'));
    const long: Uint8Array = hexToBin(toHex('0000'));

    expect(binToHex(scheme.sign(short, keyPair))).not.toBe(
      binToHex(scheme.sign(long, keyPair)),
    );
    expect(
      scheme.verify(short, scheme.sign(short, keyPair), publicKey),
    ).toBeTruthy();
    expect(
      scheme.verify(short, scheme.sign(long, keyPair), publicKey),
    ).toBeFalsy();
  });

  test.each([
    ['all-zero', new Uint8Array(32)],
    ['all-0xff', new Uint8Array(32).fill(0xff)],
  ])(
    'round-trips an %s payload',
    (_label: string, payload: Uint8Array): void => {
      expect(
        scheme.verify(payload, scheme.sign(payload, keyPair), publicKey),
      ).toBeTruthy();
    },
  );

  test('round-trips a 1 KiB payload', (): void => {
    const payload = new Uint8Array(1024);
    for (let i = 0; i < payload.length; i++) payload[i] = (i * 31) & 0xff;

    expect(
      scheme.verify(payload, scheme.sign(payload, keyPair), publicKey),
    ).toBeTruthy();
  });
});

describe('KadenaSlip10Scheme with a 24-word mnemonic seed', (): void => {
  test.each(KADENA_ACCOUNT_VECTORS_24)(
    'derives the expected account and keypair for index $index',
    ({ index, publicKey, secretKey, address }): void => {
      const scheme = new KadenaSlip10Scheme();
      const account = scheme.getAccount(seed24(), index);

      expect(account.publicKey).toBe(publicKey);
      expect(account.address).toBe(address);
      expect(account.index).toBe(index);
      expect(
        scheme.deriveKeyPair(seed24(), scheme.buildPath({ index })),
      ).toEqual({
        algorithm: SignatureAlgorithm.Ed25519,
        publicKey,
        secretKey,
      });
    },
  );

  test('derives a different account than the 12-word seed at the same index', (): void => {
    const scheme = new KadenaSlip10Scheme();

    expect(scheme.getAccount(seed24(), 0).publicKey).not.toBe(
      scheme.getAccount(seed(), 0).publicKey,
    );
  });

  test('round-trips a signature on the 24-word seed', (): void => {
    const scheme = new KadenaSlip10Scheme();
    const keyPair: IKeyPair = scheme.deriveKeyPair(seed24(), KADENA_PATH_0);
    const payload: Uint8Array = hashBin(
      '(transfer-create "k:sender" "k:receiver" (read-keyset "guard") 1)',
    );

    expect(
      scheme.verify(
        payload,
        scheme.sign(payload, keyPair),
        hexToBin(keyPair.publicKey),
      ),
    ).toBeTruthy();
  });
});

describe('KadenaSlip10Scheme.getAccount address shape', (): void => {
  test.each([0, 1, 7, MAX_HARDENED_INDEX])(
    'index %i yields a k: address of 66 characters',
    (index: number) => {
      const account: IAccount = new KadenaSlip10Scheme().getAccount(
        seed(),
        index,
      );

      expect(account.address).toMatch(/^k:[0-9a-f]{64}$/);
      expect(account.address).toHaveLength(66);
    },
  );

  test('distinct indices yield distinct addresses', (): void => {
    const scheme = new KadenaSlip10Scheme();
    const addresses = new Set(
      [0, 1, 2, 3, 4, 5].map(
        (index: number): string => scheme.getAccount(seed(), index).address,
      ),
    );

    expect(addresses.size).toBe(6);
  });
});

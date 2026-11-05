import type { HexString } from '@dn-labs/kadena-types/encoding';
import {
  SignatureAlgorithm,
  type IEd25519KeyPair,
  type IPublicKey,
  type SignatureWithHash,
} from '@dn-labs/kadena-types/signing';
import {
  binToHex,
  genKeyPair,
  hash,
  hashBin,
  hexToBin,
  sign,
  toHex,
} from '@dn-labs/kadena-utils/crypto';
import { CoinType, MAX_HARDENED_INDEX } from '@dn-labs/wallet-sdk';
import { describe, expect, test } from 'vitest';
import { INS_SIGN_HASH, INS_SIGN_TX } from '../constants';
import { KadenaLedgerClient } from '../KadenaLedgerClient';
import { KadenaLedgerScheme } from '../KadenaLedgerScheme';
import {
  createInMemoryTransport,
  type InMemoryTransportAdapter,
} from './fakes';

describe('KadenaLedgerScheme', (): void => {
  const scheme: KadenaLedgerScheme = new KadenaLedgerScheme();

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

  test('derives keypair (public key material) from in-memory hardware transport', async (): Promise<void> => {
    const transport: InMemoryTransportAdapter = createInMemoryTransport();
    const client: KadenaLedgerClient =
      await KadenaLedgerClient.createWithTransport(transport);

    try {
      const result0: IPublicKey = await scheme.deriveKeyPair(client, {
        index: 0,
      });
      expect(result0.publicKey).toBe(transport.getPublicKey(0));

      const result2: IPublicKey = await scheme.deriveKeyPair(
        client,
        "m/44'/626'/2'",
      );
      expect(result2.publicKey).toBe(transport.getPublicKey(2));

      await expect(
        scheme.deriveKeyPair(client, "m/44'/60'/0'"),
      ).rejects.toThrow('Invalid Kadena derivation path');
    } finally {
      await client.close();
    }
  });

  test('verifies genuine Ed25519 signature for string, binary, 32-byte hash, hex hash, and base64url hash payloads', (): void => {
    const keyPair: IEd25519KeyPair = genKeyPair();
    const payload = 'test-verification-message';
    const { sig }: SignatureWithHash = sign(payload, keyPair);
    const payloadBytes: Uint8Array = new TextEncoder().encode(payload);
    const digestBytes: Uint8Array = hashBin(payloadBytes);
    const digestHex: string = binToHex(digestBytes);
    const digestBase64Url: string = hash(payload);

    expect(
      scheme.verify(payload, hexToBin(sig!), hexToBin(keyPair.publicKey)),
    ).toBe(true);
    expect(
      scheme.verify(digestBytes, hexToBin(sig!), hexToBin(keyPair.publicKey)),
    ).toBe(true);
    expect(
      scheme.verify(digestHex, hexToBin(sig!), hexToBin(keyPair.publicKey)),
    ).toBe(true);
    expect(
      scheme.verify(
        digestBase64Url,
        hexToBin(sig!),
        hexToBin(keyPair.publicKey),
      ),
    ).toBe(true);
    expect(
      scheme.verify(
        'tampered-payload',
        hexToBin(sig!),
        hexToBin(keyPair.publicKey),
      ),
    ).toBe(false);
  });

  test('routes 32-byte Uint8Array and 64-char hex strings to INS_SIGN_HASH and transactions to INS_SIGN_TX across account indices', async (): Promise<void> => {
    const transport: InMemoryTransportAdapter = createInMemoryTransport();
    const client: KadenaLedgerClient =
      await KadenaLedgerClient.createWithTransport(transport);

    try {
      const digest: Uint8Array = hashBin('scheme-hash-test');
      const digestHex: string = binToHex(digest);

      transport.clearSentApdus();
      const sigIndex0: Uint8Array = await scheme.sign(digest, client);
      expect(transport.sentApdus[0]?.ins).toBe(INS_SIGN_HASH);
      expect(transport.sentApdus[0]?.data.subarray(0, 32)).toEqual(digest);
      expect(
        scheme.verify(digest, sigIndex0, hexToBin(transport.getPublicKey(0))),
      ).toBe(true);

      transport.clearSentApdus();
      const sigHexIndex2: Uint8Array = await scheme.sign(digestHex, client, {
        index: 2,
      });
      expect(transport.sentApdus[0]?.ins).toBe(INS_SIGN_HASH);
      expect(transport.sentApdus[0]?.data.subarray(0, 32)).toEqual(digest);
      expect(
        scheme.verify(
          digest,
          sigHexIndex2,
          hexToBin(transport.getPublicKey(2)),
        ),
      ).toBe(true);
      expect(
        scheme.verify(
          digest,
          sigHexIndex2,
          hexToBin(transport.getPublicKey(0)),
        ),
      ).toBe(false);

      transport.clearSentApdus();
      const rawTx32Chars = '(coin.transfer "a" "b" 1.000000)'; // 32 ASCII chars, not a 64-char hex hash
      expect(rawTx32Chars.length).toBe(32);
      const txSigIndex3: Uint8Array = await scheme.sign(rawTx32Chars, client, {
        path: "m/44'/626'/3'",
      });
      expect(transport.sentApdus[0]?.ins).toBe(INS_SIGN_TX);
      expect(
        scheme.verify(
          rawTx32Chars,
          txSigIndex3,
          hexToBin(transport.getPublicKey(3)),
        ),
      ).toBe(true);

      transport.clearSentApdus();
      const shortBytes: Uint8Array = new Uint8Array([1, 2, 3, 4, 5]);
      const shortSig: Uint8Array = await scheme.sign(
        shortBytes,
        client,
        "m/44'/626'/1'",
      );
      expect(transport.sentApdus[0]?.ins).toBe(INS_SIGN_TX);
      expect(
        scheme.verify(
          shortBytes,
          shortSig,
          hexToBin(transport.getPublicKey(1)),
        ),
      ).toBe(true);
    } finally {
      await client.close();
    }
  });
});

import type { HexString } from '@dn-labs/kadena-types/encoding';
import {
  CoinType,
  type IAccount,
  type IKeyPair,
  type SignerFn,
} from '@dn-labs/kadena-types/wallet';

import { toHex } from '@dn-labs/kadena-utils/crypto';
import { describe, expect, test } from 'vitest';
import { Account } from '../Account';
import { AccountBuilder } from '../account.builder';
import { HDWallet } from '../HdWallet';
import { KADENA_PREFIX, KadenaSlip10Scheme } from '../schemes';
import {
  MNEMONIC_12_KADENA_PUBLIC_KEY_INDEX_0,
  VALID_MNEMONIC_12,
} from './fixtures';

describe('Account Module', (): void => {
  test('holds identity properties and keypair', async (): Promise<void> => {
    const wallet: HDWallet = await HDWallet.fromMnemonic(VALID_MNEMONIC_12);
    const account: IAccount = wallet.getAccount(0);

    expect(account).toBeInstanceOf(Account);
    expect(account.publicKey).toBe(MNEMONIC_12_KADENA_PUBLIC_KEY_INDEX_0);
    expect(account.address).toBe(
      `${KADENA_PREFIX}${MNEMONIC_12_KADENA_PUBLIC_KEY_INDEX_0}`,
    );
    expect(account.index).toBe(0);
    expect(account.scheme.id).toBe('kadena-slip10');
    expect(account.scheme.coinType).toBe(CoinType.Kadena);
    expect(account.canSign).toBe(true);
    expect(account.hasPrivateKey).toBe(true);

    const keyPair: IKeyPair | undefined = account.getKeyPair();
    expect(keyPair).toBeDefined();
    expect(keyPair?.publicKey).toBe(MNEMONIC_12_KADENA_PUBLIC_KEY_INDEX_0);
    expect(keyPair?.secretKey).toHaveLength(64);
  });

  test('signs and verifies payload directly on account instance with bytes and string', async (): Promise<void> => {
    const wallet: HDWallet = await HDWallet.fromMnemonic(VALID_MNEMONIC_12);
    const account: IAccount = wallet.getAccount(2);

    const payload = 'kadena account';
    const payloadBytes: Uint8Array = new TextEncoder().encode(payload);
    const signatureFromBytes: Uint8Array = await account.sign(payloadBytes);
    expect(signatureFromBytes).toHaveLength(64);
    expect(account.verify(payloadBytes, signatureFromBytes)).toBeTruthy();
    expect(
      account.verify(
        new TextEncoder().encode('other payload'),
        signatureFromBytes,
      ),
    ).toBeFalsy();

    const signatureFromStr: Uint8Array = await account.sign(payload);
    expect(signatureFromStr).toEqual(signatureFromBytes);
    expect(account.verify(payload, signatureFromStr)).toBeTruthy();
    expect(account.verify('other string', signatureFromStr)).toBeFalsy();
  });

  describe('AccountBuilder', (): void => {
    const scheme = new KadenaSlip10Scheme();
    const publicKey: HexString = toHex('a'.repeat(64));

    test('builds a watch-only account without keypair or signer', async (): Promise<void> => {
      const account: Account = Account.builder()
        .setPublicKey(publicKey)
        .setScheme(scheme)
        .setIndex(5)
        .build();

      expect(account.publicKey).toBe(publicKey);
      expect(account.address).toBe(`${KADENA_PREFIX}${publicKey}`);
      expect(account.index).toBe(5);
      expect(account.scheme).toBe(scheme);
      expect(account.canSign).toBe(false);
      expect(account.hasPrivateKey).toBe(false);
      expect(account.getKeyPair()).toBeUndefined();

      await expect(account.sign('test')).rejects.toThrow(
        'Account does not have signing capabilities.',
      );
    });

    test('builds an account with an external async signer', async (): Promise<void> => {
      const mockSignature: Uint8Array = new Uint8Array(64).fill(7);
      const signerCallback: SignerFn = async (
        _payload: Uint8Array | string,
      ): Promise<Uint8Array> => mockSignature;

      const account: Account = new AccountBuilder()
        .setPublicKey(publicKey)
        .setIndex(0)
        .setScheme(scheme)
        .setSigner(signerCallback)
        .build();

      expect(account.canSign).toBe(true);
      expect(account.hasPrivateKey).toBe(false);
      expect(account.getKeyPair()).toBeUndefined();

      const signature: Uint8Array = await account.sign('hardware payload');
      expect(signature).toEqual(mockSignature);
    });

    test('builds an account using a pure IScheme without seed deriver', async (): Promise<void> => {
      const pureScheme = {
        id: 'kadena-slip10' as const,
        coinType: CoinType.Kadena,
        algorithm: 'ed25519' as const,
        getAddress: (pk: HexString): string => `k:${pk}`,
        buildPath: ({ index }: { index: number }): string =>
          `m/44'/626'/${index}'`,
        validatePath: (path: string): boolean => path.startsWith("m/44'/626'"),
        sign: (): Uint8Array => new Uint8Array(64),
        verify: (): boolean => true,
      };

      const hardwareSig: Uint8Array = new Uint8Array(64).fill(9);
      const account: Account = Account.builder()
        .setPublicKey(publicKey)
        .setIndex(0)
        .setScheme(pureScheme)
        .setSigner(async (): Promise<Uint8Array> => hardwareSig)
        .build();

      expect(account.address).toBe(`k:${publicKey}`);
      expect(account.canSign).toBe(true);
      expect(account.hasPrivateKey).toBe(false);
      expect(await account.sign('test')).toEqual(hardwareSig);
      expect(account.verify('test', hardwareSig)).toBe(true);
    });

    test('validates missing required properties', (): void => {
      expect((): Account => new AccountBuilder().build()).toThrow(
        'AccountBuilder: publicKey is required.',
      );

      expect((): Account =>
        new AccountBuilder().setPublicKey(publicKey).build(),
      ).toThrow('AccountBuilder: scheme is required.');
    });
  });
});

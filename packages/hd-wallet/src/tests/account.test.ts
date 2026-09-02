import type { HexString } from '@dn-labs/kadena-types/encoding';
import {
  type IEd25519KeyPair,
  type IKeyPair,
  SignatureAlgorithm,
} from '@dn-labs/kadena-types/signing';
import { toHex } from '@dn-labs/kadena-utils/crypto';
import {
  Account,
  CoinType,
  HardwareAccountBuilder,
  HdAccountBuilder,
  type IAccount,
  type IHardwareAccount,
  type IHdAccount,
  type IWatchAccount,
  KADENA_ADDRESS_PREFIX,
  type SignerFn,
  WatchAccountBuilder,
} from '@dn-labs/wallet-sdk';
import { describe, expect, test } from 'vitest';
import { HDWallet, KadenaSlip10Scheme } from '../index';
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
      `${KADENA_ADDRESS_PREFIX}${MNEMONIC_12_KADENA_PUBLIC_KEY_INDEX_0}`,
    );
    expect(account.index).toBe(0);
    expect(account.scheme.id).toBe('kadena-slip10');
    expect(account.scheme.coinType).toBe(CoinType.Kadena);
    expect(account.type).toBe('hd');

    if (account.type === 'hd') {
      const keyPair: IKeyPair = account.getKeyPair();
      expect(keyPair).toBeDefined();
      expect(keyPair.publicKey).toBe(MNEMONIC_12_KADENA_PUBLIC_KEY_INDEX_0);
      expect(keyPair.secretKey).toHaveLength(64);
      expect(keyPair.algorithm).toBe(SignatureAlgorithm.Ed25519);
    }
  });

  test('signs and verifies payload directly on account instance with bytes and string', async (): Promise<void> => {
    const wallet: HDWallet = await HDWallet.fromMnemonic(VALID_MNEMONIC_12);
    const account: IAccount = wallet.getAccount(2);

    const payload = 'kadena account';
    const payloadBytes: Uint8Array = new TextEncoder().encode(payload);

    if (account.type !== 'watch') {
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
    }
  });

  describe('Builders', (): void => {
    const scheme = new KadenaSlip10Scheme();
    const publicKey: HexString = toHex('a'.repeat(64));

    test('builds a watch account with WatchAccountBuilder', async (): Promise<void> => {
      const account: IWatchAccount = new WatchAccountBuilder()
        .setPublicKey(publicKey)
        .setScheme(scheme)
        .build();

      expect(account.publicKey).toBe(publicKey);
      expect(account.address).toBe(`${KADENA_ADDRESS_PREFIX}${publicKey}`);
      expect(account.index).toBe(NaN);
      expect(account.scheme).toBe(scheme);
      expect(account.type).toBe('watch');

      expect('getKeyPair' in account).toBe(true);
      expect((): IKeyPair => (account as Account).getKeyPair()).toThrow(
        'Account does not have an exportable keypair (type: watch).',
      );
      await expect((account as Account).sign('test')).rejects.toThrow(
        'Account cannot sign (type: watch).',
      );
    });

    test('builds an account with HardwareAccountBuilder and external signer', async (): Promise<void> => {
      const mockSignature: Uint8Array = new Uint8Array(64).fill(7);
      const signerCallback: SignerFn = async (
        _payload: Uint8Array | string,
      ): Promise<Uint8Array> => mockSignature;

      const account: IHardwareAccount = new HardwareAccountBuilder()
        .setPublicKey(publicKey)
        .setIndex(0)
        .setScheme(scheme as any)
        .setSigner(signerCallback)
        .build();

      expect(account.type).toBe('hardware');
      expect((): IKeyPair => (account as Account).getKeyPair()).toThrow(
        'Account does not have an exportable keypair (type: hardware).',
      );

      const signature: Uint8Array = await account.sign('hardware payload');
      expect(signature).toEqual(mockSignature);
    });

    test('builds a hd account with HdAccountBuilder', async (): Promise<void> => {
      const wallet: HDWallet = await HDWallet.fromMnemonic(VALID_MNEMONIC_12);
      const keyPair: IEd25519KeyPair = wallet.deriveKeyPair(
        0,
      ) as IEd25519KeyPair;

      const account: IHdAccount = new HdAccountBuilder()
        .setPublicKey(keyPair.publicKey)
        .setIndex(0)
        .setScheme(scheme)
        .setKeyPair(keyPair)
        .build();

      expect(account.type).toBe('hd');
      expect(account.address).toBe(`k:${keyPair.publicKey}`);
      expect(account.getKeyPair()).toEqual(keyPair);

      const signature: Uint8Array = await account.sign('test');
      expect(signature).toHaveLength(64);
      expect(account.verify('test', signature)).toBe(true);
    });

    test('validates missing required properties across builders', (): void => {
      expect((): IWatchAccount => new WatchAccountBuilder().build()).toThrow(
        'publicKey is required.',
      );

      expect((): IWatchAccount =>
        new WatchAccountBuilder().setPublicKey(publicKey).build(),
      ).toThrow('scheme is required.');

      expect((): IHdAccount => new HdAccountBuilder().build()).toThrow(
        'scheme is required.',
      );

      expect((): IHardwareAccount =>
        new HardwareAccountBuilder().build(),
      ).toThrow('publicKey is required.');
    });
  });
});

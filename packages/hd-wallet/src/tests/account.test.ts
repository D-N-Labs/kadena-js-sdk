import type { HexString } from '@dn-labs/kadena-types/encoding';
import {
  type IEd25519KeyPair,
  type IKeyPair,
  SignatureAlgorithm,
} from '@dn-labs/kadena-types/signing';
import { toHex } from '@dn-labs/kadena-utils/crypto';
import {
  AccountBase,
  CoinType,
  createHardwareAccount,
  createHdAccount,
  createWatchAccount,
  HardwareAccount,
  HdAccount,
  type IAccount,
  type IHardwareAccount,
  type IHdAccount,
  type IWatchAccount,
  KADENA_ADDRESS_PREFIX,
  type SignerFn,
  WatchAccount,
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
    const account: IAccount = wallet.getAccount({ index: 0 });

    expect(account).toBeInstanceOf(AccountBase);
    expect(account).toBeInstanceOf(HdAccount);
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
    const account: IAccount = wallet.getAccount({ index: 2 });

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

  describe('Factory Functions', (): void => {
    const scheme = new KadenaSlip10Scheme();
    const publicKey: HexString = toHex('a'.repeat(64));

    test('creates a watch account with createWatchAccount', async (): Promise<void> => {
      const account: IWatchAccount = createWatchAccount({
        publicKey,
        scheme,
      });

      expect(account).toBeInstanceOf(AccountBase);
      expect(account).toBeInstanceOf(WatchAccount);
      expect(account.publicKey).toBe(publicKey);
      expect(account.address).toBe(`${KADENA_ADDRESS_PREFIX}${publicKey}`);
      expect(account.index).toBe(NaN);
      expect(account.scheme).toBe(scheme);
      expect(account.type).toBe('watch');
    });

    test('creates an account with createHardwareAccount and external signer', async (): Promise<void> => {
      const mockSignature: Uint8Array = new Uint8Array(64).fill(7);
      const signerCallback: SignerFn = async (
        _payload: Uint8Array | string,
      ): Promise<Uint8Array> => mockSignature;

      const account: IHardwareAccount = createHardwareAccount({
        publicKey,
        index: 0,
        scheme: scheme as any,
        signer: signerCallback,
      });

      expect(account).toBeInstanceOf(AccountBase);
      expect(account).toBeInstanceOf(HardwareAccount);
      expect(account.type).toBe('hardware');

      const signature: Uint8Array = await account.sign('hardware payload');
      expect(signature).toEqual(mockSignature);
    });

    test('creates a hd account with createHdAccount', async (): Promise<void> => {
      const wallet: HDWallet = await HDWallet.fromMnemonic(VALID_MNEMONIC_12);
      const keyPair: IEd25519KeyPair = wallet.deriveKeyPair({
        index: 0,
      }) as IEd25519KeyPair;

      const account: IHdAccount = createHdAccount({
        publicKey: keyPair.publicKey,
        index: 0,
        scheme,
        keyPair,
      });

      expect(account).toBeInstanceOf(AccountBase);
      expect(account).toBeInstanceOf(HdAccount);
      expect(account.type).toBe('hd');
      expect(account.address).toBe(`k:${keyPair.publicKey}`);
      expect(account.getKeyPair()).toEqual(keyPair);

      const signature: Uint8Array = await account.sign('test');
      expect(signature).toHaveLength(64);
      expect(account.verify('test', signature)).toBe(true);
    });

    test('validates missing required properties across factory functions', (): void => {
      expect((): IWatchAccount =>
        createWatchAccount({
          publicKey: '' as HexString,
          scheme,
        }),
      ).toThrow('publicKey is required.');

      expect((): IWatchAccount =>
        createWatchAccount({
          publicKey,
          scheme: undefined as any,
        }),
      ).toThrow('scheme is required.');

      expect((): IHdAccount =>
        createHdAccount({
          scheme: undefined as any,
          keyPair: undefined as any,
        }),
      ).toThrow('scheme is required.');

      expect((): IHardwareAccount =>
        createHardwareAccount({
          publicKey: '' as HexString,
          scheme: scheme as any,
          signer: async (): Promise<Uint8Array> => new Uint8Array(),
        }),
      ).toThrow('publicKey is required.');
    });
  });
});

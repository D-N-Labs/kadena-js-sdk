import { CoinType, type IAccount } from '@dn-labs/kadena-types/wallet';
import { hexToBin } from '@dn-labs/kadena-utils/crypto';
import { describe, expect, test } from 'vitest';
import { HDWallet } from '../HdWallet';
import { KadenaSlip10Scheme } from '../schemes';
import {
  ENCRYPTED_MNEMONIC_12_SEED_HEX,
  ENCRYPTED_MNEMONIC_24_SEED_HEX,
  INVALID_CHECKSUM_MNEMONIC,
  KADENA_ACCOUNT_VECTORS_12,
  KADENA_ACCOUNT_VECTORS_24,
  MNEMONIC_12_KADENA_PUBLIC_KEY_INDEX_0,
  MNEMONIC_12_KADENA_PUBLIC_KEY_INDEX_1,
  MNEMONIC_12_KADENA_PUBLIC_KEY_INDEX_2,
  MNEMONIC_12_SEED_HEX,
  MNEMONIC_24_KADENA_PUBLIC_KEY_INDEX_0,
  MNEMONIC_24_KADENA_PUBLIC_KEY_INDEX_1,
  MNEMONIC_24_KADENA_PUBLIC_KEY_INDEX_2,
  MNEMONIC_24_SEED_HEX,
  NON_WORDLIST_MNEMONIC,
  VALID_MNEMONIC_12,
  VALID_MNEMONIC_24,
} from './fixtures';

describe('HD Wallet', () => {
  test('derives the 12 word BIP-39 seed for a valid mnemonic with zero-config defaults', async (): Promise<void> => {
    const fromMnemonic: HDWallet =
      await HDWallet.fromMnemonic(VALID_MNEMONIC_12);

    let account: IAccount = fromMnemonic.getAccount(0, CoinType.Kadena);
    expect(account.publicKey).toBe(MNEMONIC_12_KADENA_PUBLIC_KEY_INDEX_0);
    expect(account.address).toBe(`k:${MNEMONIC_12_KADENA_PUBLIC_KEY_INDEX_0}`);
    expect(account.index).toBe(0);

    account = fromMnemonic.getAccount(1, CoinType.Kadena);
    expect(account.publicKey).toBe(MNEMONIC_12_KADENA_PUBLIC_KEY_INDEX_1);
    expect(account.address).toBe(`k:${MNEMONIC_12_KADENA_PUBLIC_KEY_INDEX_1}`);
    expect(account.index).toBe(1);

    account = fromMnemonic.getAccount(2, CoinType.Kadena);
    expect(account.publicKey).toBe(MNEMONIC_12_KADENA_PUBLIC_KEY_INDEX_2);
    expect(account.address).toBe(`k:${MNEMONIC_12_KADENA_PUBLIC_KEY_INDEX_2}`);
    expect(account.index).toBe(2);
  });

  test('derives the 24 word BIP-39 seed for a valid mnemonic', async (): Promise<void> => {
    const fromMnemonic: HDWallet =
      await HDWallet.fromMnemonic(VALID_MNEMONIC_24);

    let account: IAccount = fromMnemonic.getAccount(0, CoinType.Kadena);
    expect(account.publicKey).toBe(MNEMONIC_24_KADENA_PUBLIC_KEY_INDEX_0);
    expect(account.address).toBe(`k:${MNEMONIC_24_KADENA_PUBLIC_KEY_INDEX_0}`);
    expect(account.index).toBe(0);

    account = fromMnemonic.getAccount(1, CoinType.Kadena);
    expect(account.publicKey).toBe(MNEMONIC_24_KADENA_PUBLIC_KEY_INDEX_1);
    expect(account.address).toBe(`k:${MNEMONIC_24_KADENA_PUBLIC_KEY_INDEX_1}`);
    expect(account.index).toBe(1);

    account = fromMnemonic.getAccount(2, CoinType.Kadena);
    expect(account.publicKey).toBe(MNEMONIC_24_KADENA_PUBLIC_KEY_INDEX_2);
    expect(account.address).toBe(`k:${MNEMONIC_24_KADENA_PUBLIC_KEY_INDEX_2}`);
    expect(account.index).toBe(2);
  });

  test('derives different seeds for the 12- and 24-word mnemonics', async (): Promise<void> => {
    const twelve: HDWallet = await HDWallet.fromMnemonic(VALID_MNEMONIC_12);
    const twentyFour: HDWallet = await HDWallet.fromMnemonic(VALID_MNEMONIC_24);

    expect(twelve.getAccount(0, CoinType.Kadena).publicKey).not.toBe(
      twentyFour.getAccount(0, CoinType.Kadena).publicKey,
    );
  });

  test('derive account from 12 word mnemonic and raw seed', async (): Promise<void> => {
    const fromMnemonic: HDWallet =
      await HDWallet.fromMnemonic(VALID_MNEMONIC_12);

    const fromSeed: HDWallet = HDWallet.fromSeed(
      hexToBin(MNEMONIC_12_SEED_HEX),
    );

    expect(fromMnemonic.getAccount(0, CoinType.Kadena).publicKey).toBe(
      fromSeed.getAccount(0, CoinType.Kadena).publicKey,
    );
    expect(fromMnemonic.getAccount(0, CoinType.Kadena).address).toBe(
      fromSeed.getAccount(0, CoinType.Kadena).address,
    );
  });

  test('derive account from 24 word mnemonic and raw seed', async (): Promise<void> => {
    const fromMnemonic: HDWallet =
      await HDWallet.fromMnemonic(VALID_MNEMONIC_24);

    const fromSeed: HDWallet = HDWallet.fromSeed(
      hexToBin(MNEMONIC_24_SEED_HEX),
    );

    expect(fromMnemonic.getAccount(0, CoinType.Kadena).publicKey).toBe(
      fromSeed.getAccount(0, CoinType.Kadena).publicKey,
    );
    expect(fromMnemonic.getAccount(0, CoinType.Kadena).address).toBe(
      fromSeed.getAccount(0, CoinType.Kadena).address,
    );
  });

  test('applies the optional passphrase as string or options object', async (): Promise<void> => {
    const withStringPassphrase: HDWallet = await HDWallet.fromMnemonic(
      VALID_MNEMONIC_12,
      'kadena',
    );
    const withOptionsPassphrase: HDWallet = await HDWallet.fromMnemonic(
      VALID_MNEMONIC_12,
      { password: 'kadena' },
    );
    const withOptionsBoth: HDWallet = await HDWallet.fromMnemonic(
      VALID_MNEMONIC_12,
      { password: 'kadena', schemes: [new KadenaSlip10Scheme()] },
    );

    const baseWallet: HDWallet = HDWallet.fromSeed(
      hexToBin(MNEMONIC_12_SEED_HEX),
    );

    const expected: HDWallet = HDWallet.fromSeed(
      hexToBin(ENCRYPTED_MNEMONIC_12_SEED_HEX),
    );

    expect(withStringPassphrase.getAccount(0, CoinType.Kadena).publicKey).toBe(
      expected.getAccount(0, CoinType.Kadena).publicKey,
    );
    expect(withOptionsPassphrase.getAccount(0, CoinType.Kadena).publicKey).toBe(
      expected.getAccount(0, CoinType.Kadena).publicKey,
    );
    expect(withOptionsBoth.getAccount(0, CoinType.Kadena).publicKey).toBe(
      expected.getAccount(0, CoinType.Kadena).publicKey,
    );
    expect(
      withStringPassphrase.getAccount(0, CoinType.Kadena).publicKey,
    ).not.toBe(baseWallet.getAccount(0, CoinType.Kadena).publicKey);
  });

  test('supports custom schemes only via options object without password', async (): Promise<void> => {
    const wallet: HDWallet = await HDWallet.fromMnemonic(VALID_MNEMONIC_12, {
      schemes: [new KadenaSlip10Scheme()],
    });
    expect(wallet.getRegisteredSchemes()).toHaveLength(1);
    expect(wallet.getScheme('kadena-slip10')).toBeInstanceOf(
      KadenaSlip10Scheme,
    );
  });

  test('supports options object in fromSeed', (): void => {
    const seed: Uint8Array = hexToBin(MNEMONIC_12_SEED_HEX);
    const wallet: HDWallet = HDWallet.fromSeed(seed, {
      schemes: [new KadenaSlip10Scheme()],
    });
    expect(wallet.getRegisteredSchemes()).toHaveLength(1);
  });

  test('derives the published BIP-39 seed for a 24-word mnemonic with a passphrase', async (): Promise<void> => {
    const wallet: HDWallet = await HDWallet.fromMnemonic(
      VALID_MNEMONIC_24,
      'kadena',
    );
    const expected: HDWallet = HDWallet.fromSeed(
      hexToBin(ENCRYPTED_MNEMONIC_24_SEED_HEX),
    );

    expect(wallet.getAccount(0, CoinType.Kadena).publicKey).toBe(
      expected.getAccount(0, CoinType.Kadena).publicKey,
    );
  });

  test('rejects a mnemonic with an invalid checksum', async (): Promise<void> => {
    await expect(
      HDWallet.fromMnemonic(INVALID_CHECKSUM_MNEMONIC),
    ).rejects.toThrow('Invalid mnemonic.');
  });

  test('rejects a mnemonic containing a word outside the wordlist', async (): Promise<void> => {
    await expect(HDWallet.fromMnemonic(NON_WORDLIST_MNEMONIC)).rejects.toThrow(
      'Invalid mnemonic.',
    );
  });

  test('rejects an empty mnemonic', async (): Promise<void> => {
    await expect(HDWallet.fromMnemonic('')).rejects.toThrow(
      'Invalid mnemonic.',
    );
  });

  test('rejects duplicate schemes registered with the same scheme ID', async (): Promise<void> => {
    await expect(
      HDWallet.fromMnemonic(VALID_MNEMONIC_12, [
        new KadenaSlip10Scheme(),
        new KadenaSlip10Scheme(),
      ]),
    ).rejects.toThrow(
      'Duplicate scheme registration for scheme ID "kadena-slip10".',
    );
  });

  test('zeroes the seed bytes in place', (): void => {
    const seed: Uint8Array = hexToBin(MNEMONIC_12_SEED_HEX);
    const wallet: HDWallet = HDWallet.fromSeed(seed);

    wallet.destroy();

    expect(seed.every((byte: number): boolean => byte === 0)).toBe(true);
  });

  test('throws once the wallet has been destroyed', (): void => {
    const seed: Uint8Array = hexToBin(MNEMONIC_12_SEED_HEX);
    const wallet: HDWallet = HDWallet.fromSeed(seed);
    wallet.destroy();

    expect((): IAccount => wallet.getAccount(0, CoinType.Kadena)).toThrow(
      'HD-Wallet already destroyed.',
    );
  });

  test('throws for an unregistered coinType and lists the registered ones', (): void => {
    const seed: Uint8Array = hexToBin(MNEMONIC_12_SEED_HEX);
    const wallet: HDWallet = HDWallet.fromSeed(seed);
    expect((): IAccount => wallet.getAccount(0, 9999 as CoinType)).toThrow(
      `No Scheme registered for SLIP-44 coinType 9999. ` +
        `Registered coinTypes: ${CoinType.Kadena}`,
    );
  });

  test('throws for an unregistered scheme identifier and lists the registered ones', (): void => {
    const seed: Uint8Array = hexToBin(MNEMONIC_12_SEED_HEX);
    const wallet: HDWallet = HDWallet.fromSeed(seed);
    expect(() =>
      wallet.getAccount(0, 'unknown-scheme' as unknown as CoinType),
    ).toThrow(
      'No Scheme registered for identifier "unknown-scheme". ' +
        'Registered schemes: kadena-slip10, kadena-chainweaver',
    );
  });

  test.each(KADENA_ACCOUNT_VECTORS_12)(
    'derives the expected keypair for index $index (12 words)',
    ({ index, publicKey, secretKey }): void => {
      const seed: Uint8Array = hexToBin(MNEMONIC_12_SEED_HEX);
      const wallet: HDWallet = HDWallet.fromSeed(seed, [
        new KadenaSlip10Scheme(),
      ]);

      expect(wallet.deriveKeyPair(index, CoinType.Kadena)).toEqual({
        publicKey,
        secretKey,
      });
    },
  );

  test.each(KADENA_ACCOUNT_VECTORS_24)(
    'derives the expected keypair for index $index (24 words)',
    ({ index, publicKey, secretKey }): void => {
      const seed: Uint8Array = hexToBin(MNEMONIC_24_SEED_HEX);
      const wallet: HDWallet = HDWallet.fromSeed(seed, [
        new KadenaSlip10Scheme(),
      ]);

      expect(wallet.deriveKeyPair(index, CoinType.Kadena)).toEqual({
        publicKey,
        secretKey,
      });
    },
  );

  test('signs and verifies payload using registered scheme', (): void => {
    const seed: Uint8Array = hexToBin(MNEMONIC_12_SEED_HEX);
    const wallet: HDWallet = HDWallet.fromSeed(seed, [
      new KadenaSlip10Scheme(),
    ]);

    const payload = new TextEncoder().encode('test payload');
    const signature = wallet.sign(payload, 0, CoinType.Kadena);
    const keyPair = wallet.deriveKeyPair(0, CoinType.Kadena);
    const pubKeyBin = hexToBin(keyPair.publicKey);

    const isValid: boolean = wallet.verify(
      CoinType.Kadena,
      payload,
      signature,
      pubKeyBin,
    );
    expect(isValid).toBe(true);
  });

  test('signs Pact command with options and positional args', (): void => {
    const seed: Uint8Array = hexToBin(MNEMONIC_12_SEED_HEX);
    const wallet: HDWallet = HDWallet.fromSeed(seed);

    const command = '{"exec":{"code":"(+ 1 2)"}}';
    const signedDefault = wallet.signCommand(command);
    expect(signedDefault.pubKey).toBe(MNEMONIC_12_KADENA_PUBLIC_KEY_INDEX_0);
    expect(signedDefault.sig).toMatch(/^[0-9a-f]{128}$/);

    const signedWithOptions = wallet.signCommand(command, { index: 1 });
    expect(signedWithOptions.pubKey).not.toBe(signedDefault.pubKey);

    const signedPositional = wallet.signCommand(command, 1, CoinType.Kadena);
    expect(signedPositional.pubKey).toBe(signedWithOptions.pubKey);
    expect(signedPositional.sig).toBe(signedWithOptions.sig);
  });

  test('supports resolveScheme and options objects across getAccount, deriveKeyPair, and sign', (): void => {
    const seed: Uint8Array = hexToBin(MNEMONIC_12_SEED_HEX);
    const wallet: HDWallet = HDWallet.fromSeed(seed);

    expect(wallet.resolveScheme('kadena-slip10')).toBe(
      wallet.getScheme('kadena-slip10'),
    );

    const accDefault: IAccount = wallet.getAccount();
    expect(accDefault.publicKey).toBe(
      wallet.getAccount(0, CoinType.Kadena).publicKey,
    );

    const accEmptyOptions: IAccount = wallet.getAccount({});
    expect(accEmptyOptions.publicKey).toBe(accDefault.publicKey);

    const accCoinTypeOptions: IAccount = wallet.getAccount({
      coinType: CoinType.Kadena,
    });
    expect(accCoinTypeOptions.publicKey).toBe(accDefault.publicKey);

    const accSchemeOptions: IAccount = wallet.getAccount({
      scheme: 'kadena-slip10',
      index: 1,
    });
    expect(accSchemeOptions.publicKey).toBe(
      wallet.getAccount(1, 'kadena-slip10').publicKey,
    );

    const keyPairDefault = wallet.deriveKeyPair({});
    expect(keyPairDefault.publicKey).toBe(accDefault.publicKey);

    const keyPairCoinType = wallet.deriveKeyPair({
      coinType: CoinType.Kadena,
      index: 0,
    });
    expect(keyPairCoinType.publicKey).toBe(accDefault.publicKey);

    const keyPairPathParams = wallet.deriveKeyPair({
      pathParams: { index: 0 },
    });
    expect(keyPairPathParams.publicKey).toBe(accDefault.publicKey);

    const payload = new TextEncoder().encode('test payload options');
    const sigDefault = wallet.sign(payload, {});
    expect(sigDefault).toHaveLength(64);

    const sigCoinType = wallet.sign(payload, {
      coinType: CoinType.Kadena,
      index: 0,
    });
    expect(sigCoinType).toEqual(sigDefault);

    const sigScheme = wallet.sign(payload, {
      scheme: 'kadena-slip10',
      index: 0,
    });
    expect(sigScheme).toEqual(sigDefault);
  });
});

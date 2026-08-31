import type {
  EncryptedKeystore,
  IAccount,
  IScheme,
} from '@dn-labs/kadena-types/wallet';
import { hexToBin } from '@dn-labs/kadena-utils/crypto';
import {
  DEFAULT_ITERATIONS,
  encryptKeystore,
} from '@dn-labs/kadena-utils/keystore';
import { describe, expect, test } from 'vitest';
import { HDWallet } from '../HdWallet';
import { KadenaSlip10Scheme } from '../schemes';
import {
  MNEMONIC_12_KADENA_PUBLIC_KEY_INDEX_0,
  MNEMONIC_12_SEED_HEX,
  VALID_MNEMONIC_12,
} from './fixtures';

describe('HD-wallet Keystore Integration', (): void => {
  const seed: Uint8Array = hexToBin(MNEMONIC_12_SEED_HEX);
  const password = 'super-secret-password-123';

  test('HD-wallet exportKeystore and fromKeystore integration', async (): Promise<void> => {
    const wallet: HDWallet = await HDWallet.fromMnemonic(VALID_MNEMONIC_12);
    const keystore: EncryptedKeystore = await wallet.exportKeystore(password, {
      iterations: 10_000,
    });

    const restoredWallet: HDWallet = await HDWallet.fromKeystore(
      keystore,
      password,
    );

    const originalAccount: IAccount = wallet.getAccount(0);
    const restoredAccount: IAccount = restoredWallet.getAccount(0);

    expect(restoredAccount.publicKey).toBe(originalAccount.publicKey);
    expect(restoredAccount.address).toBe(originalAccount.address);
    expect(restoredAccount.publicKey).toBe(
      MNEMONIC_12_KADENA_PUBLIC_KEY_INDEX_0,
    );
  });

  test('HD-wallet fromKeystore restores from mnemonic keystore', async (): Promise<void> => {
    const keystore: EncryptedKeystore = await encryptKeystore(
      VALID_MNEMONIC_12,
      password,
      {
        iterations: 10_000,
      },
    );

    const restoredWallet: HDWallet = await HDWallet.fromKeystore(
      keystore,
      password,
    );

    expect(restoredWallet.getAccount(0).publicKey).toBe(
      MNEMONIC_12_KADENA_PUBLIC_KEY_INDEX_0,
    );
  });

  test('HD-wallet exportKeystore and fromKeystore from seed-only wallet', async (): Promise<void> => {
    const wallet: HDWallet = HDWallet.fromSeed(seed);
    const keystore: EncryptedKeystore = await wallet.exportKeystore(password, {
      iterations: 10_000,
    });

    const restoredWallet: HDWallet = await HDWallet.fromKeystore(
      keystore,
      password,
    );
    expect(restoredWallet.getAccount(0).publicKey).toBe(
      wallet.getAccount(0).publicKey,
    );
  });

  test('HD-wallet exportKeystore with default iterations', async (): Promise<void> => {
    const wallet: HDWallet = HDWallet.fromSeed(seed);
    const keystore: EncryptedKeystore = await wallet.exportKeystore(password);
    expect(keystore.kdfparams.iterations).toBe(DEFAULT_ITERATIONS);

    const restoredWallet: HDWallet = await HDWallet.fromKeystore(
      keystore,
      password,
    );
    expect(restoredWallet.getAccount(0).publicKey).toBe(
      wallet.getAccount(0).publicKey,
    );
  });

  test('HD-wallet exportKeystore throws when wallet is destroyed', async (): Promise<void> => {
    const wallet: HDWallet = HDWallet.fromSeed(new Uint8Array(seed));
    wallet.destroy();

    await expect(wallet.exportKeystore(password)).rejects.toThrow(
      'HD-Wallet already destroyed.',
    );
  });

  test('HD-wallet fromKeystore fails with wrong password', async (): Promise<void> => {
    const wallet: HDWallet = HDWallet.fromSeed(seed);
    const keystore: EncryptedKeystore = await wallet.exportKeystore(password, {
      iterations: 10_000,
    });

    await expect(
      HDWallet.fromKeystore(keystore, 'incorrect-password'),
    ).rejects.toThrow('Invalid password or corrupted keystore.');
  });

  test('HD-wallet fromKeystore accepts custom schemes', async (): Promise<void> => {
    const customSchemes: IScheme[] = [new KadenaSlip10Scheme()];
    const keystore: EncryptedKeystore = await encryptKeystore(
      VALID_MNEMONIC_12,
      password,
      {
        iterations: 10_000,
      },
    );

    const restoredWallet: HDWallet = await HDWallet.fromKeystore(
      keystore,
      password,
      customSchemes,
    );

    const account: IAccount = restoredWallet.getAccount(0);
    expect(account.publicKey).toBe(MNEMONIC_12_KADENA_PUBLIC_KEY_INDEX_0);
  });
});

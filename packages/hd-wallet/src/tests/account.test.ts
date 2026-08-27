import { CoinType, IAccount } from '@dn-labs/kadena-types/wallet';
import { describe, expect, test } from 'vitest';
import { Account } from '../Account';
import { HDWallet } from '../HdWallet';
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
    expect(account.address).toBe(`k:${MNEMONIC_12_KADENA_PUBLIC_KEY_INDEX_0}`);
    expect(account.index).toBe(0);
    expect(account.scheme).toBe('kadena-slip10');
    expect(account.coinType).toBe(CoinType.Kadena);

    const keyPair = (account as Account).getKeyPair();
    expect(keyPair.publicKey).toBe(MNEMONIC_12_KADENA_PUBLIC_KEY_INDEX_0);
    expect(keyPair.secretKey).toHaveLength(64);
  });

  test('signs and verifies payload directly on account instance', async (): Promise<void> => {
    const wallet: HDWallet = await HDWallet.fromMnemonic(VALID_MNEMONIC_12);
    const account: IAccount = wallet.getAccount(2);

    const payload: Uint8Array = new TextEncoder().encode(
      'hello kadena account',
    );
    const signature: Uint8Array = account.sign(payload);

    expect(signature).toHaveLength(64);
    expect(account.verify(payload, signature)).toBeTruthy();
    expect(
      account.verify(new TextEncoder().encode('other payload'), signature),
    ).toBeFalsy();
  });
});

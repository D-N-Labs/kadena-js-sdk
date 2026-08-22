import { CoinType, IAccount, IKeyPair } from '@dn-labs/kadena-types/wallet';
import { hexToBin } from '@dn-labs/kadena-utils/crypto';
import { describe, expect, test } from 'vitest';
import { HDWallet } from '../HdWallet';
import { KadenaChainweaverScheme, KadenaSlip10Scheme } from '../schemes';
import { MNEMONIC_12_SEED_HEX, VALID_MNEMONIC_12 } from './fixtures';

describe('HDWallet Multi-Scheme Support', () => {
  const seed: Uint8Array = hexToBin(MNEMONIC_12_SEED_HEX);

  test('registers multiple Kadena schemes simultaneously without conflict', async (): Promise<void> => {
    const wallet: HDWallet = await HDWallet.fromMnemonic(VALID_MNEMONIC_12, [
      new KadenaSlip10Scheme(),
      new KadenaChainweaverScheme(),
    ]);

    expect(wallet.getRegisteredSchemes()).toHaveLength(2);
    expect(wallet.getScheme('kadena-slip10')).toBeInstanceOf(
      KadenaSlip10Scheme,
    );
    expect(wallet.resolveScheme('kadena-slip10')).toBe(
      wallet.getScheme('kadena-slip10'),
    );
    expect(wallet.getScheme('kadena-chainweaver')).toBeInstanceOf(
      KadenaChainweaverScheme,
    );
  });

  test('derives distinct accounts for different schemes from same seed', (): void => {
    const wallet: HDWallet = HDWallet.fromSeed(seed, [
      new KadenaSlip10Scheme(),
      new KadenaChainweaverScheme(),
    ]);

    const slip10Account: IAccount = wallet.getAccount(0, 'kadena-slip10');
    const cwAccount: IAccount = wallet.getAccount(0, 'kadena-chainweaver');

    // Default coinType lookup resolves to first registered scheme (slip10)
    const defaultAccount: IAccount = wallet.getAccount(0, CoinType.Kadena);
    expect(defaultAccount.publicKey).toBe(slip10Account.publicKey);
    expect(defaultAccount.address).toBe(slip10Account.address);

    expect(slip10Account.publicKey).not.toBe(cwAccount.publicKey);
  });

  test('supports options object for getAccount, deriveKeyPair, and sign', (): void => {
    const wallet: HDWallet = HDWallet.fromSeed(seed, [
      new KadenaSlip10Scheme(),
      new KadenaChainweaverScheme(),
    ]);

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

    const keyPairDefault: IKeyPair = wallet.deriveKeyPair({});
    expect(keyPairDefault.publicKey).toBe(accDefault.publicKey);

    const keyPairCoinType: IKeyPair = wallet.deriveKeyPair({
      coinType: CoinType.Kadena,
      index: 0,
    });
    expect(keyPairCoinType.publicKey).toBe(accDefault.publicKey);

    const payload: Uint8Array = new TextEncoder().encode(
      'multi-scheme test payload',
    );
    const sigDefault: Uint8Array = wallet.sign(payload, {});
    expect(sigDefault).toHaveLength(64);

    const sigCoinType: Uint8Array = wallet.sign(payload, {
      coinType: CoinType.Kadena,
      index: 0,
    });
    expect(sigCoinType).toEqual(sigDefault);
  });
});

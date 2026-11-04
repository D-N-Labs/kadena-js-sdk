import type { HexString } from '@dn-labs/kadena-types/encoding';
import { binToHex, hash, hashBin } from '@dn-labs/kadena-utils/crypto';
import { expect } from '@playwright/test';
import type { LedgerWallet } from '../../LedgerWallet';
import type { BuildTransactionResult } from '../../types';
import { test } from './fixtures';

const RECIPIENT: string =
  'ba516f4d1e08920153833777f98e7276949baf2f5eead8ee64a0f8bf3c880860';

const REJECTED: RegExp = /reject|denied|refused|6985|6986/i;

function expectVerifiedPactCommand(
  wallet: LedgerWallet,
  result: BuildTransactionResult,
): void {
  expect(result.pubkey).toHaveLength(64);
  expect(result.signature).toHaveLength(128);
  expect(result.pactPayload.sigs[0]?.sig).toBe(result.signature);
  expect(hash(result.pactPayload.cmd)).toBe(result.pactPayload.hash);
  expect(
    wallet.verify(result.pactPayload.hash, result.signature, result.pubkey),
  ).toBe(true);
}

/** A raw Pact transfer command larger than one APDU chunk (255 bytes). */
function buildRawTransferCommand(sender: HexString, recipient: string): string {
  return (
    `{"networkId":"mainnet01","payload":{"exec":{"data":{},"code":"(coin.transfer \\"k:${sender}\\" \\"k:${recipient}\\" 2.5)"}},` +
    `"signers":[{"pubKey":"${sender}","clist":[{"args":["k:${sender}","k:${recipient}",2.5],"name":"coin.TRANSFER"},{"args":[],"name":"coin.GAS"}]}],` +
    `"meta":{"creationTime":1700000000,"ttl":600,"gasLimit":2300,"chainId":"0","gasPrice":1.0e-6,"sender":"k:${sender}"},` +
    `"nonce":"speculos-e2e-multi-chunk"}`
  );
}

test.describe('on-device review', () => {
  test('verify address', async ({ device, wallet }) => {
    const { value, steps } = await device.approve(
      () => wallet.verifyAddress({ index: 0 }),
      {
        name: 'verify-address',
      },
    );

    expect(value.publicKey).toHaveLength(64);
    expect(value.address).toBe(`k:${value.publicKey}`);
    expect(steps.length).toBeGreaterThan(1);
  });

  test('sign transfer', async ({ device, wallet, speculosApp }) => {
    test.skip(speculosApp.legacy, 'structured transfers need app v2');

    const { value: result, steps } = await device.approve(
      () =>
        wallet.signTransfer({
          recipient: RECIPIENT,
          amount: '1.5',
          chainId: 0,
          network: 'mainnet01',
        }),
      {
        name: 'sign-transfer',
      },
    );

    expect(result.pactPayload.cmd).toContain('coin.transfer');
    expectVerifiedPactCommand(wallet, result);
    // The review must have shown the amount.
    const shown: string = steps.map((s) => s.text).join('|');
    expect(shown).toMatch(/1\.5/);
  });

  test('sign transfer-create', async ({ device, wallet, speculosApp }) => {
    test.skip(speculosApp.legacy, 'structured transfers need app v2');

    const { value: result } = await device.approve(
      () =>
        wallet.signTransferCreate({
          recipient: RECIPIENT,
          amount: 10,
          chainId: 1,
          network: 'testnet06',
        }),
      {
        name: 'sign-transfer-create',
      },
    );

    expect(result.pactPayload.cmd).toContain('coin.transfer-create');
    expect(result.pactPayload.cmd).toContain('10.0');
    expectVerifiedPactCommand(wallet, result);
  });

  test('sign cross-chain transfer', async ({ device, wallet, speculosApp }) => {
    test.skip(speculosApp.legacy, 'structured transfers need app v2');

    const { value: result } = await device.approve(
      () =>
        wallet.signTransferCrossChain({
          recipient: RECIPIENT,
          amount: '5.0',
          chainId: 0,
          targetChain: 1,
          network: 'mainnet01',
        }),
      {
        name: 'sign-transfer-crosschain',
      },
    );

    expect(result.pactPayload.cmd).toContain('coin.transfer-crosschain');
    expectVerifiedPactCommand(wallet, result);
  });

  test('sign a multi-chunk raw Pact command', async ({ device, wallet }) => {
    const publicKey: HexString = await wallet.getPublicKey({ index: 0 });
    const cmd: string = buildRawTransferCommand(publicKey, RECIPIENT);
    expect(new TextEncoder().encode(cmd).length).toBeGreaterThan(255);

    const { value: signature } = await device.approve(
      () => wallet.sign(cmd, { index: 0 }),
      {
        name: 'sign-raw-command',
      },
    );

    expect(signature).toHaveLength(64);
    expect(wallet.verify(cmd, signature, publicKey)).toBe(true);
    expect(wallet.verify(hash(cmd), signature, publicKey)).toBe(true);
    expect(
      wallet.verify(cmd.replace('2.5', '25.0'), signature, publicKey),
    ).toBe(false);
  });

  test('blind-sign a hash', async ({ device, wallet, speculos }) => {
    test.skip(
      !speculos.blindSigning,
      'blind signing is not enabled on the attached Speculos (set SPECULOS_BLIND_SIGNING=1 once it is)',
    );

    const digest: Uint8Array = hashBin('kadena-speculos-playwright');
    const publicKey: HexString = await wallet.getPublicKey({ index: 0 });

    const { value: signature } = await device.approve(
      () => wallet.sign(digest, { index: 0 }),
      {
        name: 'sign-hash',
      },
    );

    expect(signature).toHaveLength(64);
    expect(wallet.verify(digest, signature, publicKey)).toBe(true);
    expect(wallet.verify(binToHex(digest), signature, publicKey)).toBe(true);
    expect(
      wallet.verify(hashBin('tampered-digest'), signature, publicKey),
    ).toBe(false);
  });

  test('reject signing on device', async ({ device, wallet, speculosApp }) => {
    const publicKey: HexString = await wallet.getPublicKey({ index: 0 });

    // Legacy apps have no structured transfers: reject a raw command instead.
    const { error } = await device.reject(
      () =>
        speculosApp.legacy
          ? wallet.sign(buildRawTransferCommand(publicKey, RECIPIENT), {
              index: 0,
            })
          : wallet.signTransfer({
              recipient: RECIPIENT,
              amount: '1.0',
              chainId: 0,
              network: 'mainnet01',
            }),
      {
        name: 'reject-signing',
      },
    );

    expect(String(error)).toMatch(REJECTED);
  });
});

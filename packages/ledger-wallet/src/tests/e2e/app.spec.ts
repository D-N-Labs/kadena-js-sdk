import { expect } from '@playwright/test';
import { test } from './fixtures';

test.describe('app info and silent derivation', () => {
  test('reports the Kadena app name and version', async ({ wallet }) => {
    const version = await wallet.getVersion();

    expect(version.name.toLowerCase()).toContain('kadena');
    expect(version.version).toMatch(/^\d+\.\d+\.\d+$/);
  });

  test('derives public keys and accounts without a device prompt', async ({
    wallet,
  }) => {
    const account = await wallet.getAccount({ index: 0 });
    expect(account.type).toBe('hardware');
    expect(account.index).toBe(0);
    expect(account.publicKey).toHaveLength(64);
    expect(account.address).toBe(`k:${account.publicKey}`);

    const publicKey = await wallet.getPublicKey({ index: 1 });
    expect(publicKey).toHaveLength(64);
    expect(publicKey).not.toBe(account.publicKey);
  });
});

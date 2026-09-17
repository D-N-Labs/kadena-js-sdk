import type { IKeyPair } from '@dn-labs/kadena-types/signing';
import { expect, test } from 'vitest';
import { genKeyPair } from '../genKeyPair';

test('should generate a random ED25519 keypair with 64-char hex strings', (): void => {
  const keyPair: IKeyPair = genKeyPair();

  expect(keyPair.publicKey).toBeDefined();
  expect(keyPair.secretKey).toBeDefined();
  expect(keyPair.publicKey.length).toBe(64);
  expect(keyPair.secretKey.length).toBe(64);
});

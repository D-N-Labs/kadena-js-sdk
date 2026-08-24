import { IKeyPair } from '@dn-labs/kadena-types/wallet';
import { expect, test } from 'vitest';
import { toTweetNaclSecretKey } from '../toNaclSecretKey';

test('should convert keypair to TweetNaCl Uint8Array (64 bytes: secretKey + publicKey)', (): void => {
  const keyPair = {
    publicKey:
      'ba54b224d1924dd98403f5c751abdd10de6cd81b0121800bf7bdbdcfaec7388d',
    secretKey:
      '8693e641ae2bbe9ea802c736f42027b03f86afe63cae315e7169c9c496c17332',
  } as IKeyPair;

  const result: Uint8Array = toTweetNaclSecretKey(keyPair);

  expect(result).toBeInstanceOf(Uint8Array);
  expect(result.length).toBe(64);
});

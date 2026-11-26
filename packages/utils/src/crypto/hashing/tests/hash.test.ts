import type { Base64Url } from '@dn-labs/kadena-types/encoding';
import { expect, test } from 'vitest';
import { pactTestCommand } from '../../tests/mockdata/Pact';
import { hash } from '../hash';

test('should perform blake2b256 hashing on a string and output hash encoded as unescaped base64url', (): void => {
  const str: string = JSON.stringify(pactTestCommand);

  const actualHash: Base64Url = hash(str);

  expect(actualHash).toEqual('uolsidh4DWN-D44FoElnosL8e5-cGCGn_0l2Nct5mq8');
});

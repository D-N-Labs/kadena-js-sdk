import type { Base64Url } from '@dn-labs/kadena-types/encoding';
import { expect, test } from 'vitest';
import { base64UrlDecodeArr } from '../base64url';

test('takes in base64url string and outputs Uint8Array', (): void => {
  const input = 'zaqnRQ0RYzxTccjtYoBvQsDo5K9mxr4TEF-HIYTi5Jo' as Base64Url;

  const actual: Uint8Array = base64UrlDecodeArr(input);
  const expected = new Uint8Array([
    205, 170, 167, 69, 13, 17, 99, 60, 83, 113, 200, 237, 98, 128, 111, 66, 192,
    232, 228, 175, 102, 198, 190, 19, 16, 95, 135, 33, 132, 226, 228, 154,
  ]);

  expect(expected).toEqual(actual);
});

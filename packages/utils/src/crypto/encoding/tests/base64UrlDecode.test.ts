import type { Base64Url } from '@dn-labs/kadena-types/encoding';
import { assert, describe, expect, it } from 'vitest';
import { base64UrlDecode, base64UrlEncode } from '../base64url';
import { uint8ArrayToStr } from '../binary';

describe('base64Decode', () => {
  it('takes in a Base 64 URL encoded string and outputs a decoded string', (): void => {
    const input = 'zaqnRQ0RYzxTccjtYoBvQsDo5K9mxr4TEF-HIYTi5Jo' as Base64Url;

    const actual: string = base64UrlDecode(input);
    const expected: string = uint8ArrayToStr(
      new Uint8Array([
        205, 170, 167, 69, 13, 17, 99, 60, 83, 113, 200, 237, 98, 128, 111, 66,
        192, 232, 228, 175, 102, 198, 190, 19, 16, 95, 135, 33, 132, 226, 228,
        154,
      ]),
    );

    expect(expected).toEqual(actual);
  });

  it('throws InvalidCharacterError when passing invalid input', (): void => {
    const input = 'zaqnRQ0RYzxTccjtYoBvQsDo5K9mxr4TEF-HIYTi5Joaa' as Base64Url;
    assert.throws((): string => base64UrlDecode(input));

    const invalidChars = '%%%%' as Base64Url;
    assert.throws((): string => base64UrlDecode(invalidChars));
  });
});

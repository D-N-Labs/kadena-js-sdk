import type { Base64Url } from '@dn-labs/kadena-types/encoding';
import { assert, describe, expect, it } from 'vitest';
import { base64UrlEncode } from '../base64url';
import { uint8ArrayToStr } from '../binary';

describe('base64UrlEncode', (): void => {
  it('takes in a string and outputs a Base 64 URL encoded string', (): void => {
    const str: string = uint8ArrayToStr(
      new Uint8Array([
        205, 170, 167, 69, 13, 17, 99, 60, 83, 113, 200, 237, 98, 128, 111, 66,
        192, 232, 228, 175, 102, 198, 190, 19, 16, 95, 135, 33, 132, 226, 228,
        154,
      ]),
    );

    const actual: Base64Url = base64UrlEncode(str);
    const expected = 'zaqnRQ0RYzxTccjtYoBvQsDo5K9mxr4TEF-HIYTi5Jo';

    expect(expected).toEqual(actual);
  });

  it('throws InvalidCharacterError', (): void => {
    const str = 'this is a special string 🧠';

    assert.throws((): Base64Url => base64UrlEncode(str));
    try {
      base64UrlEncode(str);
    } catch (error) {
      expect((error as Error).name).toBe('InvalidCharacterError');
    }
  });
});

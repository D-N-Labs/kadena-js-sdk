import type { Base64Url } from '@dn-labs/kadena-types/encoding';
import { assert, describe, expect, it } from 'vitest';
import { base64UrlDecode, base64UrlEncode } from '../base64url';

describe('base64UrlDecode', () => {
  it('takes in a Base 64 URL encoded string and outputs a decoded UTF-8 string', (): void => {
    const original = 'Hello, Kadena JS SDK!';
    const encoded: Base64Url = base64UrlEncode(original);
    const decoded: string = base64UrlDecode(encoded);

    expect(decoded).toEqual(original);
  });

  it('throws when passing invalid input', (): void => {
    const invalidChars = '%%%%' as Base64Url;
    assert.throws((): string => base64UrlDecode(invalidChars));
  });
});

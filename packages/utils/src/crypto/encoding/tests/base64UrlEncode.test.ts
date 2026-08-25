import type { Base64Url } from '@dn-labs/kadena-types/encoding';
import { describe, expect, it } from 'vitest';
import { base64UrlDecode, base64UrlEncode } from '../base64url';

describe('base64UrlEncode', (): void => {
  it('takes in a string and outputs an unpadded Base 64 URL encoded string', (): void => {
    const str = 'Hello Kadena!';
    const actual: Base64Url = base64UrlEncode(str);
    expect(base64UrlDecode(actual)).toEqual(str);
  });

  it('supports UTF-8 characters including multi-byte Unicode', (): void => {
    const str = 'this is a special string 🧠';
    const encoded: Base64Url = base64UrlEncode(str);
    expect(base64UrlDecode(encoded)).toEqual(str);
  });
});

import type { Base64Url } from '@dn-labs/kadena-types/encoding';
import { base64urlnopad, utf8 } from '@scure/base';

/**
 * Encode a string as a Base64 URL-safe string without padding.
 */
export function base64UrlEncode(str: string): Base64Url {
  return base64urlnopad.encode(utf8.decode(str)) as Base64Url;
}

/**
 * Decode a Base64 URL-safe string to a UTF-8 string.
 */
export function base64UrlDecode(str: Base64Url): string {
  return utf8.encode(base64urlnopad.decode(str));
}

/**
 * Encode a Uint8Array as a Base64 URL-safe string without padding.
 */
export function base64UrlEncodeArr(input: Uint8Array): Base64Url {
  return base64urlnopad.encode(input) as Base64Url;
}

/**
 * Decode a Base64 URL-safe string to a Uint8Array.
 */
export function base64UrlDecodeArr(input: Base64Url): Uint8Array {
  return base64urlnopad.decode(input);
}

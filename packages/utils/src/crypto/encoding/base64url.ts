import type { Base64Url } from '@dn-labs/kadena-types/encoding';
import { strToUint8Array, uint8ArrayToStr } from './binary';
import { InvalidCharacterError } from './errors';

/**
 * Encode a binary string as a Base64 URL-safe string.
 */
export function base64UrlEncode(str: string): Base64Url {
  try {
    return btoa(str)
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '') as Base64Url;
  } catch {
    throw new InvalidCharacterError(
      "'btoa' failed: The string to be encoded contains characters outside of the Latin1 range.",
    );
  }
}

/**
 * Decode a Base64 URL-safe string to a binary string.
 */
export function base64UrlDecode(str: Base64Url): string {
  const base64: string = str.replace(/-/g, '+').replace(/_/g, '/');
  const stripped: string = base64.replace(/=+$/, '');
  if (stripped.length % 4 === 1) {
    throw new InvalidCharacterError(
      "'atob' failed: The string to be decoded is not correctly encoded.",
    );
  }

  try {
    return atob(base64);
  } catch {
    throw new InvalidCharacterError(
      "'atob' failed: The string to be decoded is not correctly encoded.",
    );
  }
}

/**
 * Encode a Uint8Array as a Base64 URL-safe string.
 */
export function base64UrlEncodeArr(input: Uint8Array): Base64Url {
  return base64UrlEncode(uint8ArrayToStr(input));
}

/**
 * Decode a Base64 URL-safe string to a Uint8Array.
 */
export function base64UrlDecodeArr(input: Base64Url): Uint8Array {
  return strToUint8Array(base64UrlDecode(input));
}

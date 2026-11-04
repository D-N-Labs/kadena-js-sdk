import type { HexString } from '@dn-labs/kadena-types/encoding';
import { hex } from '@scure/base';

/**
 * Convert a Uint8Array binary object to a hex string.
 */
export function binToHex(array: Uint8Array): HexString {
  return toHex(hex.encode(array));
}

/**
 * Convert a hex string to a Uint8Array binary object.
 */

export function hexToBin(
  hexString: string | HexString,
): Uint8Array<ArrayBuffer> {
  if (!isHex(hexString)) {
    throw new Error(`Invalid hex string: ${hexString}`);
  }
  return new Uint8Array(hex.decode(hexString));
}

/**
 * Check if a string is a valid hex string.
 */
export function isHex(str: string): str is HexString {
  return /^[0-9a-fA-F]*$/.test(str) && str.length % 2 === 0;
}

/**
 * Convert a string to a hex string.
 */
export function toHex(str: string): HexString {
  if (!isHex(str)) {
    throw new Error(`Invalid hex string: ${str}`);
  }
  return str;
}

/**
 * Concatenate two hex strings.
 */
export function concatHex(a: HexString, b: HexString): HexString {
  return (a + b) as HexString;
}

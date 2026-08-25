import type { HexString } from '@dn-labs/kadena-types/encoding';
import { hex } from '@scure/base';

/**
 * Convert a Uint8Array binary object to a hex string.
 */
export function binToHex(array: Uint8Array): HexString {
  return hex.encode(array) as HexString;
}

/**
 * Convert a hex string to a Uint8Array binary object.
 */
export function hexToBin(hexString: string): Uint8Array {
  return hex.decode(hexString);
}

export function isHex(str: string): str is HexString {
  return /^[0-9a-fA-F]*$/.test(str) && str.length % 2 === 0;
}

export function toHex(str: string): HexString {
  if (!isHex(str)) {
    throw new Error(`Invalid hex string: ${str}`);
  }
  return str;
}

export function concatHex(a: HexString, b: HexString): HexString {
  return (a + b) as HexString;
}

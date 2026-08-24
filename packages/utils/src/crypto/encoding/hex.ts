import type { HexString } from '@dn-labs/kadena-types/encoding';

/**
 * Convert a Uint8Array binary object to a hex string.
 */
export function binToHex(array: Uint8Array): HexString {
  return toHex(
    Array.from(array, (byte: number): string =>
      byte.toString(16).padStart(2, '0'),
    ).join(''),
  );
}

/**
 * Convert a hex string to a Uint8Array binary object.
 */
export function hexToBin(hexString: HexString): Uint8Array {
  const bytes = new Uint8Array(hexString.length / 2);
  for (let i: number = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hexString.substring(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

export function isHex(str: string): str is HexString {
  return /^[0-9a-fA-F]*$/.test(str) && str.length % 2 === 0;
}

export function toHex(str: string): HexString {
  if (!isHex(str)) {
    throw new Error(`Invalid hex string: ${str}`);
  }
  return str as HexString;
}

export function concatHex(a: HexString, b: HexString): HexString {
  return toHex(a + b);
}

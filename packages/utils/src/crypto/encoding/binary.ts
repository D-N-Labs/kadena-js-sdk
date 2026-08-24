/**
 * Convert a binary string (one byte per character) to a Uint8Array.
 */
export function strToUint8Array(str: string): Uint8Array {
  const arr = new Uint8Array(str.length);
  for (let i: number = 0; i < str.length; i++) {
    arr[i] = str.charCodeAt(i);
  }
  return arr;
}

/**
 * Convert a Uint8Array to a binary string (one byte per character).
 */
export function uint8ArrayToStr(array: Uint8Array): string {
  return String.fromCharCode(...array);
}

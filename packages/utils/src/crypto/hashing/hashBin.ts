import { blake2b } from '@noble/hashes/blake2.js';
import { utf8 } from '@scure/base';

/**
 * Takes in a string or Uint8Array and outputs blake2b256 hash binary as a Uint8Array.
 */
export function hashBin(input: string | Uint8Array): Uint8Array {
  const bytes = typeof input === 'string' ? utf8.decode(input) : input;
  return blake2b(bytes, { dkLen: 32 });
}

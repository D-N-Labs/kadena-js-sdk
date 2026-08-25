import type { HexString } from '@dn-labs/kadena-types/encoding';
import { ed25519 } from '@noble/curves/ed25519.js';
import { hexToBin } from '../encoding';

/**
 * Verifies the signature for the message and returns true if verification succeeded or false if it failed.
 */
export function verifySig(
  msg: Uint8Array,
  sig: Uint8Array | HexString | string,
  pubKey: Uint8Array | HexString | string,
): boolean {
  try {
    const sigBytes: Uint8Array = typeof sig === 'string' ? hexToBin(sig) : sig;
    const pubKeyBytes: Uint8Array =
      typeof pubKey === 'string' ? hexToBin(pubKey) : pubKey;
    return ed25519.verify(sigBytes, msg, pubKeyBytes);
  } catch {
    return false;
  }
}

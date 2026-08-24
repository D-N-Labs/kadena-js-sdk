import { sign } from 'tweetnacl';

/**
 * Verifies the signature for the message and returns true if verification succeeded or false if it failed.
 */
export function verifySig(
  msg: Uint8Array,
  sig: Uint8Array,
  pubKey: Uint8Array,
): boolean {
  return sign.detached.verify(msg, sig, pubKey);
}

import type { IKeyPair } from '@dn-labs/kadena-types/wallet';
import { ed25519 } from '@noble/curves/ed25519.js';
import { binToHex } from '../encoding';

/**
 * Generate an ED25519 keypair.
 */
export function genKeyPair(): IKeyPair {
  const { secretKey, publicKey } = ed25519.keygen();
  return {
    publicKey: binToHex(publicKey),
    secretKey: binToHex(secretKey),
  };
}

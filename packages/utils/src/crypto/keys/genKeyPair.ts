import {
  type IEd25519KeyPair,
  SignatureAlgorithm,
} from '@dn-labs/kadena-types/signing';
import { ed25519 } from '@noble/curves/ed25519.js';
import { binToHex } from '../encoding';

/**
 * Generate an ED25519 keypair.
 */
export function genKeyPair(): IEd25519KeyPair {
  const { secretKey, publicKey } = ed25519.keygen();
  return {
    algorithm: SignatureAlgorithm.Ed25519,
    publicKey: binToHex(publicKey),
    secretKey: binToHex(secretKey),
  };
}

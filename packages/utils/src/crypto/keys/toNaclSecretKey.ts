import type { IKeyPair } from '@dn-labs/kadena-types/wallet';
import { hexToBin } from '../encoding';

/**
 * Converts a keypair into a Uint8Array binary object, public key attached to a secret key.
 */
export function toTweetNaclSecretKey({
  secretKey,
  publicKey,
}: IKeyPair): Uint8Array {
  const secretBin: Uint8Array = hexToBin(secretKey);
  const publicBin: Uint8Array = hexToBin(publicKey);
  const combined = new Uint8Array(secretBin.length + publicBin.length);
  combined.set(secretBin, 0);
  combined.set(publicBin, secretBin.length);
  return combined;
}

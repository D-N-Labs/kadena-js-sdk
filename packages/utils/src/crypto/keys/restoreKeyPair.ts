import type { HexString } from '@dn-labs/kadena-types/encoding';
import type { IKeyPair } from '@dn-labs/kadena-types/wallet';
import { ed25519 } from '@noble/curves/ed25519.js';
import { binToHex, hexToBin, toHex } from '../encoding';

/**
 * Generate a deterministic ED25519 keypair from a given Kadena secretKey (seed).
 */
export function restoreKeyPairFromSecretKey(seed: HexString): IKeyPair {
  if (seed.length !== 64) {
    throw new Error('Seed for IKeyPair generation has bad size');
  }
  const seedBytes: Uint8Array = hexToBin(seed);
  const publicKeyBytes: Uint8Array = ed25519.getPublicKey(seedBytes);
  return {
    publicKey: binToHex(publicKeyBytes),
    secretKey: toHex(seed),
  };
}

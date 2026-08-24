import type { HexString } from '@dn-labs/kadena-types/encoding';
import type { IKeyPair } from '@dn-labs/kadena-types/wallet';
import type { SignKeyPair } from 'tweetnacl';
import { sign } from 'tweetnacl';
import { binToHex, hexToBin, toHex } from '../encoding';

/**
 * Generate a deterministic ED25519 keypair from a given Kadena secretKey (seed).
 */
export function restoreKeyPairFromSecretKey(seed: HexString): IKeyPair {
  if (seed.length !== 64) {
    throw new Error('Seed for IKeyPair generation has bad size');
  }
  const seedForNacl: Uint8Array = hexToBin(seed);
  const keyPair: SignKeyPair = sign.keyPair.fromSeed(seedForNacl);
  const publicKey: HexString = binToHex(keyPair.publicKey);
  const secretKey: HexString = toHex(binToHex(keyPair.secretKey).slice(0, 64));
  return {
    publicKey,
    secretKey,
  };
}

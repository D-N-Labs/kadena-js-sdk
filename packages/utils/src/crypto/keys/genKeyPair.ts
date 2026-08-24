import type { HexString } from '@dn-labs/kadena-types/encoding';
import type { IKeyPair } from '@dn-labs/kadena-types/wallet';
import type { SignKeyPair } from 'tweetnacl';
import nacl from 'tweetnacl';
import { binToHex, toHex } from '../encoding';

/**
 * Generate an ED25519 keypair.
 */
export function genKeyPair(): IKeyPair {
  const keyPair: SignKeyPair = nacl.sign.keyPair();
  const publicKey: HexString = binToHex(keyPair.publicKey);
  const secretKey: HexString = toHex(binToHex(keyPair.secretKey).slice(0, 64));
  return {
    publicKey,
    secretKey,
  };
}

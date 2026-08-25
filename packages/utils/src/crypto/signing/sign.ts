import type { Base64Url, HexString } from '@dn-labs/kadena-types/encoding';
import type { SignCommand } from '@dn-labs/kadena-types/signing';
import type { IKeyPair } from '@dn-labs/kadena-types/wallet';
import { ed25519 } from '@noble/curves/ed25519.js';
import {
  base64UrlDecodeArr,
  base64UrlEncodeArr,
  binToHex,
  hexToBin,
} from '../encoding';
import { hashBin } from '../hashing';

function signDigest(
  hshBin: Uint8Array,
  hash: Base64Url,
  { secretKey, publicKey }: IKeyPair,
): SignCommand {
  const binarySecretKey: Uint8Array = hexToBin(secretKey);
  const sigBin: Uint8Array = ed25519.sign(hshBin, binarySecretKey);
  const signature: HexString = binToHex(sigBin);
  return {
    hash,
    sig: signature,
    pubKey: publicKey,
  };
}

export function sign(msg: string, keys: IKeyPair): SignCommand {
  const hshBin: Uint8Array = hashBin(msg);
  const hash: Base64Url = base64UrlEncodeArr(hshBin);
  return signDigest(hshBin, hash, keys);
}

export function signHash(hash: Base64Url, keys: IKeyPair): SignCommand {
  const hshBin: Uint8Array = base64UrlDecodeArr(hash);
  return signDigest(hshBin, hash, keys);
}

import type { Base64Url, HexString } from '@dn-labs/kadena-types/encoding';
import type { SignCommand } from '@dn-labs/kadena-types/signing';
import type { IKeyPair } from '@dn-labs/kadena-types/wallet';
import { sign as tweetnaclSign } from 'tweetnacl';
import { base64UrlDecodeArr, base64UrlEncodeArr, binToHex } from '../encoding';
import { hashBin } from '../hashing';
import { toTweetNaclSecretKey } from '../keys';

function signDigest(
  hshBin: Uint8Array,
  hash: Base64Url,
  { secretKey, publicKey }: IKeyPair,
): SignCommand {
  const binarySecretKey: Uint8Array = toTweetNaclSecretKey({
    secretKey,
    publicKey,
  });
  const sigBin: Uint8Array = tweetnaclSign.detached(hshBin, binarySecretKey);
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

import type { Base64Url } from '@dn-labs/kadena-types/encoding';
import { base64UrlEncodeArr } from '../encoding';
import { hashBin } from './hashBin';

/**
 * Takes in string or Uint8Array, outputs blake2b256 hash encoded as unescaped base64url.
 */
export function hash(input: string | Uint8Array): Base64Url {
  return base64UrlEncodeArr(hashBin(input));
}

import type { HexString } from '../encoding';

export interface IKeyPair {
  publicKey: HexString;
  secretKey: HexString;
}

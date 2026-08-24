import type { HexString } from '../encoding';
import type { CoinType, SchemeId } from './scheme.type';

export interface IAccount {
  readonly publicKey: HexString;
  readonly address: string;
  readonly index: number;
  readonly scheme: SchemeId;
  readonly coinType: CoinType;
  sign(payload: Uint8Array): Uint8Array;
  verify(payload: Uint8Array, signature: Uint8Array): boolean;
}

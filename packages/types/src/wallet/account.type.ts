import type { HexString } from '../encoding';
import type { IKeyPair } from './keypair.type';
import type { IScheme } from './scheme.type';

export type SignerFn = (
  payload: Uint8Array | string,
) => Promise<Uint8Array> | Uint8Array;

export interface AccountOptions {
  publicKey: HexString;
  address: string;
  index: number;
  scheme: IScheme;
  keyPair?: IKeyPair;
  signer?: SignerFn;
}

export interface IAccount {
  readonly publicKey: HexString;
  readonly address: string;
  readonly index: number;
  readonly scheme: IScheme;
  readonly canSign: boolean;
  readonly hasPrivateKey: boolean;
  sign(payload: Uint8Array | string): Promise<Uint8Array>;
  verify(payload: Uint8Array | string, signature: Uint8Array): boolean;
  getKeyPair(): IKeyPair | undefined;
}

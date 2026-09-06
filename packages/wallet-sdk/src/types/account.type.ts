import type { HexString } from '@dn-labs/kadena-types/encoding';
import type { IKeyPair } from '@dn-labs/kadena-types/signing';
import type { IScheme } from './scheme.type';

export type SignerFn = (payload: Uint8Array | string) => Promise<Uint8Array>;

export type AccountType = 'hd' | 'hardware' | 'watch';

export interface ISignable {
  sign(payload: Uint8Array | string): Promise<Uint8Array>;
}

export interface IKeyExportable {
  getKeyPair(): IKeyPair;
}

export interface IAccountOptionsBase {
  readonly publicKey: HexString;
  readonly address: string;
  readonly index: number;
  readonly scheme: IScheme;
}

export interface IHdAccountOptions extends IAccountOptionsBase {
  readonly type: 'hd';
  readonly signer: SignerFn;
  readonly exportKeyPair: () => IKeyPair;
}

export interface IHardwareAccountOptions extends IAccountOptionsBase {
  readonly type: 'hardware';
  readonly signer: SignerFn;
}

export interface IWatchAccountOptions extends IAccountOptionsBase {
  readonly type: 'watch';
}

export type AccountOptions =
  IHdAccountOptions | IHardwareAccountOptions | IWatchAccountOptions;

export interface IAccountBase {
  readonly publicKey: HexString;
  readonly address: string;
  readonly index: number;
  readonly scheme: IScheme;
  verify(payload: Uint8Array | string, signature: Uint8Array): boolean;
}

export interface IHdAccount extends IAccountBase, ISignable, IKeyExportable {
  readonly type: 'hd';
}

export interface IHardwareAccount extends IAccountBase, ISignable {
  readonly type: 'hardware';
}

export interface IWatchAccount extends IAccountBase {
  readonly type: 'watch';
}

export type IAccount = IHdAccount | IHardwareAccount | IWatchAccount;

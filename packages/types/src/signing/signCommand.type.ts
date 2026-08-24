import type { Base64Url, HexString } from '../encoding';

export interface ISignature {
  sig: HexString;
}

export interface ISignedSignatureWithHash extends ISignature {
  hash: Base64Url;
  pubKey: HexString;
}

export interface IUnsignedSignatureWithHash extends Partial<ISignature> {
  hash: Base64Url;
  pubKey?: HexString;
}

export type SignatureWithHash =
  | ISignedSignatureWithHash
  | IUnsignedSignatureWithHash;

export type SignCommand = SignatureWithHash;

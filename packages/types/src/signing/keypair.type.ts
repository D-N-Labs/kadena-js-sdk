import type { HexString } from '../encoding';

export enum SignatureAlgorithm {
  Ed25519 = 'ed25519',
  Bip32Ed25519 = 'bip32-ed25519',
}

export interface IPublicKey {
  readonly publicKey: HexString;
}

export interface IEd25519KeyPair extends IPublicKey {
  readonly algorithm: SignatureAlgorithm.Ed25519;
  readonly secretKey: HexString;
}

export interface IBip32Ed25519KeyPair extends IPublicKey {
  readonly algorithm: SignatureAlgorithm.Bip32Ed25519;
  readonly secretKey: HexString;
}

export interface AlgorithmKeyPairMap {
  [SignatureAlgorithm.Ed25519]: IEd25519KeyPair;
  [SignatureAlgorithm.Bip32Ed25519]: IBip32Ed25519KeyPair;
}

export type IKeyPair = IEd25519KeyPair | IBip32Ed25519KeyPair;

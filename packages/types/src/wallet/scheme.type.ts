import type { HexString } from '../encoding';
import type { IAccount } from './account.type';
import type { IKeyPair } from './keypair.type';

export enum CoinType {
  Kadena = 626,
}

export enum SchemeAlgorithm {
  Ed25519 = 'ed25519',
  Bip32Ed25519 = 'bip32-ed25519',
}

export type SchemeId = 'kadena-slip10' | 'kadena-chainweaver' | (string & {});

export interface IPathParams {
  readonly account?: number;
  readonly change?: number;
  readonly index: number;
}

export interface IScheme {
  readonly id: SchemeId;
  readonly algorithm: SchemeAlgorithm;
  readonly coinType: CoinType;

  /**
   * Derives or formats the public address from a public key for this scheme.
   */
  getAddress(publicKey: HexString): string;

  /**
   * Builds this chain's derivation path string from chain-specific params.
   */
  buildPath(params: IPathParams): string;

  /**
   * Validates whether a derivation path string is valid for this scheme.
   */
  validatePath(path: string): boolean;

  /**
   * Signs a message/hash with the provided keypair.
   */
  sign(message: Uint8Array | string, keyPair: IKeyPair): Uint8Array;

  /**
   * Verifies a signature against a public key.
   */
  verify(
    message: Uint8Array | string,
    signature: Uint8Array,
    publicKey: Uint8Array,
  ): boolean;
}

export interface ISeedDeriver {
  /**
   * Derives a keypair from the root seed using a specific HD path or path params.
   */
  deriveKeyPair(
    seed: Uint8Array,
    derivationPathOrParams: string | IPathParams,
  ): IKeyPair;

  /**
   * Derives an account from the root seed using a specific HD path.
   */
  getAccount(seed: Uint8Array, index?: number): IAccount;
}

export interface IHDWalletScheme extends IScheme, ISeedDeriver {}

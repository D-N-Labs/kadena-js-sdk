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
   * Builds this chain's derivation path string from chain-specific params.
   */
  buildPath(params: IPathParams): string;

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

  /**
   * Signs a message/hash with the provided keypair.
   */
  sign(message: Uint8Array, keyPair: IKeyPair): Uint8Array;

  /**
   * Verifies a signature against a public key.
   */
  verify(
    message: Uint8Array,
    signature: Uint8Array,
    publicKey: Uint8Array,
  ): boolean;
}

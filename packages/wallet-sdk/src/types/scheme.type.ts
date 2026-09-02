import type { HexString } from '@dn-labs/kadena-types/encoding';
import {
  type AlgorithmKeyPairMap,
  type IKeyPair,
  type IPublicKey,
  SignatureAlgorithm,
} from '@dn-labs/kadena-types/signing';
import type { IAccount } from './account.type';
import type { SchemeId } from './scheme-registry.type';

export type {
  SchemeFor,
  SchemeId,
  SchemeRegistry,
} from './scheme-registry.type';

export enum CoinType {
  Kadena = 626,
}

export interface IPathParams {
  readonly index: number;
}

export interface IBip44PathParams extends IPathParams {
  readonly account?: number;
  readonly change?: number;
}

export interface IChainweaverPathParams extends IPathParams {
  readonly account?: number;
}

export interface IHardwarePathParams extends IPathParams {
  readonly account?: number;
  readonly deviceId?: string;
}

export interface IScheme<
  TAlgorithm extends SignatureAlgorithm = SignatureAlgorithm,
  TPathParams extends IPathParams = IPathParams,
  TSignContext = unknown,
> {
  readonly id: SchemeId;
  readonly algorithm: TAlgorithm;
  readonly coinType: CoinType;

  /**
   * Derives or formats the public address from a public key for this scheme.
   */
  getAddress(publicKey: HexString): string;

  /**
   * Builds this chain's derivation path string from chain-specific params.
   */
  buildPath(params: TPathParams): string;

  /**
   * Validates whether a derivation path string is valid for this scheme.
   */
  validatePath(path: string): boolean;

  /**
   * Signs a message/hash with the provided signing context (e.g., keypair or device connection).
   */
  sign(
    message: Uint8Array | string,
    context: TSignContext,
  ): Uint8Array | Promise<Uint8Array>;

  /**
   * Verifies a signature against a public key.
   */
  verify(
    message: Uint8Array | string,
    signature: Uint8Array,
    publicKey: Uint8Array,
  ): boolean;
}

export interface IKeyDeriver<
  TSource,
  TPathParams extends IPathParams = IPathParams,
  TKeyPair = unknown,
> {
  /**
   * Derives a keypair or public key material from a source using a path or path params.
   */
  deriveKeyPair(
    source: TSource,
    path: string | TPathParams,
  ): TKeyPair | Promise<TKeyPair>;
}

export interface ISeedDeriver<
  TPathParams extends IPathParams = IPathParams,
  TKeyPair = IKeyPair,
> extends IKeyDeriver<Uint8Array, TPathParams, TKeyPair> {
  /**
   * Derives a keypair from the root seed using a specific HD path or path params.
   */
  deriveKeyPair(
    seed: Uint8Array,
    derivationPathOrParams: string | TPathParams,
  ): TKeyPair;

  /**
   * Derives an account from the root seed using a specific HD path.
   */
  getAccount(seed: Uint8Array, index?: number): IAccount;
}

export interface IHardwareConnection {
  readonly deviceId: string;
  readonly transport: unknown; // @todo: add generic transport for ledger or any other hw wallet
}

export type IDeviceDeriver<
  TPathParams extends IPathParams = IHardwarePathParams,
> = IKeyDeriver<IHardwareConnection, TPathParams, IPublicKey>;

export interface IHDWalletScheme<
  TAlgorithm extends SignatureAlgorithm = SignatureAlgorithm,
  TPathParams extends IPathParams = IPathParams,
>
  extends
    IScheme<TAlgorithm, TPathParams, AlgorithmKeyPairMap[TAlgorithm]>,
    ISeedDeriver<TPathParams, AlgorithmKeyPairMap[TAlgorithm]> {}

export interface IHardwareWalletScheme<
  TAlgorithm extends SignatureAlgorithm = SignatureAlgorithm,
  TPathParams extends IPathParams = IHardwarePathParams,
>
  extends
    IScheme<TAlgorithm, TPathParams, IHardwareConnection>,
    IDeviceDeriver<TPathParams> {}

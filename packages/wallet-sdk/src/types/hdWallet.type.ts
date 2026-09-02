import {
  CoinType,
  type IHDWalletScheme,
  type IPathParams,
  type SchemeId,
} from './scheme.type';

export interface HDWalletCreateOptions {
  readonly password?: string;
  readonly schemes?: IHDWalletScheme[];
  readonly wordlist?: string[];
}

export interface HDWalletDerivationOptions {
  readonly index?: number;
  readonly scheme?: SchemeId;
  readonly coinType?: CoinType;
  readonly pathParams?: IPathParams;
}

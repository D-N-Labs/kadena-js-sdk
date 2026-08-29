import {
  CoinType,
  type IPathParams,
  type IScheme,
  type SchemeId,
} from './scheme.type';

export interface HDWalletCreateOptions {
  readonly password?: string;
  readonly schemes?: IScheme[];
}

export interface HDWalletDerivationOptions {
  readonly index?: number;
  readonly scheme?: SchemeId;
  readonly coinType?: CoinType;
  readonly pathParams?: IPathParams;
}

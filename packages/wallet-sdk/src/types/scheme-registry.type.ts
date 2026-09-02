import type { SignatureAlgorithm } from '@dn-labs/kadena-types/signing';
import type {
  IBip44PathParams,
  IChainweaverPathParams,
  IHardwareWalletScheme,
  IHDWalletScheme,
} from './scheme.type';

export interface SchemeRegistry {
  'kadena-slip10': IHDWalletScheme<
    SignatureAlgorithm.Ed25519,
    IBip44PathParams
  >;
  'kadena-chainweaver': IHDWalletScheme<
    SignatureAlgorithm.Bip32Ed25519,
    IChainweaverPathParams
  >;
  'kadena-ledger': IHardwareWalletScheme<SignatureAlgorithm.Ed25519>;
}

export type SchemeId = keyof SchemeRegistry;

export type SchemeFor<TId extends SchemeId> = SchemeRegistry[TId];

import type { HexString } from '@dn-labs/kadena-types/encoding';
import { WatchAccount } from '../Account';
import type { IScheme, IWatchAccount } from '../types';

export interface CreateWatchAccountOptions {
  readonly publicKey: HexString;
  readonly scheme: IScheme;
}

export function createWatchAccount(
  options: CreateWatchAccountOptions,
): IWatchAccount {
  if (!options.publicKey) {
    throw new Error('publicKey is required.');
  }
  if (!options.scheme) {
    throw new Error('scheme is required.');
  }

  const address: string = options.scheme.getAddress(options.publicKey);

  return new WatchAccount({
    type: 'watch',
    publicKey: options.publicKey,
    address,
    index: NaN,
    scheme: options.scheme,
  });
}

import type { HexString } from '@dn-labs/kadena-types/encoding';
import { HardwareAccount } from '../Account';
import type {
  IHardwareAccount,
  IHardwareTransport,
  IHardwareWalletScheme,
  SignerFn,
} from '../types';

export interface CreateHardwareAccountOptions {
  readonly publicKey: HexString;
  readonly index?: number;
  readonly scheme: IHardwareWalletScheme<IHardwareTransport>;
  readonly signer: SignerFn;
}

export function createHardwareAccount(
  options: CreateHardwareAccountOptions,
): IHardwareAccount {
  if (!options.publicKey) {
    throw new Error('publicKey is required.');
  }
  if (!options.scheme) {
    throw new Error('scheme is required.');
  }
  if (!options.signer) {
    throw new Error('signer is required.');
  }

  const index: number = options.index ?? 0;
  const address: string = options.scheme.getAddress(options.publicKey);

  return new HardwareAccount({
    type: 'hardware',
    publicKey: options.publicKey,
    address,
    index,
    scheme: options.scheme,
    signer: options.signer,
  });
}

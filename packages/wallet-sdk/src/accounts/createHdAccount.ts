import type { HexString } from '@dn-labs/kadena-types/encoding';
import type { IKeyPair } from '@dn-labs/kadena-types/signing';
import { HdAccount } from '../Account';
import type { IHdAccount, IHDWalletScheme } from '../types';

export interface CreateHdAccountOptions {
  readonly publicKey?: HexString;
  readonly index?: number;
  readonly scheme: IHDWalletScheme;
  readonly keyPair: IKeyPair;
}

export function createHdAccount(options: CreateHdAccountOptions): IHdAccount {
  if (!options.scheme) {
    throw new Error('scheme is required.');
  }
  if (!options.keyPair) {
    throw new Error('keyPair is required.');
  }

  const publicKey: HexString = options.publicKey ?? options.keyPair.publicKey;
  if (!publicKey) {
    throw new Error('publicKey is required.');
  }

  const index: number = options.index ?? 0;
  const address: string = options.scheme.getAddress(publicKey);

  return new HdAccount({
    type: 'hd',
    publicKey,
    address,
    index,
    scheme: options.scheme,
    signer: async (payload: Uint8Array | string): Promise<Uint8Array> => {
      return options.scheme.sign(payload, options.keyPair);
    },
    exportKeyPair: (): IKeyPair => ({ ...options.keyPair }),
  });
}

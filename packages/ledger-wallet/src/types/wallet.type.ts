import type { HexString } from '@dn-labs/kadena-types/encoding';
import type { IHardwarePathParams } from '@dn-labs/wallet-sdk';
import type { GetAppAndVersionResponse } from '@ledgerhq/device-management-kit';

export type { GetAppAndVersionResponse };

export interface GetPublicKeyResult {
  readonly publicKey: HexString;
  readonly address: string;
}

export interface LedgerDerivationOptions extends Partial<IHardwarePathParams> {
  readonly path?: string;
  readonly prompt?: boolean;
}

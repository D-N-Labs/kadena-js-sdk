import type { IHardwarePathParams } from '@dn-labs/wallet-sdk';
import type { GetAppAndVersionResponse } from '@ledgerhq/device-management-kit';

export { GetAppAndVersionResponse };

export interface LedgerDerivationOptions {
  readonly index?: number;
  readonly prompt?: boolean;
  readonly pathParams?: IHardwarePathParams;
}

import type { IHardwarePathParams } from '@dn-labs/wallet-sdk';
import type { GetAppAndVersionResponse } from '@ledgerhq/device-management-kit';

export { GetAppAndVersionResponse };

export interface LedgerDerivationOptions extends Partial<IHardwarePathParams> {
  readonly prompt?: boolean;
}

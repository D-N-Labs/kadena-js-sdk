import type {
  DeviceManagementKit,
  DeviceSessionId,
} from '@ledgerhq/device-management-kit';
import { KadenaSigner } from './KadenaSigner';

export interface SignerKadenaBuilderArgs {
  readonly dmk: DeviceManagementKit;
  readonly sessionId: DeviceSessionId;
}

export class SignerKadenaBuilder {
  private readonly _dmk: DeviceManagementKit;
  private readonly _sessionId: DeviceSessionId;

  constructor({ dmk, sessionId }: SignerKadenaBuilderArgs) {
    this._dmk = dmk;
    this._sessionId = sessionId;
  }

  public build(): KadenaSigner {
    return new KadenaSigner({
      dmk: this._dmk,
      sessionId: this._sessionId,
    });
  }
}

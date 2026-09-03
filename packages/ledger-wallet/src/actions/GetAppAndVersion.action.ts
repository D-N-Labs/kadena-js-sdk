import {
  type CommandResult,
  type DeviceActionIntermediateValue,
  type GetAppAndVersionResponse,
  type InternalApi,
  isSuccessCommandResult,
} from '@ledgerhq/device-management-kit';
import { GetAppAndVersionCommand } from '../commands';
import type { KadenaCommandErrorCode } from '../errors';
import {
  type ActionExecutionContext,
  BaseDeviceAction,
} from './BaseDevice.action';

export interface GetAppAndVersionIntermediateValue
  extends DeviceActionIntermediateValue {
  readonly requiredUserInteraction: string;
}

export class GetAppAndVersionAction extends BaseDeviceAction<
  GetAppAndVersionResponse,
  void,
  GetAppAndVersionIntermediateValue
> {
  constructor() {
    super(undefined as void);
  }

  protected async executeStep(
    api: InternalApi,
    context: ActionExecutionContext<GetAppAndVersionIntermediateValue>,
  ): Promise<GetAppAndVersionResponse> {
    context.emitIntermediate({
      requiredUserInteraction: 'Querying app and version from Ledger...',
    });

    const result: CommandResult<
      GetAppAndVersionResponse,
      KadenaCommandErrorCode
    > = await api.sendCommand(new GetAppAndVersionCommand());

    if (!isSuccessCommandResult(result)) {
      throw result.error;
    }

    return result.data;
  }
}

export { GetAppAndVersionAction as GetVersionAction };

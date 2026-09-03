import {
  type CommandResult,
  type DeviceActionIntermediateValue,
  type GetAppAndVersionResponse,
  type InternalApi,
  isSuccessCommandResult,
  OpenAppCommand,
  type OpenAppErrorCodes,
} from '@ledgerhq/device-management-kit';
import { GetAppAndVersionCommand } from '../commands';
import {
  type ActionExecutionContext,
  BaseDeviceAction,
} from './BaseDevice.action';

export interface OpenKadenaAppIntermediateValue extends DeviceActionIntermediateValue {
  readonly requiredUserInteraction: string;
}

export class OpenKadenaAppAction extends BaseDeviceAction<
  void,
  void,
  OpenKadenaAppIntermediateValue
> {
  protected async executeStep(
    api: InternalApi,
    context: ActionExecutionContext<OpenKadenaAppIntermediateValue>,
  ): Promise<void> {
    context.emitIntermediate({
      requiredUserInteraction: 'Checking if Kadena app is open...',
    });

    if (context.isCancelled()) {
      return;
    }

    const versionResult: CommandResult<GetAppAndVersionResponse> =
      await api.sendCommand(new GetAppAndVersionCommand());

    if (
      isSuccessCommandResult(versionResult) &&
      versionResult.data.name.toLowerCase() === 'kadena'
    ) {
      return;
    }

    if (context.isCancelled()) {
      return;
    }

    context.emitIntermediate({
      requiredUserInteraction: 'Opening Kadena app on Ledger...',
    });

    const openResult: CommandResult<void, OpenAppErrorCodes> =
      await api.sendCommand(new OpenAppCommand({ appName: 'kadena' }));

    if (!isSuccessCommandResult(openResult)) {
      throw openResult.error;
    }
  }
}
